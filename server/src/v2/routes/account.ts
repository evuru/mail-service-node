import { Router, Request } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { EmailApp, IEmailApp } from '../../models/EmailApp';
import { AppMember, IAppMember, canRead, canWrite, canDelete, canManage, permissionsFromRole } from '../../models/AppMember';
import { User } from '../../models/User';
import { Organization } from '../../models/Organization';
import { Plan } from '../../models/Plan';
import { AccessToken, IAccessToken, UserSettings } from '../../models/AccountSettings';
import { clearAppTransporter } from '../../config/smtp';
import { AppIcon } from '../../models/AppIcon';
import { getPlanLimitsForOwner } from '../../services/planLimits';
import { sha256 } from '../../lib/secretBox';
import { newAccessToken } from '../auth';
import { entitlementsForOwner } from '../entitlements';
import { wrap, str, bool, iso, isEmail, publicBase } from '../http';
import { notFound, validation, V2Error } from '../errors';

const perms = (m: IAppMember) => ({ read: canRead(m), write: canWrite(m), delete: canDelete(m), manage: canManage(m) });

/** An app as v2 shows it. SMTP password never leaves; the API key only for managers. */
export function serializeApp(a: IEmailApp, m: IAppMember | null, superadmin = false, base = '') {
  const p = m ? perms(m) : { read: true, write: superadmin, delete: superadmin, manage: superadmin };
  return {
    object: 'app', id: a._id, name: a.app_name, url: a.app_url || null, owner_id: a.owner_id,
    smtp: { host: a.smtp_host, port: a.smtp_port, secure: a.smtp_secure, user: a.smtp_user, from_name: a.smtp_from_name, from_email: a.smtp_from_email, password_set: !!a.smtp_pass },
    role: m?.role ?? null, permissions: p, icon_url: `${base}/icons/${a._id}`,
    ...(p.manage ? { api_key: a.api_key } : {}),
    created_at: iso(a.created_at),
  };
}

const serializeToken = (t: IAccessToken) => ({
  object: 'access_token', id: t._id, name: t.name, token_prefix: t.token_prefix,
  last_used_at: iso(t.last_used_at), expires_at: iso(t.expires_at), created_at: iso(t.created_at),
});

async function membership(req: Request, appId: string) {
  const user = req.v2User!;
  const app = await EmailApp.findById(appId);
  const m = app && await AppMember.findOne({ app_id: app._id, user_id: user._id });
  if (!app || (!m && user.role !== 'superadmin')) throw notFound('App');
  const p = m ? perms(m) : { read: true, write: true, delete: true, manage: true };
  return { app, m, p };
}

/**
 * The person's own account (dashboard session or personal access token):
 *   GET  /v2/account                   who they are, their organisation and plan, every app they can open
 *   PUT  /v2/account/active-app        { app_id } the app used when Kor-App-Id is not sent (account switching)
 *   GET, POST /v2/account/tokens, DELETE /v2/account/tokens/:id   personal access tokens for the SDK
 */
export function accountRouter(): Router {
  const r = Router();

  r.get('/', wrap(async (req, res) => {
    const user = req.v2User!;
    const memberships = await AppMember.find({ user_id: user._id });
    const apps = await EmailApp.find({ _id: { $in: memberships.map((m) => m.app_id) } }).sort({ created_at: -1 });
    const byApp = new Map(memberships.map((m) => [m.app_id, m]));
    const owners = [...new Set(apps.map((a) => a.owner_id))];
    const orgs = await Organization.find({ created_by: { $in: owners } }).select('name slug created_by plan_id').lean();
    const orgByOwner = new Map(orgs.map((o) => [o.created_by, o]));
    const settings = await UserSettings.findOne({ user_id: user._id }).lean();
    const org = user.org_id ? await Organization.findById(user.org_id).select('name slug plan_id plan_expires_at').lean() : null;
    const plan = org?.plan_id ? await Plan.findById(org.plan_id).select('name slug').lean() : null;
    const activeStillValid = settings?.active_app_id && byApp.has(settings.active_app_id);
    res.json({
      object: 'account',
      user: { id: user._id, name: user.name, email: user.email, role: user.role },
      organization: org ? { id: org._id, name: org.name, slug: org.slug, plan: plan ? { id: plan._id, name: plan.name, slug: plan.slug } : null, plan_expires_at: iso(org.plan_expires_at ?? null) } : null,
      entitlements: await entitlementsForOwner(user._id),
      active_app_id: activeStillValid ? settings!.active_app_id : apps[0]?._id ?? null,
      // Apps grouped by the account that owns them, for an account switcher.
      accounts: owners.map((ownerId) => {
        const o = orgByOwner.get(ownerId);
        return {
          owner_id: ownerId, organization: o ? { id: o._id, name: o.name, slug: o.slug } : null, own: ownerId === user._id,
          apps: apps.filter((a) => a.owner_id === ownerId).map((a) => ({ id: a._id, name: a.app_name, icon_url: `${publicBase(req)}/icons/${a._id}`, role: byApp.get(a._id)?.role ?? null, permissions: perms(byApp.get(a._id)!) })),
        };
      }),
    });
  }));

  r.put('/active-app', wrap(async (req, res) => {
    const appId = str(req.body?.app_id, 'app_id', { required: true })!;
    const { app, m } = await membership(req, appId);
    await UserSettings.updateOne({ user_id: req.v2User!._id }, { $set: { active_app_id: app._id } }, { upsert: true });
    res.json({ object: 'active_app', app_id: app._id, name: app.app_name, role: m?.role ?? null });
  }));

  r.get('/tokens', wrap(async (req, res) => {
    const tokens = await AccessToken.find({ user_id: req.v2User!._id }).sort({ created_at: -1 });
    res.json({ object: 'list', has_more: false, data: tokens.map(serializeToken) });
  }));

  r.post('/tokens', wrap(async (req, res) => {
    const name = str(req.body?.name, 'name', { required: true, max: 50 })!;
    const days = req.body?.expires_in_days;
    if (days !== undefined && days !== null && (!Number.isInteger(days) || days < 1 || days > 366)) throw validation('expires_in_days must be a whole number from 1 to 366');
    if (await AccessToken.countDocuments({ user_id: req.v2User!._id }) >= 50) throw new V2Error(409, 'conflict', 'You have 50 access tokens. Delete one first.');
    const token = newAccessToken();
    const t = await AccessToken.create({
      user_id: req.v2User!._id, name, token_hash: sha256(token), token_prefix: token.slice(0, 10),
      expires_at: days ? new Date(Date.now() + days * 86_400_000) : null,
    });
    res.status(201).json({ ...serializeToken(t), token });
  }));

  r.delete('/tokens/:id', wrap(async (req, res) => {
    const t = await AccessToken.findOneAndDelete({ _id: req.params.id, user_id: req.v2User!._id });
    if (!t) throw notFound('Access token');
    res.json({ object: 'access_token', id: t._id, deleted: true });
  }));

  return r;
}

function smtpPatch(b: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  const s = (b.smtp ?? {}) as Record<string, unknown>;
  if (s.host !== undefined) out.smtp_host = str(s.host, 'smtp.host', { max: 253 }) ?? '';
  if (s.port !== undefined) { if (!Number.isInteger(s.port) || (s.port as number) < 1 || (s.port as number) > 65535) throw validation('smtp.port must be a port number'); out.smtp_port = s.port; }
  if (s.secure !== undefined) out.smtp_secure = bool(s.secure, 'smtp.secure');
  if (s.user !== undefined) out.smtp_user = str(s.user, 'smtp.user', { max: 320 }) ?? '';
  if (s.password !== undefined) out.smtp_pass = str(s.password, 'smtp.password', { max: 1000 }) ?? '';
  if (s.from_name !== undefined) out.smtp_from_name = str(s.from_name, 'smtp.from_name', { max: 200 }) ?? '';
  if (s.from_email !== undefined) {
    const e = str(s.from_email, 'smtp.from_email', { max: 320 }) ?? '';
    if (e && !isEmail(e)) throw validation('smtp.from_email must be an email address');
    out.smtp_from_email = e.toLowerCase();
  }
  return out;
}

/**
 * Apps, for the dashboard and the SDK (a person's session or access token):
 *   GET, POST /v2/apps; GET, PATCH, DELETE /v2/apps/:id; POST /v2/apps/:id/api-key/rotate
 *   GET, POST /v2/apps/:id/members; PATCH, DELETE /v2/apps/:id/members/:userId
 * Same rules as the dashboard: write to edit, manage for SMTP, keys, members and delete.
 */
export function appsRouter(): Router {
  const r = Router();

  r.get('/', wrap(async (req, res) => {
    const user = req.v2User!;
    const memberships = await AppMember.find({ user_id: user._id });
    const byApp = new Map(memberships.map((m) => [m.app_id, m]));
    const apps = await EmailApp.find({ _id: { $in: [...byApp.keys()] } }).sort({ created_at: -1 });
    res.json({ object: 'list', has_more: false, data: apps.map((a) => serializeApp(a, byApp.get(a._id) ?? null, false, publicBase(req))) });
  }));

  r.post('/', wrap(async (req, res) => {
    const user = req.v2User!;
    const b = req.body ?? {};
    const name = str(b.name, 'name', { required: true, max: 100 })!;
    const limits = await getPlanLimitsForOwner(user._id);
    if (limits.max_apps !== -1 && await EmailApp.countDocuments({ owner_id: user._id }) >= limits.max_apps) {
      throw new V2Error(402, 'plan_limit', `Your plan allows ${limits.max_apps} apps.`);
    }
    const app = await EmailApp.create({
      app_name: name, owner_id: user._id, app_url: str(b.url, 'url', { max: 2048 }) ?? '',
      smtp_from_name: name, ...smtpPatch(b),
    });
    const m = await AppMember.create({ app_id: app._id, user_id: user._id, role: 'owner', ...permissionsFromRole('owner') });
    res.status(201).json(serializeApp(app, m, false, publicBase(req)));
  }));

  r.get('/:id', wrap(async (req, res) => {
    const { app, m } = await membership(req, req.params.id);
    res.json(serializeApp(app, m, req.v2User!.role === 'superadmin', publicBase(req)));
  }));

  r.patch('/:id', wrap(async (req, res) => {
    const { app, m, p } = await membership(req, req.params.id);
    if (!p.write) throw new V2Error(403, 'forbidden', 'You need write permission on this app.');
    const b = req.body ?? {};
    const update: Record<string, unknown> = {};
    if (b.name !== undefined) update.app_name = str(b.name, 'name', { required: true, max: 100 });
    if (b.url !== undefined) update.app_url = str(b.url, 'url', { max: 2048 }) ?? '';
    const smtp = smtpPatch(b);
    if (Object.keys(smtp).length) {
      if (!p.manage) throw new V2Error(403, 'forbidden', 'You need manage permission to change SMTP settings.');
      Object.assign(update, smtp);
      clearAppTransporter(app._id);
    }
    const updated = await EmailApp.findByIdAndUpdate(app._id, { $set: update }, { new: true });
    res.json(serializeApp(updated!, m, req.v2User!.role === 'superadmin', publicBase(req)));
  }));

  r.delete('/:id', wrap(async (req, res) => {
    const { app, p } = await membership(req, req.params.id);
    if (!p.manage) throw new V2Error(403, 'forbidden', 'You need manage permission to delete this app.');
    if (req.body?.confirm !== app.app_name) throw validation(`To delete, send { "confirm": "${app.app_name}" }`);
    await EmailApp.deleteOne({ _id: app._id });
    await AppIcon.deleteOne({ app_id: app._id });
    await AppMember.deleteMany({ app_id: app._id });
    clearAppTransporter(app._id);
    res.json({ object: 'app', id: app._id, deleted: true });
  }));

  r.post('/:id/api-key/rotate', wrap(async (req, res) => {
    const { app, p } = await membership(req, req.params.id);
    if (!p.manage) throw new V2Error(403, 'forbidden', 'You need manage permission to rotate the API key.');
    const updated = await EmailApp.findByIdAndUpdate(app._id, { $set: { api_key: uuidv4() } }, { new: true });
    res.json({ object: 'app_api_key', app_id: app._id, api_key: updated!.api_key });
  }));

  r.get('/:id/members', wrap(async (req, res) => {
    const { app } = await membership(req, req.params.id);
    const members = await AppMember.find({ app_id: app._id });
    const users = await User.find({ _id: { $in: members.map((m) => m.user_id) } }).select('name email').lean();
    const byId = new Map(users.map((u) => [u._id, u]));
    res.json({
      object: 'list', has_more: false,
      data: members.map((m) => ({ object: 'app_member', user_id: m.user_id, name: byId.get(m.user_id)?.name ?? null, email: byId.get(m.user_id)?.email ?? null, role: m.role, permissions: perms(m) })),
    });
  }));

  const parsePerms = (b: Record<string, unknown>) => {
    const role = b.role as string | undefined;
    if (role !== undefined && !['owner', 'editor', 'viewer'].includes(role)) throw validation('role must be owner, editor or viewer');
    const p = (b.permissions ?? {}) as Record<string, unknown>;
    for (const k of Object.keys(p)) if (!['read', 'write', 'delete', 'manage'].includes(k) || typeof p[k] !== 'boolean') throw validation('permissions takes read, write, delete and manage as true or false');
    return { role, p };
  };

  r.post('/:id/members', wrap(async (req, res) => {
    const { app, p } = await membership(req, req.params.id);
    if (!p.manage) throw new V2Error(403, 'forbidden', 'You need manage permission to add members.');
    const email = str(req.body?.email, 'email', { required: true, max: 320 })!.toLowerCase();
    const user = await User.findOne({ email });
    if (!user) throw new V2Error(404, 'not_found', 'No Kor Send account uses that email. Ask them to sign up first.');
    if (await AppMember.exists({ app_id: app._id, user_id: user._id })) throw new V2Error(409, 'conflict', 'That person is already a member.');
    const { role, p: flags } = parsePerms(req.body ?? {});
    const base = permissionsFromRole((role ?? 'viewer') as 'owner' | 'editor' | 'viewer');
    const m = await AppMember.create({
      app_id: app._id, user_id: user._id, role: role ?? 'viewer',
      can_read: (flags.read as boolean) ?? base.can_read, can_write: (flags.write as boolean) ?? base.can_write,
      can_delete: (flags.delete as boolean) ?? base.can_delete, can_manage: (flags.manage as boolean) ?? base.can_manage,
    });
    res.status(201).json({ object: 'app_member', user_id: user._id, name: user.name, email: user.email, role: m.role, permissions: perms(m) });
  }));

  r.patch('/:id/members/:userId', wrap(async (req, res) => {
    const { app, p } = await membership(req, req.params.id);
    if (!p.manage) throw new V2Error(403, 'forbidden', 'You need manage permission to change members.');
    const target = await AppMember.findOne({ app_id: app._id, user_id: req.params.userId });
    if (!target) throw notFound('Member');
    const { role, p: flags } = parsePerms(req.body ?? {});
    if (role) Object.assign(target, { role, ...permissionsFromRole(role as 'owner' | 'editor' | 'viewer') });
    if (flags.read !== undefined) target.can_read = flags.read as boolean;
    if (flags.write !== undefined) target.can_write = flags.write as boolean;
    if (flags.delete !== undefined) target.can_delete = flags.delete as boolean;
    if (flags.manage !== undefined) target.can_manage = flags.manage as boolean;
    if (!target.can_manage && await AppMember.countDocuments({ app_id: app._id, can_manage: true, user_id: { $ne: target.user_id } }) === 0) {
      throw new V2Error(409, 'conflict', 'An app needs at least one member who can manage it.');
    }
    await target.save();
    res.json({ object: 'app_member', user_id: target.user_id, role: target.role, permissions: perms(target) });
  }));

  r.delete('/:id/members/:userId', wrap(async (req, res) => {
    const { app, p } = await membership(req, req.params.id);
    if (!p.manage) throw new V2Error(403, 'forbidden', 'You need manage permission to remove members.');
    if (req.params.userId === req.v2User!._id) throw new V2Error(409, 'conflict', 'You cannot remove yourself from the app.');
    const t = await AppMember.findOneAndDelete({ app_id: app._id, user_id: req.params.userId });
    if (!t) throw notFound('Member');
    res.json({ object: 'app_member', user_id: t.user_id, deleted: true });
  }));

  return r;
}
