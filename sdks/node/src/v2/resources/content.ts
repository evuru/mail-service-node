import { Resource, enc } from './base.ts';
import { paginate, type List, type ListParams } from '../../core/pagination.ts';
import type {
  Alias, CreateAliasParams, CreateTemplateParams, Deleted, RenderedTemplate, Template, TemplateVersion, UpdateTemplateParams,
} from '../types.ts';

/**
 * /v2/templates, addressed by id or slug. Versioning works like a document:
 * `update` edits the draft, `publish` saves the draft as the next version and makes
 * it the one sends use, `versions` lists them, and sends can pin `template.version`.
 */
export class Templates extends Resource {
  create(params: CreateTemplateParams) { return this.http.post<Template>('/templates', params); }
  list(params: ListParams = {}) { return this.http.get<List<Template>>('/templates', { query: { ...params } }); }
  listAll() { return paginate<Template>(this.http, '/templates'); }
  get(idOrSlug: string) { return this.http.get<Template>(`/templates/${enc(idOrSlug)}`); }
  /** Edits the draft. Sends keep using the published version until you publish. */
  update(idOrSlug: string, params: UpdateTemplateParams) { return this.http.patch<Template>(`/templates/${enc(idOrSlug)}`, params); }
  remove(idOrSlug: string) { return this.http.delete<Deleted<'template'>>(`/templates/${enc(idOrSlug)}`); }
  /** Saves the draft as a new version and makes it live. */
  publish(idOrSlug: string, params: { note?: string } = {}) { return this.http.post<Template>(`/templates/${enc(idOrSlug)}/publish`, params); }
  duplicate(idOrSlug: string) { return this.http.post<Template>(`/templates/${enc(idOrSlug)}/duplicate`); }
  versions(idOrSlug: string) { return this.http.get<List<TemplateVersion>>(`/templates/${enc(idOrSlug)}/versions`); }
  /** Renders with variables, without sending. Leave out `version` to render the published one. */
  render(idOrSlug: string, params: { variables?: Record<string, unknown>; version?: number } = {}) {
    return this.http.post<RenderedTemplate>(`/templates/${enc(idOrSlug)}/render`, params);
  }
}

/** /v2/aliases: named senders (billing@, support@) that must be verified by email before use. */
export class Aliases extends Resource {
  create(params: CreateAliasParams) { return this.http.post<Alias>('/aliases', params); }
  list() { return this.http.get<List<Alias>>('/aliases'); }
  remove(name: string) { return this.http.delete<{ object: 'alias'; name: string; deleted: true }>(`/aliases/${enc(name)}`); }
  /** Sends a fresh verification link. */
  resendVerification(name: string) { return this.http.post<Alias>(`/aliases/${enc(name)}/verify`); }
}
