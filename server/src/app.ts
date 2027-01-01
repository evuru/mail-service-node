import path from 'path';
import express, { Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { apiRoutes } from './routes';
import { requestLogger } from './middleware/requestLogger';
import { buildOpenApiSpec } from './openapi';
import { createBimiPublicRouter } from './v2/bimi';
import { createV2Router, V2Options } from './v2';
import { createTrackingRouter } from './v2/tracking';
import { receiptsRouter } from './v2/routes/receipts';
import { createUnsubscribeRouter } from './v2/contacts/unsubscribe';
import { usageTracker } from './v2/usage';
import { publicIconRouter } from './v2/routes/appIcon';
import { apiLimiter } from './middleware/rateLimit';

/**
 * Builds the Express app without connecting to MongoDB or listening on a port.
 * index.ts uses it for the real server; the v1 compatibility tests use it in process.
 */
export function createApp(v2Options: V2Options = {}): Express {
  const app = express();
  const IS_PROD = process.env.NODE_ENV === 'production';

  // Trust the first hop from Traefik/load-balancer so req.ip = real client IP
  app.set('trust proxy', 1);

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: process.env.CLIENT_URL || '*', credentials: true }));
  // Provider delivery receipts need the raw body for signature checks, so they sit before the JSON parser.
  app.use('/v2/receipts', receiptsRouter());
  app.use(express.json({ limit: '10mb' }));
  app.use(requestLogger);
  // Counts calls per app and API version after each response (for the v1 to v2 migration view).
  app.use(usageTracker);

  // Serve built React client in production
  if (IS_PROD) {
    const clientDist = path.join(__dirname, '../../client/dist');
    app.use(express.static(clientDist));
  }

  app.use('/v1', apiRoutes);

  // v2 (additive; v1 above is unchanged).
  app.use('/v2', createV2Router(v2Options));
  // Public, unauthenticated v2 pieces: BIMI logo hosting and open/click tracking.
  app.use('/bimi', apiLimiter, createBimiPublicRouter());
  app.use('/t', createTrackingRouter());
  app.use('/u', apiLimiter, createUnsubscribeRouter());
  app.use('/icons', apiLimiter, publicIconRouter());

  // OpenAPI spec — served at /v1/openapi.json so it sits under the API prefix
  app.get('/v1/openapi.json', (req, res) => {
    const serverUrl = `${req.protocol}://${req.get('host')}`;
    res.json(buildOpenApiSpec(serverUrl));
  });

  // Redoc docs UI — served at /api-docs
  app.get('/api-docs', (_req, res) => {
    const appName = process.env.APP_NAME || 'Mail Service';
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${appName} API Docs</title>
    <style>body { margin: 0; padding: 0; }</style>
  </head>
  <body>
    <redoc spec-url="/v1/openapi.json" expand-responses="200,201"></redoc>
    <script src="https://cdn.jsdelivr.net/npm/redoc@2.1.5/bundles/redoc.standalone.js"></script>
  </body>
  </html>`);
  });

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      env: process.env.MONGODB_ENV,
      node_env: process.env.NODE_ENV,
      timestamp: new Date().toISOString(),
    });
  });

  // SPA fallback in production
  if (IS_PROD) {
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, '../../client/dist/index.html'));
    });
  }

  return app;
}
