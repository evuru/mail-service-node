import { HttpClient, type ClientOptions } from '../core/http.ts';
import { enc } from './resources/base.ts';

/**
 * The phone's side of the SMS device gateway, with the token from `korSend.devices.create`.
 * A phone app calls `heartbeat` now and then, `claim` to take messages to send,
 * `reportStatus` after each one, and `inbound` for replies (STOP opts the sender out).
 */
export class KorSendDevice {
  readonly http: HttpClient;
  constructor(deviceToken: string, options: ClientOptions = {}) {
    if (!deviceToken) throw new Error('Missing device token.');
    this.http = new HttpClient('/v2/device', { type: 'device', token: deviceToken }, options);
  }
  heartbeat() { return this.http.post<{ object: 'heartbeat'; device_id: string; ok: true }>('/heartbeat'); }
  /** Takes up to `limit` (1-50, default 10) queued messages; they become "sending". */
  claim(params: { limit?: number } = {}) {
    return this.http.post<{ object: 'list'; has_more: false; data: { id: string; to: string; text: string; attempts: number }[] }>('/messages/claim', params);
  }
  reportStatus(id: string, params: { status: 'sent' | 'delivered' | 'failed'; error?: string }) {
    return this.http.post<{ object: 'message'; id: string; status: string }>(`/messages/${enc(id)}/status`, params);
  }
  inbound(params: { from: string; text?: string }) {
    return this.http.post<{ object: 'inbound'; opted_out: boolean }>('/inbound', params);
  }
}
