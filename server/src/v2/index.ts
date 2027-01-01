import { Router } from 'express';
import { apiLimiter, sendLimiter } from '../middleware/rateLimit';
import { authenticateV2, requireUser, requireApp, memberGuard, requireFullAccess, requireManage } from './auth';
import { accountRouter, appsRouter } from './routes/account';
import { usageRouter } from './usage';
import { metaRouter } from './meta';
import { loadExtensions } from '../extensions';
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
import { conversationsRouter, inboundRouter } from './routes/conversations';
import { appIconRouter } from './routes/appIcon';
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
 * Everything under /v2: Resend-shaped responses and errors. App keys (v1 or
 * v2) act on their app; people (dashboard session or personal access token) act
 * on the app they pick, with their member permissions. v1 under /v1 is untouched.
 */
export function createV2Router(opts: V2Options = {}): Router {
  const v2 = Router();
  v2.use(apiLimiter);

  // BIMI keeps its own auth (it was the first v2 route).
  v2.use('/bimi', createBimiApiRouter(opts.resolveTxt));

  // The phone side of the device gateway uses its own device token.
  v2.use('/device', devicePhoneRouter());

  // Versions and specs, no key needed.
  v2.use(metaRouter());

  v2.use(authenticateV2);

  // A person's own account and apps (dashboard session or personal access token).
  v2.use('/account', requireUser, accountRouter());
  v2.use('/apps', requireUser, appsRouter());

  // Everything below acts on one app: the key's app, or the one a person picked.
  v2.use(requireApp, memberGuard);
  v2.use('/emails', emailsRouter(sendLimiter));
  v2.use('/app-icon', requireFullAccess, appIconRouter());
  v2.use('/api-keys', requireManage, apiKeysRouter());
  v2.use('/domains', requireManage, domainsRouter(opts.resolveTxt));
  v2.use('/webhooks', requireManage, webhooksRouter());
  v2.use('/suppressions', requireFullAccess, suppressionsRouter());
  v2.use('/metrics', requireFullAccess, metricsRouter());
  v2.use('/usage', requireFullAccess, usageRouter());
  v2.use('/feedback', requireFullAccess, feedbackRouter());
  v2.use('/templates', requireFullAccess, templatesRouter());
  v2.use('/aliases', requireFullAccess, aliasesRouter());
  v2.use('/messages', messagesRouter(sendLimiter));
  v2.use('/conversations', requireFullAccess, conversationsRouter(sendLimiter));
  v2.use('/inbound', requireFullAccess, inboundRouter());
  v2.use('/channels', requireManage, channelsRouter());
  v2.use('/devices', requireManage, devicesRouter());
  v2.use('/contacts', requireFullAccess, contactsRouter());
  v2.use('/segments', requireFullAccess, segmentsRouter());
  v2.use('/topics', requireFullAccess, topicsRouter());
  v2.use('/contact-properties', requireFullAccess, contactPropertiesRouter());
  v2.use('/broadcasts', requireFullAccess, broadcastsRouter());

  // Private builds add their routes here (see src/extensions.ts).
  const ext = Router();
  v2.use(ext);
  for (const e of loadExtensions()) Promise.resolve(e.register({ v2: ext })).catch((err) => console.error(`[extensions] ${e.name} failed to register:`, err));

  v2.use((_req, res) => v2Error(res, 404, 'not_found', 'This v2 route does not exist.'));
  return v2;
}
