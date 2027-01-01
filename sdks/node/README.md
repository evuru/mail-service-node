# @kornekt/send

Kor Send for Node.js and TypeScript: email, SMS, WhatsApp and Telegram. Node 18+, ESM, no dependencies.

```ts
import { KorSend } from '@kornekt/send';

const korSend = new KorSend(process.env.KOR_SEND_API_KEY);

const { data, error } = await korSend.emails.send({
  from: 'Acme <hello@acme.com>',
  to: 'ada@example.com',
  subject: 'Welcome',
  html: '<p>Hi Ada</p>',
}, { idempotencyKey: 'welcome-ada' });

if (error) console.error(error.name, error.message);   // e.g. validation_error
```

Calls never throw for API errors: they return `{ data, error }`, like Resend's SDK. Reads,
deletes and sends with an `idempotencyKey` retry on network errors, 429 and 5xx.

## Everything the dashboard does

| Resource | Methods |
| --- | --- |
| `emails` | `send`, `batch`, `list`, `listAll`, `get`, `events`, `update`/`reschedule`, `cancel` |
| `apiKeys` | `create`, `list`, `listAll`, `remove` |
| `domains` | `create`, `list`, `listAll`, `get`, `update`, `remove`, `verify` |
| `bimi` | `check`, `uploadLogo`, `get`, `verify` |
| `webhooks` | `create`, `list`, `get`, `update`, `enable`, `disable`, `remove`, `events`, `replay`, `rotateSecret`, `getSecret` |
| `suppressions`, `metrics`, `feedback` | create / list / remove, `get`, `create` |
| `templates` | `create`, `list`, `get`, `update` (draft), `publish`, `versions`, `render`, `duplicate`, `remove` |
| `aliases` | `create`, `list`, `remove`, `resendVerification` |
| `messages`, `channels`, `devices` | SMS, WhatsApp, Telegram; connect providers; your own phones |
| `contacts`, `segments`, `topics`, `contactProperties` | full CRUD, CSV import, segment membership |
| `broadcasts` | `create`, `update`, `send`, `cancel`, `recipients`, `remove` |

Every `list` has a `listAll` that walks the pages: `for await (const c of korSend.contacts.listAll()) {}`.

## App controls and switching apps

```ts
// A key that can only send, for your checkout service:
const { data: key } = await korSend.apiKeys.create({ name: 'Checkout', permission: 'sending_access' });

// The dashboard side: apps, members, aliases, organisation.
import { KorSendAccount } from '@kornekt/send';
const { data } = await KorSendAccount.login(email, password);
const account = data!.account;
await account.apps.members.add(appId, { email: 'bo@acme.com', role: 'editor' });
const { data: acme } = await account.switchApp(appId);   // account.app is now Acme
await acme!.contacts.create({ email: 'ada@example.com' });
```

## Versions

`KorSend` talks to API v2. `korSend.v1` is the frozen v1 API with the same app key
(`korSend.v1.send({ template_slug, recipient, data })`). See ../VERSIONING.md.

## Webhooks

```ts
import { verifyWebhook } from '@kornekt/send';
const event = verifyWebhook({ payload: rawBody, headers: req.headers, secret: process.env.KOR_SEND_WEBHOOK_SECRET! });
```

## The phone gateway

`new KorSendDevice(token)` is the phone's side: `heartbeat`, `claim`, `reportStatus`, `inbound`.

## Plug-ins

`korSend.extend('name', (http) => new MyResource(http))` adds a resource that shares the client's
HTTP layer, for routes this package does not wrap yet or add-ons shipped as separate packages.
