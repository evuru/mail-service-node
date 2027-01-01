# mail-service-node

A self-hosted, open-source **Template-Based Email Microservice** — a multi-tenant SaaS that decouples email logic from your applications. Provides a REST API for sending transactional emails, MongoDB storage for HTML templates with dynamic Handlebars placeholders, per-app SMTP isolation, organisation-based team management, and a React management UI.

## Stack

| Layer | Technology |
|-------|-----------|
| Backend | Node.js 18+ · Express · TypeScript |
| Database | MongoDB (Mongoose) |
| Email | Nodemailer (SMTP pool) · Handlebars · juice CSS inliner |
| Frontend | React 18 · Vite · TypeScript · Tailwind CSS |
| State | Zustand + persist |
| HTTP | Axios |
| Auth | JWT (7-day) · bcryptjs |

## Quick Start

**1. Install all dependencies**
```bash
npm run install:all
```

**2. Configure environment** — edit `server/.env.dev`:
```env
MONGODB_ENV=dev
MONGODB_URI_DEV=mongodb://localhost:27017/mailservice_dev
JWT_SECRET=your-long-random-secret-here

# Default SMTP (used by seed script only — each app sets its own SMTP in the dashboard)
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=hello@yourdomain.com
SMTP_PASS=your_password

# Optional — seed script defaults
SEED_ADMIN_EMAIL=admin@example.com
SEED_ADMIN_PASSWORD=changeme123
```

Generate `JWT_SECRET`:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

> **Note:** The server refuses to start if `JWT_SECRET` is not set.

**3. Seed the first superadmin + default templates**
```bash
npm run seed
```

**4. Start dev servers**
```bash
npm run dev
# API  → http://localhost:3001
# UI   → http://localhost:5173
```

**5. First login**

Register at `http://localhost:5173/register`. The first registered user becomes the superadmin and is automatically assigned to the "Mail Service" organisation. All subsequent users create or join an organisation separately.

---

## Environments

`MONGODB_ENV` selects which URI is used:

| `MONGODB_ENV` | Variable used |
|---|---|
| `dev` | `MONGODB_URI_DEV` |
| `staging` | `MONGODB_URI_STAGING` |
| `prod` | `MONGODB_URI_PROD` |

npm scripts load the right `.env` file automatically via `dotenv-cli`.

---

## Send API (API key auth)

```http
POST /v1/send
X-API-KEY: your-app-api-key
Content-Type: application/json

{
  "template_slug": "welcome-email",
  "recipient": "user@example.com",
  "data": { "user_name": "Jane", "ctaUrl": "https://yourapp.com" }
}
```

---

## API Routes

### Public (no auth)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/v1/auth/register` | Register a new user |
| `POST` | `/v1/auth/login` | Login → JWT token |
| `GET` | `/v1/smtp-providers` | List SMTP provider presets |
| `GET` | `/v1/unsubscribe` | Handle unsubscribe links (HMAC-signed) |

### JWT auth (dashboard users)

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/v1/auth/me` | Get current user |
| `PUT` | `/v1/auth/me` | Update profile, password, avatar |
| `GET` | `/v1/apps` | List user's apps |
| `POST` | `/v1/apps` | Create app |
| `GET/PUT/DELETE` | `/v1/apps/:id` | Get/update/delete app |
| `POST` | `/v1/apps/:id/regenerate-key` | Regenerate API key |
| `GET/POST/PUT/DELETE` | `/v1/apps/:id/members` | Member management (CRUD permissions) |
| `GET` | `/v1/orgs/me` | Get user's organisation |
| `PUT` | `/v1/orgs/me` | Update org (admin only) |
| `GET` | `/v1/orgs/me/members` | List org members |
| `POST` | `/v1/orgs/me/members` | Invite member to org |
| `PUT/DELETE` | `/v1/orgs/me/members/:userId` | Update/remove org member |
| `POST` | `/v1/orgs/join` | Join org by ID |
| `POST` | `/v1/orgs` | Create a new organisation |

### JWT auth — superadmin only

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/v1/admin/users` | List all users (search/filter/paginate) |
| `PUT/DELETE` | `/v1/admin/users/:id` | Edit/delete user |
| `GET` | `/v1/admin/orgs` | List all organisations |
| `GET/PUT` | `/v1/admin/platform` | Platform-wide LLM config |

### API key auth (external callers)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/v1/send` | Send email via template |
| `POST` | `/v1/send/raw` | Send raw HTML email |
| `GET/POST/PUT/DELETE` | `/v1/templates` | Template management |
| `GET` | `/v1/logs` | Send logs (paginated) |
| `POST` | `/v1/preview/:slug` | Render a template (no send) |
| `POST` | `/v1/preview/raw` | Render raw HTML + Handlebars |
| `GET/POST/PUT/DELETE` | `/v1/payload-schemas` | Payload schema management |

### v2 API (API key auth, `Authorization: Bearer <key>`)

v2 runs beside v1 at `/v2` and accepts v1 app keys. v1 is unchanged. Full reference on the in-app docs page (`/docs`).

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/v2/emails` | Send: to list, cc, bcc, reply_to, text, attachments, headers, tags, template, alias, scheduled_at |
| `POST` | `/v2/emails/batch` | Up to 100 emails (strict, or `x-batch-validation: permissive`) |
| `GET` | `/v2/emails`, `/v2/emails/:id`, `/v2/emails/:id/events` | List, read and see events |
| `PATCH` / `POST` | `/v2/emails/:id`, `/v2/emails/:id/cancel` | Reschedule or cancel a scheduled email |
| `GET/POST/DELETE` | `/v2/api-keys` | Scoped keys (`full_access`, `sending_access`, one domain) |
| `GET/POST/GET/PATCH/DELETE` | `/v2/domains`, `POST /v2/domains/:id/verify` | Sending domains with DKIM signing, SPF/DMARC checks, open/click tracking |
| `GET/POST/PATCH/DELETE` | `/v2/webhooks`, `…/:id/events`, `…/events/:eid/replay`, `…/signing-secret/rotate` | Signed webhooks (Standard Webhooks), event log, replay |
| `POST` | `/v2/feedback` | Delivery results from your SMTP provider (delivered, bounced, complained) |
| `GET/POST/DELETE` | `/v2/suppressions` | Per-channel suppression list |
| `GET` | `/v2/metrics` | Counts and rates |
| `GET/POST/GET/PATCH/DELETE` | `/v2/templates`, `…/:id/publish`, `…/duplicate`, `…/versions`, `…/render` | Templates by id or slug (shared with v1) |
| `GET/POST/DELETE` | `/v2/aliases`, `POST /v2/aliases/:name/verify` | Sender aliases |
| `POST` | `/v2/messages`, `/v2/messages/batch` | SMS, WhatsApp and Telegram |
| `GET/POST/PATCH/DELETE` | `/v2/channels` | Connect Termii, Twilio, Africa's Talking, an HTTP gateway, WhatsApp Cloud API, Telegram or your phones |
| `GET/POST/PATCH/DELETE` | `/v2/devices`; `/v2/device/*` with `Authorization: Device <token>` | Phones that send SMS (heartbeat, claim, status, inbound) |
| `…` | `/v2/contacts`, `/v2/contacts/imports`, `/v2/segments`, `/v2/topics`, `/v2/contact-properties` | Contacts, CSV import, segments, topics, properties |
| `…` | `/v2/broadcasts`, `…/:id/send`, `…/:id/cancel`, `…/:id/recipients` | Broadcasts to a segment |
| `…` | `/v2/bimi/*` | BIMI sender logos |
| `GET/PUT/DELETE` | `/v2/app-icon`, `GET /v2/app-icon/options` | App icon: preset (shape, glyph, Kornekt colours) or an upload up to 50 KB |
| `GET` | `/v2`, `/v2/openapi.json` | API versions (no key) and the OpenAPI 3.1 spec |
| `GET` | `/v2/usage` | Calls per day, version and route |
| `GET/PUT/POST/DELETE` | `/v2/account`, `/v2/account/active-app`, `/v2/account/tokens` | People only: account, app switching, personal access tokens (`kpat_…`) |
| `…` | `/v2/apps`, `…/:id/api-key/rotate`, `…/:id/members` | People only: apps and members |
| `GET/PATCH/POST` | `/v2/conversations`, `…/:id/messages`; `POST /v2/inbound` | Two-way inbox for SMS, WhatsApp and Telegram |

People can call v2 with a dashboard session or a personal access token and pick the app with the `Kor-App-Id` header (or their active app). The `sandbox` messaging provider works on every channel with no account. Private builds add routes through `KORSEND_EXTENSIONS` (see `server/src/extensions.ts`).

Public v2 paths: `/icons/:app_id` (app icons), `/t/*` (open and click tracking), `/u/:token` (broadcast unsubscribe), `/v2/receipts/:token` (provider delivery receipts), `/bimi/*` (hosted logos).
Background work (queued and scheduled sends, webhooks, broadcasts) runs on a MongoDB-backed queue inside the server; set `KORSEND_QUEUE_WORKER=false` on instances that should not run it. Set `KORSEND_SECRET_KEY` once to encrypt DKIM keys, provider credentials and webhook secrets.

### JWT + API key auth

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/v1/ai/generate` | AI template/subject generation |
| `POST` | `/v1/ai/improve` | AI template improvement |
| `POST` | `/v1/ai/schema` | AI schema generation |
| `POST` | `/v1/ai/test` | Test LLM connection (superadmin) |

---

## Production

```bash
npm run build           # builds client + server
cd server && npm run start:prod   # serves everything on port 3001
```
