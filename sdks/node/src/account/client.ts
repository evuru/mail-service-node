import { HttpClient, type ClientOptions, type Result } from '../core/http.ts';
import { KorSendError } from '../core/errors.ts';
import { enc } from '../v2/resources/base.ts';
import { KorSend } from '../v2/client.ts';
import type { V1Object } from '../v1/client.ts';

export type AppRole = 'owner' | 'editor' | 'viewer';
export interface AppPermissions { can_read: boolean; can_write: boolean; can_delete: boolean; can_manage: boolean }
export interface AccountUser { _id: string; name: string; email: string; role: string; is_active: boolean; org_id: string | null; is_org_admin: boolean; [k: string]: unknown }
export interface AccountApp {
  _id: string; app_name: string; app_url: string; api_key: string; owner_id: string;
  my_role: AppRole; my_permissions: AppPermissions | null;
  [k: string]: unknown;
}
export interface CreateAppParams {
  app_name: string; app_url?: string;
  smtp_host?: string; smtp_port?: number; smtp_secure?: boolean; smtp_user?: string; smtp_pass?: string; smtp_from_name?: string;
}
export interface UpdateAppParams extends Partial<CreateAppParams> {
  smtp_from_email?: string; llm_enabled?: boolean; llm_min_role?: AppRole;
}
/** Give a role (its default permissions) or set each permission. */
export interface MemberParams extends Partial<AppPermissions> { role?: AppRole }

/**
 * The account side of Kor Send: what a signed-in person does on the dashboard.
 * Apps and who can use them, sender aliases, the organisation, and switching
 * between apps. Works with a dashboard session token (from `login`), not an API key.
 *
 *   const { data } = await KorSendAccount.login(email, password);
 *   const account = data.account;
 *   const { data: acme } = await account.switchApp(appId);   // a KorSend client for that app
 *   await acme.emails.send({ ... });
 */
export class KorSendAccount {
  readonly http: HttpClient;
  private active: { appId: string; client: KorSend } | null = null;

  /** Signs in with email and password and returns the session token and an account client. */
  static async login(email: string, password: string, options: ClientOptions = {}): Promise<Result<{ token: string; user: AccountUser; account: KorSendAccount }>> {
    const http = new HttpClient('/v1', { type: 'none' }, options);
    const res = await http.post<{ token: string; user: AccountUser }>('/auth/login', { email, password });
    if (res.error) return res;
    return { ...res, data: { ...res.data, account: new KorSendAccount(res.data.token, options) } };
  }

  constructor(sessionToken: string, options: ClientOptions = {}) {
    if (!sessionToken) throw new Error('Missing session token. Use KorSendAccount.login(email, password).');
    this.http = new HttpClient('/v1', { type: 'bearer', token: sessionToken }, options);
  }

  me() { return this.http.get<AccountUser>('/auth/me'); }
  updateMe(params: { name?: string; email?: string; password?: string; phone?: string; profile_image_base64?: string }) {
    return this.http.put<{ token: string; user: AccountUser }>('/auth/me', params);
  }

  // ─── Apps ──────────────────────────────────────────────────────────────────
  readonly apps = {
    /** Apps you belong to, with your role and permissions in each. */
    list: () => this.http.get<AccountApp[]>('/apps'),
    create: (params: CreateAppParams) => this.http.post<AccountApp>('/apps', params),
    get: (appId: string) => this.http.get<AccountApp>(`/apps/${enc(appId)}`),
    /** SMTP fields need manage permission; the rest need write permission. */
    update: (appId: string, params: UpdateAppParams) => this.http.put<AccountApp>(`/apps/${enc(appId)}`, params),
    remove: (appId: string) => this.http.delete<{ message: string }>(`/apps/${enc(appId)}`),
    /** Replaces the app's v1 key. The old key stops working at once. */
    regenerateKey: (appId: string) => this.http.post<{ api_key: string }>(`/apps/${enc(appId)}/regenerate-key`),
    members: {
      list: (appId: string) => this.http.get<V1Object[]>(`/apps/${enc(appId)}/members`),
      add: (appId: string, params: MemberParams & { email: string }) => this.http.post<V1Object>(`/apps/${enc(appId)}/members`, params),
      update: (appId: string, userId: string, params: MemberParams) => this.http.put<V1Object>(`/apps/${enc(appId)}/members/${enc(userId)}`, params),
      remove: (appId: string, userId: string) => this.http.delete<{ message: string }>(`/apps/${enc(appId)}/members/${enc(userId)}`),
    },
    aliases: {
      list: (appId: string) => this.http.get<V1Object[]>(`/apps/${enc(appId)}/aliases`),
      create: (appId: string, params: { name: string; from_email: string; from_name?: string }) => this.http.post<V1Object>(`/apps/${enc(appId)}/aliases`, params),
      remove: (appId: string, name: string) => this.http.delete<V1Object>(`/apps/${enc(appId)}/aliases/${enc(name)}`),
      resendVerification: (appId: string, name: string) => this.http.post<V1Object>(`/apps/${enc(appId)}/aliases/${enc(name)}/resend`),
    },
  };

  // ─── Organisation ──────────────────────────────────────────────────────────
  readonly org = {
    get: () => this.http.get<V1Object>('/orgs/me'),
    create: (params: { name: string }) => this.http.post<V1Object>('/orgs', params),
    update: (params: { name?: string; logo_base64?: string }) => this.http.put<V1Object>('/orgs/me', params),
    /** Your plan and its limits (changing plan is done on the dashboard). */
    plan: () => this.http.get<V1Object>('/orgs/me/plan'),
    members: {
      list: () => this.http.get<V1Object[]>('/orgs/me/members'),
      add: (params: { email: string; is_org_admin?: boolean }) => this.http.post<V1Object>('/orgs/me/members', params),
      update: (userId: string, params: { is_org_admin: boolean }) => this.http.put<V1Object>(`/orgs/me/members/${enc(userId)}`, params),
      remove: (userId: string) => this.http.delete<{ ok: true }>(`/orgs/me/members/${enc(userId)}`),
    },
  };

  /** The public plan list. */
  plans() { return this.http.get<V1Object[]>('/plans'); }

  // ─── Switching apps ────────────────────────────────────────────────────────
  /**
   * Makes an app the active one and returns a KorSend client for it (using the app's
   * key, so it can do everything the app's key allows). You must be a member of the app.
   */
  async switchApp(appId: string): Promise<Result<KorSend>> {
    const res = await this.apps.get(appId);
    if (res.error) return res;
    if (!res.data.api_key) {
      return { data: null, error: new KorSendError(403, 'forbidden', 'This app\'s key is not available to your account.'), headers: res.headers };
    }
    const client = new KorSend(res.data.api_key, this.http.options);
    this.active = { appId, client };
    return { data: client, error: null, headers: res.headers };
  }

  /** The id of the active app, or null. */
  get activeAppId(): string | null { return this.active?.appId ?? null; }

  /** The KorSend client for the active app. Call `switchApp` first. */
  get app(): KorSend {
    if (!this.active) throw new Error('No active app. Call account.switchApp(appId) first.');
    return this.active.client;
  }

  /** Forgets the active app. */
  clearActiveApp() { this.active = null; }
}
