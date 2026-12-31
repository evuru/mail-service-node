# v1 compatibility suite

v1 of the API is in production. These tests record how every API-key route behaves today
(paths, status codes, response fields, error text and side effects) so v2 work cannot change
it by accident. A pull request that changes v1 behaviour must change a test here on purpose,
with a changelog entry.

## Run in process (CI and local)

Needs a MongoDB you can throw away. The suite drops the database it is given.

```bash
cd server
npm install
MONGO_URL=mongodb://127.0.0.1:27017/korsend_v1_compat npm run test:v1
```

What runs: the Express app from `src/app.ts`, a real MongoDB, and a local SMTP server
(`test/helpers/smtpSink.ts`) that captures every email. Nothing leaves the machine.

| File | Covers |
| --- | --- |
| `v1/auth-and-public.test.ts` | `X-API-KEY` errors on every key route, `/health`, `/v1/openapi.json`, `/api-docs`, `/v1/smtp-providers`, `/v1/plans`, rate limit headers |
| `v1/send.test.ts` | `POST /v1/send` and `/v1/send/raw`: response shape, From and alias rules, versions, layouts, CSS inlining, unsubscribe headers, validation errors, unsubscribed and SMTP failure contracts, logs written |
| `v1/templates.test.ts` | `/v1/templates` CRUD, versions, activate, restore, app isolation |
| `v1/schemas-preview-logs.test.ts` | `/v1/payload-schemas` and versions, `/v1/preview`, `/v1/preview/raw`, `/v1/logs`, `/v1/logs/stats`, log isolation |
| `v1/unsubscribe-alias.test.ts` | `/v1/unsubscribe` links inside sent emails, `/v1/verify-alias` |

## Run against a deployment

```bash
KORSEND_BASE_URL=https://staging.example.com \
KORSEND_API_KEY=<a test app key> \
npm run test:live
```

Read-only unless `KORSEND_TEST_RECIPIENT` is set, in which case it also sends one raw
email to that address. Without `KORSEND_BASE_URL` the live file is skipped.
