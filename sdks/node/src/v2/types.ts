/** Shapes of the v2 API. Dates are ISO 8601 strings. */

export interface Deleted<O extends string = string> { object: O; id: string; deleted: true }
export interface Tag { name: string; value?: string }

// ─── API keys ────────────────────────────────────────────────────────────────
/** full_access can use every route; sending_access can only send, optionally from one domain. */
export type ApiKeyPermission = 'full_access' | 'sending_access';
export interface ApiKey {
  object: 'api_key'; id: string; name: string; permission: ApiKeyPermission; domain_id: string | null;
  token_prefix: string; last_used_at: string | null; created_at: string;
}
export interface CreatedApiKey extends ApiKey { /** Shown once. Store it now. */ token: string }
export interface CreateApiKeyParams { name: string; permission?: ApiKeyPermission; /** Only for sending_access keys. */ domain_id?: string }

// ─── Emails ──────────────────────────────────────────────────────────────────
export interface Attachment {
  filename: string;
  /** Base64 content, or a `path` URL to fetch. */
  content?: string;
  path?: string;
  content_type?: string;
  /** Set to embed inline and reference with cid:<content_id>. */
  content_id?: string;
}
export interface SendEmailParams {
  /** "Name <address>" or an address on a verified domain. Use `alias` instead to send as a sender alias. */
  from?: string;
  alias?: string;
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  reply_to?: string | string[];
  subject?: string;
  html?: string;
  text?: string;
  /** A stored template by id or slug, in place of html/text. */
  template?: { id: string; version?: number; variables?: Record<string, unknown> };
  attachments?: Attachment[];
  headers?: Record<string, string>;
  tags?: Tag[];
  /** ISO 8601, or text like "in 1 hour". */
  scheduled_at?: string;
}
export type EmailEventType =
  | 'queued' | 'scheduled' | 'sent' | 'delivered' | 'delivery_delayed' | 'bounced' | 'complained'
  | 'opened' | 'clicked' | 'failed' | 'suppressed' | 'canceled';
export interface Email {
  object: 'email'; id: string; from: string; to: string[]; cc: string[]; bcc: string[]; reply_to: string[];
  subject: string; html: string | null; text: string | null; tags: Tag[]; headers: Record<string, string>;
  attachments: { filename: string; content_type: string | null; size: number; content_id: string | null }[];
  alias: string | null; template: { id: string; slug: string; version: number } | null; last_event: EmailEventType | string;
  scheduled_at: string | null; sent_at: string | null; created_at: string; message_id: string | null; broadcast_id: string | null;
}
export interface EmailEvent { object: 'email_event'; id: string; type: EmailEventType | string; data: Record<string, unknown>; created_at: string }
export interface BatchOptions {
  idempotencyKey?: string;
  /** strict (default): one bad email fails the batch. permissive: send the good ones and list the errors. */
  validation?: 'strict' | 'permissive';
}
export interface BatchResult { data: { id: string }[]; errors?: { index: number; message: string }[] }

// ─── Domains ─────────────────────────────────────────────────────────────────
export interface DnsRecord { record: string; type: string; name: string; value: string; ttl?: string | number; priority?: number; status: string; [k: string]: unknown }
export interface Domain {
  object: 'domain'; id: string; name: string; status: 'not_started' | 'pending' | 'verified' | 'failed' | 'temporary_failure' | string;
  records: DnsRecord[]; open_tracking: boolean; click_tracking: boolean; last_checked_at: string | null; created_at: string;
  bimi?: { logo_id: string | null; setup: string };
}
export interface CreateDomainParams { name: string; open_tracking?: boolean; click_tracking?: boolean }
export interface UpdateDomainParams { open_tracking?: boolean; click_tracking?: boolean }

// ─── Webhooks ────────────────────────────────────────────────────────────────
export type WebhookEventType =
  | 'email.sent' | 'email.delivered' | 'email.delivery_delayed' | 'email.bounced' | 'email.complained'
  | 'email.opened' | 'email.clicked' | 'email.failed' | 'email.scheduled' | 'email.suppressed' | 'email.canceled'
  | 'message.queued' | 'message.sent' | 'message.delivered' | 'message.read' | 'message.failed'
  | 'contact.created' | 'contact.updated' | 'contact.deleted'
  | 'domain.created' | 'domain.updated' | 'domain.deleted';
export interface Webhook { object: 'webhook'; id: string; endpoint: string; events: WebhookEventType[]; status: 'enabled' | 'disabled'; description: string; created_at: string }
export interface CreatedWebhook extends Webhook { signing_secret: string }
export interface CreateWebhookParams { endpoint: string; events: WebhookEventType[]; description?: string }
export interface UpdateWebhookParams { endpoint?: string; events?: WebhookEventType[]; status?: 'enabled' | 'disabled'; description?: string }
export interface WebhookDelivery {
  object: 'webhook_event'; id: string; event_id: string; type: WebhookEventType; status: string; attempts: number;
  response_status: number | null; response_body: string | null; last_attempt_at: string | null; created_at: string; payload: unknown;
}

// ─── Suppressions, metrics, feedback ─────────────────────────────────────────
export type Channel = 'email' | 'sms' | 'whatsapp' | 'telegram' | 'kornekt';
export interface Suppression { object: 'suppression'; id: string; channel: Channel; address: string; reason: string; source: string | null; created_at: string }
export interface CreateSuppressionParams { address: string; channel?: Channel }
export interface Metrics {
  object: 'metrics'; from: string; to: string;
  emails: {
    events: Record<string, number>; unique_emails: Record<string, number>;
    rates: { delivery_rate: number; open_rate: number; click_rate: number; bounce_rate: number; complaint_rate: number };
    daily: ({ date: string } & Record<string, number | string>)[];
  };
  messages: Record<string, Record<string, number>>;
}
export interface FeedbackParams {
  email_id?: string; message_id?: string;
  type: 'delivered' | 'delivery_delayed' | 'bounced' | 'complained';
  bounce_type?: 'hard' | 'soft'; message?: string; recipients?: string[];
}

// ─── Templates and aliases ───────────────────────────────────────────────────
export interface Template {
  object: 'template'; id: string; slug: string; name: string; subject: string; html?: string;
  sender_name: string; use_layout: boolean; layout_slug: string | null; is_layout: boolean;
  /** Global templates are shared by every app and can be read, not edited. */
  global: boolean;
  /** The version sends use; null until the first publish (sends use the draft). */
  published_version: number | null;
  created_at: string; updated_at: string;
}
export interface CreateTemplateParams { name: string; slug?: string; subject: string; html: string; sender_name?: string; use_layout?: boolean; layout_slug?: string; is_layout?: boolean }
export type UpdateTemplateParams = Partial<Omit<CreateTemplateParams, 'slug' | 'is_layout'>>;
export interface TemplateVersion { object: 'template_version'; version: number; subject: string; note: string; published: boolean; created_at: string }
export interface RenderedTemplate { object: 'rendered_template'; id: string; version: number; subject: string; html: string; text: string }
export interface Alias { object: 'alias'; name: string; from_email: string; from_name: string; verified: boolean; verification_expires_at: string | null; verification_email_sent?: boolean }
export interface CreateAliasParams { name: string; from_email: string; from_name?: string }

// ─── Messages, channels, devices ─────────────────────────────────────────────
export type MessageChannel = 'sms' | 'whatsapp' | 'telegram' | 'kornekt';
export type MessageStatus = 'queued' | 'scheduled' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed' | 'suppressed' | 'canceled';
export interface SendMessageParams {
  channel: MessageChannel;
  /** E.164 phone number for sms and whatsapp; a chat id for telegram. */
  to: string;
  text?: string;
  /** Pick a connected provider, or `device` to send from a phone. Default: the channel's connected provider. */
  provider?: string;
  device_id?: string;
  whatsapp_template?: { name: string; language?: string; parameters?: string[] };
  tags?: Tag[];
  scheduled_at?: string;
}
export interface Message {
  object: 'message'; id: string; channel: MessageChannel; provider: string; to: string; text: string; segments?: number;
  whatsapp_template: { name: string; language: string; parameters: string[] } | null;
  status: MessageStatus; error: string | null; tags: Tag[]; device_id: string | null; provider_message_id: string | null;
  created_at: string; sent_at: string | null; delivered_at: string | null; read_at: string | null;
}
export interface ChannelConfig { object: 'channel'; id: string; channel: MessageChannel; provider: string; sender: string | null; enabled: boolean; receipt_url: string | null; created_at: string; updated_at: string }
export interface ChannelProvider { id: string; label: string; channels: MessageChannel[]; credential_fields: string[] }
export interface ChannelList { object: 'list'; has_more: false; data: ChannelConfig[]; providers: ChannelProvider[] }
export interface ConnectChannelParams { channel: 'sms' | 'whatsapp' | 'telegram'; provider: string; sender?: string; credentials?: Record<string, string> }
export interface Device { object: 'device'; id: string; name: string; phone_number: string | null; enabled: boolean; online: boolean; last_seen_at: string | null; created_at: string }
export interface CreatedDevice extends Device { /** The phone's token. Shown once. */ token: string }
export interface CreateDeviceParams { name: string; phone_number?: string }

// ─── Contacts, segments, topics, properties ──────────────────────────────────
export type Subscription = 'opt_in' | 'opt_out';
export interface Contact {
  object: 'contact'; id: string; email: string; first_name: string | null; last_name: string | null; unsubscribed: boolean;
  properties: Record<string, string | number>; segment_ids: string[]; topics: { id: string; subscription: Subscription }[];
  created_at: string; updated_at: string;
}
export interface CreateContactParams {
  email: string; first_name?: string; last_name?: string; unsubscribed?: boolean;
  properties?: Record<string, string | number>; segment_ids?: string[]; topics?: { id: string; subscription: Subscription }[];
}
export type UpdateContactParams = Partial<Omit<CreateContactParams, 'email'>>;
export interface ContactImportParams { /** A header row with email, then first_name, last_name, unsubscribed and property keys. */ csv: string; segment_id?: string }
export interface ContactImport { object: 'contact_import'; created: number; updated: number; skipped: number; errors: { row: number; message: string }[]; ignored_columns: string[] }
export interface Segment { object: 'segment'; id: string; name: string; created_at: string; contacts?: number }
export interface Topic { object: 'topic'; id: string; name: string; description: string; default_subscription: Subscription; visibility: 'public' | 'private'; created_at: string }
export interface CreateTopicParams { name: string; description?: string; default_subscription?: Subscription; visibility?: 'public' | 'private' }
export interface ContactProperty { object: 'contact_property'; id: string; key: string; type: 'string' | 'number'; fallback_value: string | number | null; created_at: string }
export interface CreateContactPropertyParams { key: string; type: 'string' | 'number'; fallback_value?: string | number | null }

// ─── Broadcasts ──────────────────────────────────────────────────────────────
export interface Broadcast {
  object: 'broadcast'; id: string; name: string; segment_id: string; topic_id: string | null; from: string; reply_to: string[];
  subject: string; html: string | null; text: string | null; status: 'draft' | 'scheduled' | 'sending' | 'sent' | 'canceled' | string;
  scheduled_at: string | null; sent_at: string | null; stats: Record<string, number>; created_at: string;
}
export interface CreateBroadcastParams {
  segment_id: string; from: string; subject: string; html?: string; text?: string; name?: string; topic_id?: string | null;
  reply_to?: string | string[];
  /** Send straight away (or at scheduled_at) instead of saving a draft. */
  send?: boolean; scheduled_at?: string;
}
export type UpdateBroadcastParams = Partial<Omit<CreateBroadcastParams, 'send' | 'scheduled_at'>>;
export interface BroadcastRecipient { object: 'broadcast_recipient'; email_id: string; contact_id: string | null; to: string; last_event: string; created_at: string }

// ─── BIMI ────────────────────────────────────────────────────────────────────
export interface BimiCheck { object: 'bimi_check'; domain: string; dmarc: Record<string, unknown> & { ready: boolean } }
export interface BimiLogo {
  object: 'bimi_logo'; id: string; domain: string; logo_url: string; certificate_url: string | null;
  record: Record<string, unknown>; changes?: string[]; dmarc?: unknown; certificate_note?: string | null;
}
export interface BimiVerification { object: 'bimi_verification'; domain: string; verified: boolean; record: unknown; dmarc: unknown }
export interface UploadBimiLogoParams { domain: string; svg: string; certificate_pem?: string }
