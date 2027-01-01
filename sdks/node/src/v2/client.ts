import { HttpClient, type ClientOptions } from '../core/http.ts';
import { CURRENT_API_VERSION } from '../core/version.ts';
import { Emails } from './resources/emails.ts';
import { ApiKeys, Bimi, Domains } from './resources/keysDomains.ts';
import { Webhooks } from './resources/webhooks.ts';
import { Feedback, MetricsResource, Suppressions } from './resources/deliverability.ts';
import { Aliases, Templates } from './resources/content.ts';
import { Channels, Devices, Messages } from './resources/messaging.ts';
import { Broadcasts, ContactProperties, Contacts, Segments, Topics } from './resources/audience.ts';
import { KorSendV1 } from '../v1/client.ts';

export type KorSendOptions = ClientOptions;

const env = (name: string) => (typeof process !== 'undefined' ? process.env?.[name] : undefined);

/**
 * The Kor Send client for API v2.
 *
 *   const korSend = new KorSend('ks_live_...');
 *   const { data, error } = await korSend.emails.send({ from, to, subject, html });
 *
 * Takes a v2 key (ks_live_…) or an app's v1 key. What the key may do is set when
 * the key is made: full_access keys can use everything here, sending_access keys
 * can only call `emails.send`, `emails.batch`, `messages.send` and `messages.batch`.
 * `korSend.v1` talks to the frozen v1 API with the same key (v1 accepts v1 keys only).
 */
export class KorSend {
  static readonly apiVersion = CURRENT_API_VERSION;
  readonly apiVersion = CURRENT_API_VERSION;
  /** The HTTP layer, for plug-ins and routes this SDK does not wrap yet. */
  readonly http: HttpClient;

  readonly emails: Emails;
  readonly apiKeys: ApiKeys;
  readonly domains: Domains;
  readonly bimi: Bimi;
  readonly webhooks: Webhooks;
  readonly suppressions: Suppressions;
  readonly metrics: MetricsResource;
  readonly feedback: Feedback;
  readonly templates: Templates;
  readonly aliases: Aliases;
  readonly messages: Messages;
  readonly channels: Channels;
  readonly devices: Devices;
  readonly contacts: Contacts;
  readonly segments: Segments;
  readonly topics: Topics;
  readonly contactProperties: ContactProperties;
  readonly broadcasts: Broadcasts;

  private readonly key: string;
  private v1Client?: KorSendV1;

  constructor(apiKey?: string, options: KorSendOptions = {}) {
    const key = apiKey ?? env('KOR_SEND_API_KEY');
    if (!key) throw new Error('Missing API key. Pass it to new KorSend(key) or set KOR_SEND_API_KEY.');
    this.key = key;
    this.http = new HttpClient(`/${CURRENT_API_VERSION}`, { type: 'bearer', token: key }, options);
    const h = this.http;
    this.emails = new Emails(h);
    this.apiKeys = new ApiKeys(h);
    this.domains = new Domains(h);
    this.bimi = new Bimi(h);
    this.webhooks = new Webhooks(h);
    this.suppressions = new Suppressions(h);
    this.metrics = new MetricsResource(h);
    this.feedback = new Feedback(h);
    this.templates = new Templates(h);
    this.aliases = new Aliases(h);
    this.messages = new Messages(h);
    this.channels = new Channels(h);
    this.devices = new Devices(h);
    this.contacts = new Contacts(h);
    this.segments = new Segments(h);
    this.topics = new Topics(h);
    this.contactProperties = new ContactProperties(h);
    this.broadcasts = new Broadcasts(h);
  }

  /** `ks_live_…` keys are scoped v2 keys; anything else is an app's v1 key (full access). */
  get keyType(): 'v2_key' | 'v1_app_key' {
    return this.key.startsWith('ks_live_') ? 'v2_key' : 'v1_app_key';
  }

  /** The frozen v1 API with the same key and options. */
  get v1(): KorSendV1 {
    if (!this.v1Client) {
      if (this.keyType === 'v2_key') {
        throw new Error('v1 only accepts an app\'s v1 key. Create the v1 client with that key: new KorSendV1(appKey).');
      }
      this.v1Client = new KorSendV1(this.key, this.http.options);
    }
    return this.v1Client;
  }

  /**
   * Adds a resource to this client, for plug-ins (a private package, or routes this
   * SDK does not wrap yet). The factory gets the client's HTTP layer:
   *   const ks = new KorSend(key).extend('reports', (http) => new Reports(http));
   */
  extend<K extends string, R>(name: K, make: (http: HttpClient) => R): this & { readonly [P in K]: R } {
    if (name in this) throw new Error(`KorSend already has "${name}".`);
    Object.defineProperty(this, name, { value: make(this.http), enumerable: true });
    return this as this & { readonly [P in K]: R };
  }
}
