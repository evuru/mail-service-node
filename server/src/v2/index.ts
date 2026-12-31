import { Router } from 'express';
import { apiLimiter, sendLimiter } from '../middleware/rateLimit';
import { requireV2Key, requireFullAccess } from './auth';
import { v2Error } from './errors';
import { createBimiApiRouter } from './bimi';
import { emailsRouter } from './routes/emails';
import { apiKeysRouter } from './routes/apiKeys';
import { domainsRouter } from './routes/domains';
import { webhooksRouter } from './routes/webhooks';
import { suppressionsRouter } from './routes/suppressions';
import { metricsRouter } from './routes/metrics';
import { feedbackRouter } from './routes/feedback';
import { templatesRouter } from './routes/templates';
import { aliasesRouter } from './routes/aliases';
import { messagesRouter, channelsRouter } from './routes/messages';
import { devicesRouter, devicePhoneRouter } from './routes/devices';
import { contactsRouter, segmentsRouter, topicsRouter, contactPropertiesRouter } from './routes/contacts';
import { broadcastsRouter } from './routes/broadcasts';
import type { TxtResolver } from '../domains/bimi';

// Registers the queue job handlers.
import './emails/pipeline';
import './webhooks/events';
import './messages/service';
import './contacts/broadcasts';

export interface V2Options {
  /** DNS TXT lookups, replaceable in tests. */
  resolveTxt?: TxtResolver;
}

/**
 * Everything under /v2. API-key auth (v2 keys or v1 keys), Resend-shaped
 * responses and errors. v1 under /v1 is untouched.
 */
export function createV2Router(opts: V2Options = {}): Router {
  const v2 = Router();
  v2.use(apiLimiter);

  // BIMI keeps its own auth (it was the first v2 route).
  v2.use('/bimi', createBimiApiRouter(opts.resolveTxt));

  // The phone side of the device gateway uses its own device token.
  v2.use('/device', devicePhoneRouter());

  v2.use(requireV2Key);
  v2.use('/emails', emailsRouter(sendLimiter));
  v2.use('/api-keys', requireFullAccess, apiKeysRouter());
  v2.use('/domains', requireFullAccess, domainsRouter(opts.resolveTxt));
  v2.use('/webhooks', requireFullAccess, webhooksRouter());
  v2.use('/suppressions', requireFullAccess, suppressionsRouter());
  v2.use('/metrics', requireFullAccess, metricsRouter());
  v2.use('/feedback', requireFullAccess, feedbackRouter());
  v2.use('/templates', requireFullAccess, templatesRouter());
  v2.use('/aliases', requireFullAccess, aliasesRouter());
  v2.use('/messages', messagesRouter(sendLimiter));
  v2.use('/channels', requireFullAccess, channelsRouter());
  v2.use('/devices', requireFullAccess, devicesRouter());
  v2.use('/contacts', requireFullAccess, contactsRouter());
  v2.use('/segments', requireFullAccess, segmentsRouter());
  v2.use('/topics', requireFullAccess, topicsRouter());
  v2.use('/contact-properties', requireFullAccess, contactPropertiesRouter());
  v2.use('/broadcasts', requireFullAccess, broadcastsRouter());

  v2.use((_req, res) => v2Error(res, 404, 'not_found', 'This v2 route does not exist.'));
  return v2;
}
