import { v4 as uuidv4 } from 'uuid';
import { Webhook, WebhookDelivery } from '../../models/Webhook';
import { open } from '../../lib/secretBox';
import { assertPublicHost } from '../../lib/netGuard';
import { enqueue, registerJobHandler } from '../queue';
import { signWebhook } from './signing';

export const WEBHOOK_EVENTS = [
  'email.sent', 'email.delivered', 'email.delivery_delayed', 'email.bounced', 'email.complained',
  'email.opened', 'email.clicked', 'email.failed', 'email.scheduled', 'email.suppressed', 'email.canceled',
  'message.queued', 'message.sent', 'message.delivered', 'message.read', 'message.failed', 'message.received',
  'contact.created', 'contact.updated', 'contact.deleted',
  'domain.created', 'domain.updated', 'domain.deleted',
] as const;
export type WebhookEventType = typeof WEBHOOK_EVENTS[number];

/** Delays between attempts: right away, 5 s, 5 min, 30 min, 2 h, 5 h, 10 h, 10 h. */
const RETRY_DELAYS_MS = [5_000, 300_000, 1_800_000, 7_200_000, 18_000_000, 36_000_000, 36_000_000];
export const MAX_WEBHOOK_ATTEMPTS = RETRY_DELAYS_MS.length + 1;

/**
 * Records an event and queues one delivery per enabled webhook that wants it.
 * Never throws into the caller: a webhook problem must not fail a send.
 */
export async function emitEvent(appId: string, type: WebhookEventType, data: Record<string, unknown>): Promise<void> {
  try {
    const hooks = await Webhook.find({ app_id: appId, status: 'enabled', events: type }).select('_id').lean();
    if (hooks.length === 0) return;
    const eventId = `evt_${uuidv4().replace(/-/g, '')}`;
    const payload = { type, created_at: new Date().toISOString(), data };
    for (const h of hooks) {
      const d = await WebhookDelivery.create({ app_id: appId, webhook_id: h._id, event_id: eventId, type, payload });
      await enqueue('webhook.deliver', d._id, { appId, maxAttempts: MAX_WEBHOOK_ATTEMPTS });
    }
  } catch (err) {
    console.error('[webhooks] could not record event', type, err);
  }
}

registerJobHandler('webhook.deliver', async (job) => {
  const delivery = await WebhookDelivery.findById(job.ref_id);
  if (!delivery) return;
  const hook = await Webhook.findById(delivery.webhook_id);
  if (!hook || hook.status !== 'enabled') {
    await WebhookDelivery.updateOne({ _id: delivery._id }, { $set: { status: 'failed', response_body: 'Webhook was disabled or deleted' } });
    return;
  }

  const body = JSON.stringify(delivery.payload);
  const ts = Math.floor(Date.now() / 1000);
  let status: number | null = null;
  let text: string | null = null;
  try {
    await assertPublicHost(hook.endpoint);
    const res = await fetch(hook.endpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'KorSend-Webhooks/1.0',
        'webhook-id': delivery.event_id,
        'webhook-timestamp': String(ts),
        'webhook-signature': signWebhook(open(hook.secret), delivery.event_id, ts, body),
      },
      body,
    });
    status = res.status;
    text = (await res.text().catch(() => '')).slice(0, 1000);
  } catch (err) {
    text = (err instanceof Error ? err.message : String(err)).slice(0, 1000);
  }

  const ok = status !== null && status >= 200 && status < 300;
  const attempts = delivery.attempts + 1;
  const giveUp = !ok && attempts >= MAX_WEBHOOK_ATTEMPTS;
  await WebhookDelivery.updateOne({ _id: delivery._id }, {
    $set: {
      status: ok ? 'succeeded' : giveUp ? 'failed' : 'pending',
      attempts, response_status: status, response_body: text, last_attempt_at: new Date(),
    },
  });
  if (!ok && !giveUp) {
    return { retryAt: new Date(Date.now() + RETRY_DELAYS_MS[attempts - 1]), error: `Endpoint answered ${status ?? text}` };
  }
  if (giveUp) return { error: `Endpoint answered ${status ?? text}` };
});

/** Sends a past event to its webhook again (same webhook-id, so receivers can dedupe). */
export async function replayDelivery(deliveryId: string, appId: string) {
  const old = await WebhookDelivery.findOne({ _id: deliveryId, app_id: appId });
  if (!old) return null;
  const d = await WebhookDelivery.create({
    app_id: appId, webhook_id: old.webhook_id, event_id: old.event_id, type: old.type, payload: old.payload,
  });
  await enqueue('webhook.deliver', d._id, { appId, maxAttempts: MAX_WEBHOOK_ATTEMPTS });
  return d;
}
