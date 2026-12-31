import type { IOutboundMessage, MessageChannel } from '../models/OutboundMessage';

/** What a caller asks for: one message on one channel. */
export interface MessageRequest {
  appId: string;
  channel: MessageChannel;
  to: string;
  text: string;
  /** Provider-specific options, e.g. { device_id } for the device gateway. */
  options?: Record<string, unknown>;
}

/**
 * A channel provider. Each app picks one per channel (device gateway, Twilio,
 * Termii, WhatsApp Cloud API, Telegram Bot API...). Providers that hand the
 * message to someone else right away return it as "sent"; queue-based ones,
 * like the device gateway, return it as "queued".
 */
export interface ChannelProvider {
  readonly id: string;
  readonly channels: MessageChannel[];
  send(req: MessageRequest): Promise<IOutboundMessage>;
}

export class MessageError extends Error {
  constructor(public code: 'validation_error' | 'no_device' | 'not_found' | 'invalid_state', message: string) {
    super(message);
  }
}

/** E.164: + then 8 to 15 digits, first digit not 0. */
export const isE164 = (s: string) => /^\+[1-9]\d{7,14}$/.test(s);
