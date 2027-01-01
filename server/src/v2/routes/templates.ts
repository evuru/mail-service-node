import { Router, Request } from 'express';
import { Template, ITemplate } from '../../models/Template';
import { TemplateVersion } from '../../models/TemplateVersion';
import { getPlanLimitsForOwner } from '../../services/planLimits';
import { wrap, str, bool, obj, iso } from '../http';
import { listPage } from '../list';
import { notFound, validation, V2Error } from '../errors';
import { renderStoredTemplate } from '../emails/pipeline';

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,99}$/;

const serialize = (t: ITemplate, withBody = false) => ({
  object: 'template', id: t._id, slug: t.slug, name: t.name, subject: t.subject,
  ...(withBody ? { html: t.body_html } : {}),
  sender_name: t.sender_name, use_layout: t.use_layout, layout_slug: t.layout_slug ?? null, is_layout: t.is_layout,
  global: t.app_id === null, published_version: t.active_version || null,
  created_at: iso(t.created_at), updated_at: iso(t.updated_at),
});

/**
 * Templates under /v2: the same templates as v1 (shared storage, so v1 sends see
 * v2 edits), addressed by id or slug. PATCH edits the draft; publish saves the
 * draft as a new version and makes it the one sends use.
 */
export function templatesRouter(): Router {
  const r = Router();

  async function find(req: Request, editable: boolean): Promise<ITemplate> {
    const appId = req.emailApp!._id;
    const id = req.params.id;
    const scope = editable ? [{ app_id: appId }] : [{ app_id: appId }, { app_id: null }];
    const t = (await Template.findOne({ _id: id, $or: scope }))
      ?? (await Template.findOne({ slug: id.toLowerCase(), app_id: appId }))
      ?? (editable ? null : await Template.findOne({ slug: id.toLowerCase(), app_id: null }));
    if (!t) throw editable ? new V2Error(404, 'not_found', 'Template not found, or it is a global template that this app cannot edit.') : notFound('Template');
    return t;
  }

  r.get('/', wrap(async (req, res) => {
    res.json(await listPage(Template, req, { $or: [{ app_id: req.emailApp!._id }, { app_id: null }] }, (t) => serialize(t)));
  }));

  r.post('/', wrap(async (req, res) => {
    const b = req.body ?? {};
    const name = str(b.name, 'name', { required: true, max: 200 })!;
    const slug = (str(b.slug, 'slug', { max: 100 }) ?? name).toLowerCase().trim().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    if (!SLUG_RE.test(slug)) throw validation('slug may only use lower-case letters, numbers, _ and -');
    if (await Template.exists({ slug, app_id: req.emailApp!._id })) throw new V2Error(409, 'conflict', `A template with slug "${slug}" already exists.`);
    const t = await Template.create({
      app_id: req.emailApp!._id, name, slug,
      subject: str(b.subject, 'subject', { required: true, max: 998 }),
      body_html: str(b.html, 'html', { required: true }),
      sender_name: str(b.sender_name, 'sender_name', { max: 200 }),
      use_layout: bool(b.use_layout, 'use_layout') ?? false,
      layout_slug: str(b.layout_slug, 'layout_slug', { max: 100 }) ?? null,
      is_layout: bool(b.is_layout, 'is_layout') ?? false,
    });
    res.status(201).json(serialize(t, true));
  }));

  r.get('/:id', wrap(async (req, res) => {
    const t = await find(req, false);
    const live = t.active_version ? await TemplateVersion.findOne({ template_id: t._id, version: t.active_version }).lean() : null;
    // draft_changed: the draft has edits that sends do not use until you publish.
    res.json({ ...serialize(t, true), draft_changed: live ? live.html !== t.body_html || live.subject !== t.subject : true });
  }));

  r.patch('/:id', wrap(async (req, res) => {
    const t = await find(req, true);
    const b = req.body ?? {};
    if (b.name !== undefined) t.name = str(b.name, 'name', { required: true, max: 200 })!;
    if (b.subject !== undefined) t.subject = str(b.subject, 'subject', { required: true, max: 998 })!;
    if (b.html !== undefined) t.body_html = str(b.html, 'html', { required: true })!;
    if (b.sender_name !== undefined) t.sender_name = str(b.sender_name, 'sender_name', { max: 200 }) ?? '';
    if (b.use_layout !== undefined) t.use_layout = bool(b.use_layout, 'use_layout')!;
    if (b.layout_slug !== undefined) t.layout_slug = str(b.layout_slug, 'layout_slug', { max: 100 }) ?? null;
    await t.save();
    res.json(serialize(t, true));
  }));

  r.delete('/:id', wrap(async (req, res) => {
    const t = await find(req, true);
    if (t.is_system) throw new V2Error(409, 'conflict', 'System templates cannot be deleted.');
    await TemplateVersion.deleteMany({ template_id: t._id });
    await t.deleteOne();
    res.json({ object: 'template', id: t._id, deleted: true });
  }));

  r.post('/:id/publish', wrap(async (req, res) => {
    const t = await find(req, true);
    const limits = await getPlanLimitsForOwner(req.emailApp!.owner_id);
    if (limits.max_versions_per_template === 0) throw new V2Error(403, 'plan_limit', 'Versioning is not available on your current plan.');
    if (limits.max_versions_per_template !== -1) {
      const count = await TemplateVersion.countDocuments({ template_id: t._id });
      if (count >= limits.max_versions_per_template) throw new V2Error(403, 'plan_limit', `Version limit reached (${limits.max_versions_per_template} per template).`);
    }
    const last = await TemplateVersion.findOne({ template_id: t._id }).sort({ version: -1 }).lean();
    const version = (last?.version ?? 0) + 1;
    await TemplateVersion.create({ template_id: t._id, version, html: t.body_html, subject: t.subject, note: str(req.body?.note, 'note', { max: 500 }) ?? '' });
    t.active_version = version;
    await t.save();
    res.json(serialize(t, true));
  }));

  r.post('/:id/duplicate', wrap(async (req, res) => {
    const src = await find(req, false);
    let slug = `${src.slug}-copy`;
    for (let n = 2; await Template.exists({ slug, app_id: req.emailApp!._id }); n++) slug = `${src.slug}-copy-${n}`;
    const t = await Template.create({
      app_id: req.emailApp!._id, slug, name: `${src.name} (copy)`, subject: src.subject, body_html: src.body_html,
      sender_name: src.sender_name, use_layout: src.use_layout, layout_slug: src.layout_slug, is_layout: src.is_layout,
    });
    res.status(201).json(serialize(t, true));
  }));

  r.get('/:id/versions', wrap(async (req, res) => {
    const t = await find(req, false);
    const versions = await TemplateVersion.find({ template_id: t._id }).sort({ version: -1 }).lean();
    res.json({
      object: 'list', has_more: false,
      data: versions.map((v) => ({ object: 'template_version', version: v.version, subject: v.subject, note: v.note, published: v.version === t.active_version, created_at: iso(v.created_at) })),
    });
  }));

  const versionOf = async (req: Request, t: ITemplate) => {
    const v = Number(req.params.v);
    if (!Number.isInteger(v) || v < 1) throw validation('version must be a positive integer');
    const tv = await TemplateVersion.findOne({ template_id: t._id, version: v });
    if (!tv) throw notFound('Version');
    return tv;
  };

  r.get('/:id/versions/:v', wrap(async (req, res) => {
    const t = await find(req, false);
    const tv = await versionOf(req, t);
    res.json({ object: 'template_version', template_id: t._id, version: tv.version, subject: tv.subject, html: tv.html, note: tv.note, published: tv.version === t.active_version, created_at: iso(tv.created_at) });
  }));

  // Roll back or forward: sends use this version from now on. The draft is not touched.
  r.post('/:id/versions/:v/publish', wrap(async (req, res) => {
    const t = await find(req, true);
    const tv = await versionOf(req, t);
    t.active_version = tv.version;
    await t.save();
    res.json(serialize(t, true));
  }));

  // Copy a version into the draft, to edit from there. Sends keep using the published version.
  r.post('/:id/versions/:v/restore', wrap(async (req, res) => {
    const t = await find(req, true);
    const tv = await versionOf(req, t);
    t.body_html = tv.html;
    t.subject = tv.subject;
    await t.save();
    res.json(serialize(t, true));
  }));

  r.delete('/:id/versions/:v', wrap(async (req, res) => {
    const t = await find(req, true);
    const tv = await versionOf(req, t);
    if (tv.version === t.active_version) throw new V2Error(409, 'conflict', 'This version is published. Publish another version before deleting it.');
    await tv.deleteOne();
    res.json({ object: 'template_version', version: tv.version, deleted: true });
  }));

  r.post('/:id/render', wrap(async (req, res) => {
    const t = await find(req, false);
    const variables = obj(req.body?.variables, 'variables') ?? {};
    const version = req.body?.version;
    if (version !== undefined && (typeof version !== 'number' || !Number.isInteger(version) || version < 1)) throw validation('version must be a positive integer');
    const out = await renderStoredTemplate(req.emailApp!, t._id, variables, version);
    res.json({ object: 'rendered_template', id: t._id, version: out.version, subject: out.subject, html: out.html, text: out.text });
  }));

  return r;
}
