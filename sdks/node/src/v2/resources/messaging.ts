import { Resource, enc } from './base.ts';
import { paginate, type List, type ListParams } from '../../core/pagination.ts';
import type {
  ChannelList, ChannelConfig, ConnectChannelParams, CreateDeviceParams, CreatedDevice, Deleted, Device,
  Message, MessageChannel, SendMessageParams,
} from '../types.ts';
import type { SendOptions } from './emails.ts';

/** /v2/messages: one API for SMS, WhatsApp and Telegram. */
export class Messages extends Resource {
  send(params: SendMessageParams, opts: SendOptions = {}) {
    return this.http.post<{ id: string; status: string }>('/messages', params, opts);
  }
  /** Up to 100 messages. Good ones are sent; bad ones come back in `errors`. */
  batch(messages: SendMessageParams[], opts: SendOptions = {}) {
    return this.http.post<{ data: { id: string; status: string }[]; errors: { index: number; message: string }[] }>('/messages/batch', messages, opts);
  }
  list(params: ListParams & { channel?: MessageChannel } = {}) { return this.http.get<List<Message>>('/messages', { query: { ...params } }); }
  listAll(params: { channel?: MessageChannel } = {}) { return paginate<Message>(this.http, '/messages', { ...params }); }
  get(id: string) { return this.http.get<Message>(`/messages/${enc(id)}`); }
}

/** /v2/channels: connect a provider account (Termii, Twilio, WhatsApp Cloud, Telegram, your own phones) per channel. */
export class Channels extends Resource {
  /** Connected channels, plus `providers`: every provider and the credential fields it needs. */
  list() { return this.http.get<ChannelList>('/channels'); }
  /** Connects or replaces the provider for a channel. */
  connect(params: ConnectChannelParams) { return this.http.post<ChannelConfig>('/channels', params); }
  update(channel: string, params: { enabled: boolean }) { return this.http.patch<ChannelConfig>(`/channels/${enc(channel)}`, params); }
  enable(channel: string) { return this.update(channel, { enabled: true }); }
  disable(channel: string) { return this.update(channel, { enabled: false }); }
  disconnect(channel: string) { return this.http.delete<Deleted<'channel'>>(`/channels/${enc(channel)}`); }
}

/** /v2/devices: phones that send SMS for the app. Each gets a token for the phone app (see KorSendDevice). */
export class Devices extends Resource {
  create(params: CreateDeviceParams) { return this.http.post<CreatedDevice>('/devices', params); }
  list() { return this.http.get<List<Device>>('/devices'); }
  update(id: string, params: { enabled: boolean }) { return this.http.patch<Device>(`/devices/${enc(id)}`, params); }
  remove(id: string) { return this.http.delete<Deleted<'device'>>(`/devices/${enc(id)}`); }
}
