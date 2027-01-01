/**
 * OpenAPI 3.1 description of /v2, served at /v2/openapi.json. The SDKs (npm and
 * the other languages) are generated from it, so every v2 route is listed here;
 * test/v2/openapi.test.ts fails when a route is missing.
 */
type Schema = Record<string, unknown>;
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const str = (description?: string, extra: Schema = {}): Schema => ({ type: 'string', ...(description ? { description } : {}), ...extra });
const int = (description?: string): Schema => ({ type: 'integer', ...(description ? { description } : {}) });
const boolean = (description?: string): Schema => ({ type: 'boolean', ...(description ? { description } : {}) });
const arr = (items: Schema, description?: string): Schema => ({ type: 'array', items, ...(description ? { description } : {}) });
const obj = (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema => ({
  type: 'object', properties, ...(required.length ? { required } : {}), ...(description ? { description } : {}), additionalProperties: true,
});
const list = (item: string): Schema => obj({ object: str(undefined, { const: 'list' }), has_more: boolean(), data: arr(ref(item)) }, ['object', 'data', 'has_more']);
const anyObj: Schema = { type: 'object', additionalProperties: true };
const deleted = (object: string): Schema => obj({ object: str(undefined, { const: object }), id: str(), deleted: boolean() });
const addresses = { oneOf: [str(undefined, { format: 'email' }), arr(str(undefined, { format: 'email' }))] };
const tags = arr(obj({ name: str(), value: str() }, ['name']));

interface Op {
  summary: string;
  tag: string;
  body?: Schema;
  resp?: Schema;
  status?: number;
  auth?: 'app' | 'user' | 'none' | 'device';
  query?: string[];
  idempotent?: boolean;
  scope?: 'manage';
}

const ops: Record<string, Record<string, Op>> = {};
function add(method: string, path: string, op: Op) {
  (ops[path] ??= {})[method] = op;
}

// ─── Meta ────────────────────────────────────────────────────────────────────
add('get', '/', { summary: 'API versions and where their specs are', tag: 'Meta', auth: 'none', resp: anyObj });
add('get', '/openapi.json', { summary: 'This document', tag: 'Meta', auth: 'none', resp: anyObj });
add('get', '/usage', { summary: 'Calls per API version and route (v1 to v2 migration view)', tag: 'Meta', query: ['from', 'to'], resp: ref('Usage') });

// ─── Account and apps (people) ───────────────────────────────────────────────
add('get', '/account', { summary: 'Who is calling, their organisation, plan, entitlements and apps grouped by owner', tag: 'Account', auth: 'user', resp: ref('Account') });
add('put', '/account/active-app', { summary: 'Switch the active app (used when Kor-App-Id is not sent)', tag: 'Account', auth: 'user', body: obj({ app_id: str() }, ['app_id']), resp: anyObj });
add('get', '/account/tokens', { summary: 'List personal access tokens', tag: 'Account', auth: 'user', resp: list('AccessToken') });
add('post', '/account/tokens', { summary: 'Create a personal access token (kpat_…, shown once)', tag: 'Account', auth: 'user', status: 201, body: obj({ name: str(), expires_in_days: int('1 to 366') }, ['name']), resp: ref('AccessToken') });
add('delete', '/account/tokens/{id}', { summary: 'Revoke a personal access token', tag: 'Account', auth: 'user', resp: deleted('access_token') });
add('get', '/apps', { summary: 'Apps the person belongs to', tag: 'Apps', auth: 'user', resp: list('App') });
add('post', '/apps', { summary: 'Create an app', tag: 'Apps', auth: 'user', status: 201, body: ref('AppInput'), resp: ref('App') });
add('get', '/apps/{id}', { summary: 'Get an app', tag: 'Apps', auth: 'user', resp: ref('App') });
add('patch', '/apps/{id}', { summary: 'Update an app (SMTP needs manage)', tag: 'Apps', auth: 'user', body: ref('AppInput'), resp: ref('App') });
add('delete', '/apps/{id}', { summary: 'Delete an app (send confirm: the app name)', tag: 'Apps', auth: 'user', body: obj({ confirm: str() }, ['confirm']), resp: deleted('app') });
add('post', '/apps/{id}/api-key/rotate', { summary: "Rotate the app's v1-style key", tag: 'Apps', auth: 'user', resp: anyObj });
add('get', '/apps/{id}/members', { summary: 'List members', tag: 'Apps', auth: 'user', resp: list('AppMember') });
add('post', '/apps/{id}/members', { summary: 'Add a member by email', tag: 'Apps', auth: 'user', status: 201, body: ref('MemberInput'), resp: ref('AppMember') });
add('patch', '/apps/{id}/members/{userId}', { summary: "Change a member's role or permissions", tag: 'Apps', auth: 'user', body: ref('MemberInput'), resp: ref('AppMember') });
add('delete', '/apps/{id}/members/{userId}', { summary: 'Remove a member', tag: 'Apps', auth: 'user', resp: anyObj });
add('get', '/app-icon', { summary: "The app's icon", tag: 'Apps', resp: ref('AppIcon') });
add('get', '/app-icon/options', { summary: 'Shapes, glyphs, colours and upload limits for an icon picker', tag: 'Apps', resp: anyObj });
add('put', '/app-icon', { summary: 'Set the icon: a preset design or an upload of at most 50 KB', tag: 'Apps', body: ref('AppIconInput'), resp: ref('AppIcon') });
add('delete', '/app-icon', { summary: 'Back to the default icon', tag: 'Apps', resp: ref('AppIcon') });
add('get', '/api-keys', { summary: 'List API keys', tag: 'API keys', scope: 'manage', query: ['limit', 'after', 'before'], resp: list('ApiKey') });
add('post', '/api-keys', { summary: 'Create an API key (ks_live_…, shown once)', tag: 'API keys', scope: 'manage', status: 201, body: obj({ name: str(), permission: str(undefined, { enum: ['full_access', 'sending_access'] }), domain_id: str() }, ['name']), resp: ref('ApiKey') });
add('delete', '/api-keys/{id}', { summary: 'Revoke an API key', tag: 'API keys', scope: 'manage', resp: deleted('api_key') });

// ─── Emails ──────────────────────────────────────────────────────────────────
add('post', '/emails', { summary: 'Send an email', tag: 'Emails', idempotent: true, body: ref('EmailInput'), resp: obj({ id: str() }, ['id']) });
add('post', '/emails/batch', { summary: 'Send up to 100 emails (header x-batch-validation: strict | permissive)', tag: 'Emails', idempotent: true, body: arr(ref('EmailInput')), resp: obj({ data: arr(obj({ id: str() })), errors: arr(obj({ index: int(), message: str() })) }) });
add('get', '/emails', { summary: 'List emails', tag: 'Emails', query: ['limit', 'after', 'before'], resp: list('Email') });
add('get', '/emails/{id}', { summary: 'Get an email', tag: 'Emails', resp: ref('Email') });
add('get', '/emails/{id}/events', { summary: "An email's events", tag: 'Emails', resp: anyObj });
add('patch', '/emails/{id}', { summary: 'Reschedule a scheduled email', tag: 'Emails', body: obj({ scheduled_at: str('ISO 8601 or "in 2 hours"') }, ['scheduled_at']), resp: anyObj });
add('post', '/emails/{id}/cancel', { summary: 'Cancel a scheduled email', tag: 'Emails', resp: anyObj });
add('post', '/feedback', { summary: "Report a delivery result from the app's SMTP provider", tag: 'Emails', status: 202, body: obj({ email_id: str(), message_id: str(), type: str(undefined, { enum: ['delivered', 'delivery_delayed', 'bounced', 'complained'] }), bounce_type: str(undefined, { enum: ['hard', 'soft'] }), message: str(), recipients: arr(str()) }, ['type']), resp: anyObj });
add('get', '/suppressions', { summary: 'List suppressed addresses', tag: 'Emails', query: ['channel', 'limit', 'after', 'before'], resp: list('Suppression') });
add('post', '/suppressions', { summary: 'Suppress an address on a channel', tag: 'Emails', status: 201, body: obj({ channel: str(undefined, { enum: ['email', 'sms', 'whatsapp', 'telegram', 'kornekt'] }), address: str() }, ['address']), resp: ref('Suppression') });
add('delete', '/suppressions/{id}', { summary: 'Remove a suppression', tag: 'Emails', resp: deleted('suppression') });
add('get', '/metrics', { summary: 'Counts and rates for emails and messages', tag: 'Emails', query: ['from', 'to'], resp: anyObj });

// ─── Templates and aliases ───────────────────────────────────────────────────
add('get', '/templates', { summary: 'List templates (the app\'s and global ones)', tag: 'Templates', query: ['limit', 'after', 'before'], resp: list('Template') });
add('post', '/templates', { summary: 'Create a template', tag: 'Templates', status: 201, body: ref('TemplateInput'), resp: ref('Template') });
add('get', '/templates/{id}', { summary: 'Get a template by id or slug', tag: 'Templates', resp: ref('Template') });
add('patch', '/templates/{id}', { summary: 'Edit the draft', tag: 'Templates', body: ref('TemplateInput'), resp: ref('Template') });
add('delete', '/templates/{id}', { summary: 'Delete a template', tag: 'Templates', resp: deleted('template') });
add('post', '/templates/{id}/publish', { summary: 'Save the draft as a new version and publish it', tag: 'Templates', body: obj({ note: str() }), resp: ref('Template') });
add('post', '/templates/{id}/duplicate', { summary: 'Copy a template', tag: 'Templates', status: 201, resp: ref('Template') });
add('get', '/templates/{id}/versions', { summary: 'List versions', tag: 'Templates', resp: anyObj });
add('get', '/templates/{id}/versions/{v}', { summary: 'Get one version with its content', tag: 'Templates', resp: anyObj });
add('post', '/templates/{id}/versions/{v}/publish', { summary: 'Publish an older or newer version (roll back or forward)', tag: 'Templates', resp: ref('Template') });
add('post', '/templates/{id}/versions/{v}/restore', { summary: 'Copy a version into the draft', tag: 'Templates', resp: ref('Template') });
add('delete', '/templates/{id}/versions/{v}', { summary: 'Delete a version that is not published', tag: 'Templates', resp: anyObj });
add('post', '/templates/{id}/render', { summary: 'Render with variables (no send)', tag: 'Templates', body: obj({ variables: anyObj, version: int() }), resp: anyObj });
add('get', '/aliases', { summary: 'List sender aliases', tag: 'Templates', resp: anyObj });
add('post', '/aliases', { summary: 'Add a sender alias (sends a verification email)', tag: 'Templates', status: 201, body: obj({ name: str(), from_email: str(), from_name: str() }, ['name', 'from_email']), resp: anyObj });
add('delete', '/aliases/{name}', { summary: 'Remove an alias', tag: 'Templates', resp: anyObj });
add('post', '/aliases/{name}/verify', { summary: 'Send the verification email again', tag: 'Templates', resp: anyObj });

// ─── Domains and webhooks ────────────────────────────────────────────────────
add('get', '/domains', { summary: 'List domains', tag: 'Domains', scope: 'manage', query: ['limit', 'after', 'before'], resp: list('Domain') });
add('post', '/domains', { summary: 'Add a domain (DKIM key generated)', tag: 'Domains', scope: 'manage', status: 201, body: obj({ name: str(), open_tracking: boolean(), click_tracking: boolean() }, ['name']), resp: ref('Domain') });
add('get', '/domains/{id}', { summary: 'Get a domain', tag: 'Domains', scope: 'manage', resp: ref('Domain') });
add('patch', '/domains/{id}', { summary: 'Turn open and click tracking on or off', tag: 'Domains', scope: 'manage', body: obj({ open_tracking: boolean(), click_tracking: boolean() }), resp: ref('Domain') });
add('delete', '/domains/{id}', { summary: 'Remove a domain', tag: 'Domains', scope: 'manage', resp: deleted('domain') });
add('post', '/domains/{id}/verify', { summary: 'Check the DNS records', tag: 'Domains', scope: 'manage', resp: ref('Domain') });
add('post', '/bimi/check', { summary: 'Check DMARC readiness for BIMI', tag: 'Domains', body: obj({ domain: str() }, ['domain']), resp: anyObj });
add('put', '/bimi/logo', { summary: 'Upload an SVG logo (and VMC/CMC) for BIMI', tag: 'Domains', body: obj({ domain: str(), svg: str(), certificate_pem: str() }, ['domain', 'svg']), resp: anyObj });
add('get', '/bimi/{domain}', { summary: 'The hosted BIMI logo and record', tag: 'Domains', resp: anyObj });
add('post', '/bimi/{domain}/verify', { summary: 'Check the published BIMI record', tag: 'Domains', resp: anyObj });
add('get', '/webhooks', { summary: 'List webhooks', tag: 'Webhooks', scope: 'manage', query: ['limit', 'after', 'before'], resp: list('Webhook') });
add('post', '/webhooks', { summary: 'Create a webhook (returns signing_secret)', tag: 'Webhooks', scope: 'manage', status: 201, body: ref('WebhookInput'), resp: ref('Webhook') });
add('get', '/webhooks/{id}', { summary: 'Get a webhook', tag: 'Webhooks', scope: 'manage', resp: ref('Webhook') });
add('patch', '/webhooks/{id}', { summary: 'Update a webhook', tag: 'Webhooks', scope: 'manage', body: ref('WebhookInput'), resp: ref('Webhook') });
add('delete', '/webhooks/{id}', { summary: 'Delete a webhook', tag: 'Webhooks', scope: 'manage', resp: deleted('webhook') });
add('get', '/webhooks/{id}/events', { summary: 'Delivery log (30 days)', tag: 'Webhooks', scope: 'manage', query: ['limit', 'after', 'before'], resp: anyObj });
add('post', '/webhooks/{id}/events/{eid}/replay', { summary: 'Send an event again', tag: 'Webhooks', scope: 'manage', status: 202, resp: anyObj });
add('post', '/webhooks/{id}/signing-secret/rotate', { summary: 'Rotate the signing secret', tag: 'Webhooks', scope: 'manage', resp: ref('Webhook') });
add('get', '/webhooks/{id}/signing-secret', { summary: 'Show the signing secret', tag: 'Webhooks', scope: 'manage', resp: anyObj });

// ─── Messages, inbox, channels, devices ─────────────────────────────────────
add('post', '/messages', { summary: 'Send an SMS, WhatsApp, Telegram or Kornekt message', tag: 'Messages', idempotent: true, body: ref('MessageInput'), resp: obj({ id: str(), status: str() }) });
add('post', '/messages/batch', { summary: 'Send up to 100 messages', tag: 'Messages', idempotent: true, body: arr(ref('MessageInput')), resp: anyObj });
add('get', '/messages', { summary: 'List messages', tag: 'Messages', query: ['channel', 'limit', 'after', 'before'], resp: list('Message') });
add('get', '/messages/{id}', { summary: 'Get a message', tag: 'Messages', resp: ref('Message') });
add('get', '/conversations', { summary: 'The inbox: customer conversations', tag: 'Messages', query: ['status', 'channel', 'unread', 'limit', 'after', 'before'], resp: list('Conversation') });
add('get', '/conversations/{id}', { summary: 'Get a conversation', tag: 'Messages', resp: ref('Conversation') });
add('patch', '/conversations/{id}', { summary: 'Close, reopen or mark read', tag: 'Messages', body: obj({ status: str(undefined, { enum: ['open', 'closed'] }), read: boolean() }), resp: ref('Conversation') });
add('get', '/conversations/{id}/messages', { summary: 'Messages in a conversation, newest first', tag: 'Messages', query: ['limit', 'after', 'before'], resp: anyObj });
add('post', '/conversations/{id}/messages', { summary: 'Reply on the same channel', tag: 'Messages', body: obj({ text: str(), provider: str() }, ['text']), resp: anyObj });
add('post', '/inbound', { summary: 'Hand over a message a customer sent (custom gateways, or to test)', tag: 'Messages', status: 201, body: obj({ channel: str(), from: str(), text: str(), provider: str() }, ['channel', 'from', 'text']), resp: anyObj });
add('get', '/channels', { summary: 'Connected providers, and every provider with its credential fields', tag: 'Messages', scope: 'manage', resp: anyObj });
add('post', '/channels', { summary: 'Connect a provider for a channel', tag: 'Messages', scope: 'manage', status: 201, body: obj({ channel: str(), provider: str(), credentials: anyObj, sender: str() }, ['channel', 'provider']), resp: anyObj });
add('patch', '/channels/{channel}', { summary: 'Turn a channel on or off', tag: 'Messages', scope: 'manage', body: obj({ enabled: boolean() }, ['enabled']), resp: anyObj });
add('delete', '/channels/{channel}', { summary: 'Disconnect a channel', tag: 'Messages', scope: 'manage', resp: anyObj });
add('get', '/devices', { summary: 'Phones that send SMS for the app', tag: 'Messages', scope: 'manage', resp: anyObj });
add('post', '/devices', { summary: 'Register a phone (returns its token once)', tag: 'Messages', scope: 'manage', status: 201, body: obj({ name: str(), phone_number: str() }, ['name', 'phone_number']), resp: anyObj });
add('patch', '/devices/{id}', { summary: 'Turn a phone on or off', tag: 'Messages', scope: 'manage', body: obj({ enabled: boolean() }, ['enabled']), resp: anyObj });
add('delete', '/devices/{id}', { summary: 'Remove a phone', tag: 'Messages', scope: 'manage', resp: anyObj });
add('post', '/device/heartbeat', { summary: 'Phone: I am online', tag: 'Device gateway', auth: 'device', resp: anyObj });
add('post', '/device/messages/claim', { summary: 'Phone: take up to 50 queued messages', tag: 'Device gateway', auth: 'device', body: obj({ limit: int() }), resp: anyObj });
add('post', '/device/messages/{id}/status', { summary: 'Phone: report sent, delivered or failed', tag: 'Device gateway', auth: 'device', body: obj({ status: str(undefined, { enum: ['sent', 'delivered', 'failed'] }), error: str() }, ['status']), resp: anyObj });
add('post', '/device/inbound', { summary: 'Phone: a customer sent this', tag: 'Device gateway', auth: 'device', body: obj({ from: str(), text: str() }, ['from']), resp: anyObj });

// ─── Contacts and broadcasts ─────────────────────────────────────────────────
add('get', '/contacts', { summary: 'List contacts', tag: 'Contacts', query: ['segment_id', 'email', 'limit', 'after', 'before'], resp: list('Contact') });
add('post', '/contacts', { summary: 'Create a contact', tag: 'Contacts', status: 201, body: ref('ContactInput'), resp: ref('Contact') });
add('post', '/contacts/imports', { summary: 'Import contacts from CSV (up to 10,000 rows)', tag: 'Contacts', body: obj({ csv: str(), segment_id: str() }, ['csv']), resp: anyObj });
add('get', '/contacts/{id}', { summary: 'Get a contact by id or email', tag: 'Contacts', resp: ref('Contact') });
add('patch', '/contacts/{id}', { summary: 'Update a contact', tag: 'Contacts', body: ref('ContactInput'), resp: ref('Contact') });
add('delete', '/contacts/{id}', { summary: 'Delete a contact', tag: 'Contacts', resp: deleted('contact') });
add('post', '/contacts/{id}/segments/{segmentId}', { summary: 'Add to a segment', tag: 'Contacts', resp: ref('Contact') });
add('delete', '/contacts/{id}/segments/{segmentId}', { summary: 'Remove from a segment', tag: 'Contacts', resp: ref('Contact') });
for (const [p, tag, name] of [['/segments', 'Contacts', 'segment'], ['/topics', 'Contacts', 'topic'], ['/contact-properties', 'Contacts', 'contact property']] as const) {
  add('get', p, { summary: `List ${name === 'contact property' ? 'contact properties' : `${name}s`}`, tag, query: ['limit', 'after', 'before'], resp: anyObj });
  add('post', p, { summary: `Create a ${name}`, tag, status: 201, body: anyObj, resp: anyObj });
  if (p !== '/contact-properties') add('get', `${p}/{id}`, { summary: `Get a ${name}`, tag, resp: anyObj });
  if (p !== '/segments') add('patch', `${p}/{id}`, { summary: `Update a ${name}`, tag, body: anyObj, resp: anyObj });
  add('delete', `${p}/{id}`, { summary: `Delete a ${name}`, tag, resp: anyObj });
}
add('get', '/broadcasts', { summary: 'List broadcasts', tag: 'Broadcasts', query: ['limit', 'after', 'before'], resp: list('Broadcast') });
add('post', '/broadcasts', { summary: 'Create a broadcast (send: true to send now or at scheduled_at)', tag: 'Broadcasts', status: 201, body: ref('BroadcastInput'), resp: ref('Broadcast') });
add('get', '/broadcasts/{id}', { summary: 'Get a broadcast', tag: 'Broadcasts', resp: ref('Broadcast') });
add('patch', '/broadcasts/{id}', { summary: 'Edit a draft', tag: 'Broadcasts', body: ref('BroadcastInput'), resp: ref('Broadcast') });
add('delete', '/broadcasts/{id}', { summary: 'Delete a draft or scheduled broadcast', tag: 'Broadcasts', resp: deleted('broadcast') });
add('post', '/broadcasts/{id}/send', { summary: 'Send now or at scheduled_at', tag: 'Broadcasts', body: obj({ scheduled_at: str() }), resp: ref('Broadcast') });
add('post', '/broadcasts/{id}/cancel', { summary: 'Stop a scheduled or sending broadcast', tag: 'Broadcasts', resp: ref('Broadcast') });
add('get', '/broadcasts/{id}/recipients', { summary: 'Each email the broadcast sent', tag: 'Broadcasts', query: ['limit', 'after', 'before'], resp: anyObj });

const schemas: Record<string, Schema> = {
  Error: obj({ statusCode: int(), name: str('e.g. validation_error, missing_api_key, invalid_api_key, restricted_api_key, forbidden, app_required, not_found, conflict, plan_upgrade_required'), message: str() }, ['statusCode', 'name', 'message']),
  Usage: anyObj,
  Account: anyObj,
  AccessToken: obj({ object: str(), id: str(), name: str(), token_prefix: str(), token: str('Only when created'), last_used_at: str(), expires_at: str(), created_at: str() }),
  App: obj({ object: str(), id: str(), name: str(), url: str(), owner_id: str(), smtp: anyObj, role: str(), permissions: obj({ read: boolean(), write: boolean(), delete: boolean(), manage: boolean() }), icon_url: str(), api_key: str('Only for people with manage permission'), created_at: str() }),
  AppInput: obj({ name: str(), url: str(), smtp: obj({ host: str(), port: int(), secure: boolean(), user: str(), password: str(), from_name: str(), from_email: str() }) }),
  AppMember: obj({ object: str(), user_id: str(), name: str(), email: str(), role: str(), permissions: anyObj }),
  MemberInput: obj({ email: str(), role: str(undefined, { enum: ['owner', 'editor', 'viewer'] }), permissions: obj({ read: boolean(), write: boolean(), delete: boolean(), manage: boolean() }) }),
  AppIcon: obj({ object: str(), app_id: str(), kind: str(undefined, { enum: ['default', 'preset', 'upload'] }), preset: ref('IconPreset'), content_type: str(), url: str(), bytes: int(), updated_at: str() }),
  IconPreset: obj({ shape: str(undefined, { enum: ['circle', 'rounded', 'square', 'hexagon'] }), glyph: str('"initials" or a glyph from /app-icon/options'), text: str('1 or 2 characters'), background: str('#rrggbb'), background_to: str('#rrggbb, for a gradient'), foreground: str('#rrggbb') }),
  AppIconInput: obj({ preset: ref('IconPreset'), upload: obj({ content_type: str(undefined, { enum: ['image/svg+xml', 'image/png', 'image/webp', 'image/jpeg'] }), data: str('base64, 50 KB at most') }, ['content_type', 'data']) }),
  ApiKey: obj({ object: str(), id: str(), name: str(), permission: str(), domain_id: str(), token_prefix: str(), token: str('Only when created'), last_used_at: str(), created_at: str() }),
  EmailInput: obj({
    from: str('address or "Name <address>"'), alias: str('a verified sender alias'), to: addresses, cc: addresses, bcc: addresses, reply_to: addresses,
    subject: str(), html: str(), text: str(), template: obj({ id: str('id or slug'), version: int(), variables: anyObj }, ['id']),
    attachments: arr(obj({ filename: str(), content: str('base64'), path: str('https URL'), content_type: str(), content_id: str() }, ['filename'])),
    headers: anyObj, tags, scheduled_at: str('ISO 8601 or "in 2 hours"'),
  }, ['to']),
  Email: obj({ object: str(), id: str(), from: str(), to: arr(str()), cc: arr(str()), bcc: arr(str()), reply_to: arr(str()), subject: str(), html: str(), text: str(), tags, last_event: str(), scheduled_at: str(), sent_at: str(), created_at: str() }),
  Suppression: obj({ object: str(), id: str(), channel: str(), address: str(), reason: str(), source: str(), created_at: str() }),
  TemplateInput: obj({ name: str(), slug: str(), subject: str(), html: str(), sender_name: str(), use_layout: boolean(), layout_slug: str(), is_layout: boolean() }),
  Template: obj({ object: str(), id: str(), slug: str(), name: str(), subject: str(), html: str(), global: boolean(), published_version: int(), draft_changed: boolean(), created_at: str() }),
  Domain: obj({ object: str(), id: str(), name: str(), status: str(), records: arr(obj({ record: str(), name: str(), type: str(), value: str(), required: boolean(), status: str() })), open_tracking: boolean(), click_tracking: boolean() }),
  WebhookInput: obj({ endpoint: str('https URL'), events: arr(str()), status: str(undefined, { enum: ['enabled', 'disabled'] }), description: str() }),
  Webhook: obj({ object: str(), id: str(), endpoint: str(), events: arr(str()), status: str(), signing_secret: str('Only when created or rotated') }),
  MessageInput: obj({ channel: str(undefined, { enum: ['sms', 'whatsapp', 'telegram', 'kornekt'] }), to: str(), text: str(), provider: str('termii, twilio, africastalking, http, whatsapp_cloud, telegram, device or sandbox'), device_id: str(), whatsapp_template: obj({ name: str(), language: str(), parameters: arr(str()) }, ['name']), tags, scheduled_at: str() }, ['channel', 'to']),
  Message: obj({ object: str(), id: str(), channel: str(), provider: str(), to: str(), text: str(), segments: int(), status: str(), error: str(), created_at: str() }),
  Conversation: obj({ object: str(), id: str(), channel: str(), address: str(), contact_id: str(), status: str(), unread: int(), started_by: str(undefined, { enum: ['customer', 'app'] }), last_message_at: str(), last_preview: str() }),
  ContactInput: obj({ email: str(), first_name: str(), last_name: str(), phone: str('E.164'), telegram: str(), unsubscribed: boolean(), properties: anyObj, segment_ids: arr(str()), topics: arr(obj({ id: str(), subscription: str(undefined, { enum: ['opt_in', 'opt_out'] }) })) }),
  Contact: obj({ object: str(), id: str(), email: str(), first_name: str(), last_name: str(), phone: str(), telegram: str(), unsubscribed: boolean(), properties: anyObj, segment_ids: arr(str()), topics: anyObj }),
  BroadcastInput: obj({ name: str(), segment_id: str(), topic_id: str(), from: str(), reply_to: addresses, subject: str(), html: str(), text: str(), send: boolean(), scheduled_at: str() }),
  Broadcast: obj({ object: str(), id: str(), name: str(), segment_id: str(), status: str(), stats: anyObj, scheduled_at: str(), sent_at: str() }),
};

const PARAMS: Record<string, Schema> = {
  limit: { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
  after: { name: 'after', in: 'query', schema: { type: 'string' }, description: 'Id of the last item you have' },
  before: { name: 'before', in: 'query', schema: { type: 'string' }, description: 'Id of the first item you have' },
};

export function buildV2Spec(serverUrl: string): Schema {
  const paths: Record<string, Schema> = {};
  for (const [path, methods] of Object.entries(ops)) {
    const item: Schema = {};
    for (const [method, op] of Object.entries(methods)) {
      const pathParams = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
      const query = (op.query ?? []).map((q) => PARAMS[q] ?? { name: q, in: 'query', schema: { type: 'string' } });
      const headers: Schema[] = [];
      if (op.idempotent) headers.push({ name: 'Idempotency-Key', in: 'header', schema: { type: 'string', maxLength: 256 }, description: 'Repeat-safe sends: same key and body within 24 hours returns the first answer' });
      if (!op.auth || op.auth === 'app') headers.push({ name: 'Kor-App-Id', in: 'header', schema: { type: 'string' }, description: 'With a personal access token or dashboard session: the app to act on (else the active app)' });
      const security = op.auth === 'none' ? [] : op.auth === 'device' ? [{ device: [] }] : op.auth === 'user' ? [{ bearer: [] }] : [{ bearer: [] }, { apiKeyHeader: [] }];
      item[method] = {
        summary: op.summary, tags: [op.tag],
        operationId: `${method}${path.replace(/\{(\w+)\}/g, 'By_$1').replace(/[^A-Za-z0-9]+(.)?/g, (_m, c: string) => (c ? c.toUpperCase() : ''))}`,
        ...(op.scope ? { description: 'Needs a full_access key, or manage permission for a person.' } : {}),
        parameters: [...pathParams, ...query, ...headers],
        ...(op.body ? { requestBody: { required: true, content: { 'application/json': { schema: op.body } } } } : {}),
        responses: {
          [String(op.status ?? 200)]: { description: 'OK', content: { 'application/json': { schema: op.resp ?? anyObj } } },
          default: { description: 'Error', content: { 'application/json': { schema: ref('Error') } } },
        },
        security,
      };
    }
    paths[path] = item;
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'Kor Send API', version: '2.0.0',
      description: 'Email, SMS, WhatsApp, Telegram and Kornekt messages for developers. v2 runs beside the frozen v1 API and accepts v1 keys.',
    },
    servers: [{ url: `${serverUrl}/v2` }],
    tags: ['Meta', 'Account', 'Apps', 'API keys', 'Emails', 'Templates', 'Domains', 'Webhooks', 'Messages', 'Device gateway', 'Contacts', 'Broadcasts'].map((name) => ({ name })),
    paths,
    components: {
      schemas,
      securitySchemes: {
        bearer: { type: 'http', scheme: 'bearer', description: 'An app key (v1 key or ks_live_), a personal access token (kpat_) or a dashboard session' },
        apiKeyHeader: { type: 'apiKey', in: 'header', name: 'X-API-KEY' },
        device: { type: 'http', scheme: 'bearer', description: 'Authorization: Device <token> from POST /v2/devices' },
      },
    },
  };
}

/** Method + path pairs in the spec, for the coverage test. */
export function specRoutes(): string[] {
  return Object.entries(ops).flatMap(([p, m]) => Object.keys(m).map((method) => `${method.toUpperCase()} ${p}`));
}
