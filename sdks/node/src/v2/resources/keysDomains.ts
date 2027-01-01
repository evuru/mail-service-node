import { Resource, enc } from './base.ts';
import { paginate, type List, type ListParams } from '../../core/pagination.ts';
import type {
  ApiKey, CreateApiKeyParams, CreatedApiKey, CreateDomainParams, Deleted, Domain, UpdateDomainParams,
  BimiCheck, BimiLogo, BimiVerification, UploadBimiLogoParams,
} from '../types.ts';

/**
 * /v2/api-keys: the app's access controls. Create full_access keys for servers that
 * manage the app, and sending_access keys (optionally locked to one domain) for
 * anything that only sends. Needs a full_access key.
 */
export class ApiKeys extends Resource {
  create(params: CreateApiKeyParams) { return this.http.post<CreatedApiKey>('/api-keys', params); }
  list(params: ListParams = {}) { return this.http.get<List<ApiKey>>('/api-keys', { query: { ...params } }); }
  listAll() { return paginate<ApiKey>(this.http, '/api-keys'); }
  remove(id: string) { return this.http.delete<Deleted<'api_key'>>(`/api-keys/${enc(id)}`); }
}

/** /v2/domains: add a sending domain, publish its DNS records, verify. */
export class Domains extends Resource {
  create(params: CreateDomainParams) { return this.http.post<Domain>('/domains', params); }
  list(params: ListParams = {}) { return this.http.get<List<Domain>>('/domains', { query: { ...params } }); }
  listAll() { return paginate<Domain>(this.http, '/domains'); }
  get(id: string) { return this.http.get<Domain>(`/domains/${enc(id)}`); }
  /** Switches open and click tracking. */
  update(id: string, params: UpdateDomainParams) { return this.http.patch<Domain>(`/domains/${enc(id)}`, params); }
  remove(id: string) { return this.http.delete<Deleted<'domain'>>(`/domains/${enc(id)}`); }
  /** Looks up the DNS records now and updates the domain's status. */
  verify(id: string) { return this.http.post<Domain>(`/domains/${enc(id)}/verify`); }
}

/** /v2/bimi: the brand logo that mail apps show next to your emails. */
export class Bimi extends Resource {
  /** Is the domain's DMARC policy strict enough for BIMI? */
  check(domain: string) { return this.http.post<BimiCheck>('/bimi/check', { domain }); }
  /** Converts the SVG to SVG Tiny PS, hosts it, and returns the DNS record to publish. */
  uploadLogo(params: UploadBimiLogoParams) { return this.http.put<BimiLogo>('/bimi/logo', params); }
  get(domain: string) { return this.http.get<BimiLogo>(`/bimi/${enc(domain)}`); }
  verify(domain: string) { return this.http.post<BimiVerification>(`/bimi/${enc(domain)}/verify`); }
}
