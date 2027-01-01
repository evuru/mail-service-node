import crypto from 'crypto';
import express, { Router, Request, Response } from 'express';
import { ChannelConfig } from '../../models/ChannelConfig';
import { OutboundMessage, MessageStatus } from '../../models/OutboundMessage';
import { open, safeEqual } from '../../lib/secretBox';
import { twilioSignature } from '../../channels/providers';
import { receiptUrl, setMessageStatus, handleInbound } from '../messages/service';

/**
 * Delivery receipts from providers, at the receipt_url that POST /v2/channels
 * returns (/v2/receipts/<token>). Mounted before the JSON parser so signatures can
 * be checked against the raw body.
 *   Twilio:   status callback, signed with X-Twilio-Signature
 *   WhatsApp: Meta webhook (GET verification + POST signed with X-Hub-Signature-256
 *             when credentials.app_secret is set; verify token = the receipt token)
 *   Telegram: bot webhook (setWebhook with secret_token = the receipt token), for replies
 */
const TWILIO: Record<string, MessageStatus> = { sent: 'sent', delivered: 'delivered', read: 'read', undelivered: 'failed', failed: 'failed' };
const WHATSAPP: Record<string, MessageStatus> = { sent: 'sent', delivered: 'delivered', read: 'read', failed: 'failed' };

async function apply(appId: string, provider: string, providerId: string, status: MessageStatus | undefined, error?: string) {
  if (!status) return;
  const m = await OutboundMessage.findOne({ app_id: appId, provider, provider_message_id: providerId });
  if (m) await setMessageStatus(m, status, status === 'failed' ? { error_message: error?.slice(0, 500) || 'The provider reported a failure' } : {});
}

export function receiptsRouter(): Router {
  const r = Router();
  r.use(express.raw({ type: '*/*', limit: '1mb' }));

  r.get('/:token', async (req: Request, res: Response) => {
    // Meta's webhook verification handshake.
    const c = await ChannelConfig.findOne({ receipt_token: req.params.token, provider: 'whatsapp_cloud' });
    if (!c || req.query['hub.mode'] !== 'subscribe' || !safeEqual(String(req.query['hub.verify_token'] ?? ''), c.receipt_token)) {
      res.status(403).end(); return;
    }
    res.type('text/plain').send(String(req.query['hub.challenge'] ?? ''));
  });

  r.post('/:token', async (req: Request, res: Response) => {
    const c = await ChannelConfig.findOne({ receipt_token: req.params.token });
    if (!c) { res.status(404).end(); return; }
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    let creds: Record<string, string> = {};
    try { creds = JSON.parse(open(c.credentials)); } catch { res.status(500).end(); return; }

    try {
      if (c.provider === 'twilio') {
        const params = Object.fromEntries(new URLSearchParams(raw.toString('utf8')));
        const sig = req.get('x-twilio-signature') ?? '';
        if (!safeEqual(sig, twilioSignature(creds.auth_token, receiptUrl(c), params))) { res.status(403).end(); return; }
        if (params.MessageSid && params.MessageStatus) {
          await apply(c.app_id, 'twilio', params.MessageSid, TWILIO[params.MessageStatus], params.ErrorMessage || params.ErrorCode);
        } else if (params.From && params.Body !== undefined) {
          await handleInbound(c.app_id, c.channel, params.From.replace(/^whatsapp:/, ''), params.Body, 'twilio', params.MessageSid ?? null);
        }
        res.type('text/xml').send('<Response></Response>');
        return;
      }
      if (c.provider === 'whatsapp_cloud') {
        if (creds.app_secret) {
          const want = `sha256=${crypto.createHmac('sha256', creds.app_secret).update(raw).digest('hex')}`;
          if (!safeEqual(req.get('x-hub-signature-256') ?? '', want)) { res.status(403).end(); return; }
        }
        const body = JSON.parse(raw.toString('utf8') || '{}');
        for (const entry of body.entry ?? []) {
          for (const change of entry.changes ?? []) {
            const v = change.value ?? {};
            for (const s of v.statuses ?? []) {
              await apply(c.app_id, 'whatsapp_cloud', s.id, WHATSAPP[s.status], s.errors?.[0]?.title);
            }
            for (const m of v.messages ?? []) {
              if (m.type === 'text' && m.from) await handleInbound(c.app_id, 'whatsapp', `+${m.from}`, m.text?.body ?? '', 'whatsapp_cloud', m.id ?? null);
            }
          }
        }
        res.json({ ok: true });
        return;
      }
      if (c.provider === 'telegram') {
        // setWebhook with secret_token = the receipt token; Telegram sends it back on every update.
        if (!safeEqual(req.get('x-telegram-bot-api-secret-token') ?? '', c.receipt_token)) { res.status(403).end(); return; }
        const update = JSON.parse(raw.toString('utf8') || '{}');
        const m = update.message;
        if (m?.chat?.id !== undefined && typeof m.text === 'string') {
          await handleInbound(c.app_id, 'telegram', String(m.chat.id), m.text, 'telegram', m.message_id !== undefined ? String(m.message_id) : null);
        }
        res.json({ ok: true });
        return;
      }
      res.status(404).end();
    } catch (err) {
      console.error('[v2 receipts]', err);
      res.status(400).end();
    }
  });
  return r;
}
