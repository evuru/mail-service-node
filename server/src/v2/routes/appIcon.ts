import { Router, Request, Response } from 'express';
import { AppIcon } from '../../models/AppIcon';
import { EmailApp } from '../../models/EmailApp';
import { wrap, iso, publicBase } from '../http';
import { validation } from '../errors';
import { checkUpload, defaultPreset, etagOf, GLYPHS, MAX_ICON_BYTES, PALETTE, parsePreset, renderPreset, SHAPES } from '../icons/icons';

export const iconUrl = (base: string, appId: string, etag?: string) => `${base}/icons/${appId}${etag ? `?v=${etag}` : ''}`;

async function view(req: Request, appId: string, appName: string) {
  const icon = await AppIcon.findOne({ app_id: appId }).select('-data').lean();
  const base = publicBase(req);
  if (!icon) return { object: 'app_icon', app_id: appId, kind: 'default', preset: defaultPreset(appId, appName), url: iconUrl(base, appId), bytes: null, updated_at: null };
  return {
    object: 'app_icon', app_id: appId, kind: icon.kind, preset: icon.preset ?? null, content_type: icon.content_type ?? 'image/svg+xml',
    url: iconUrl(base, appId, icon.etag), bytes: icon.bytes, updated_at: iso(icon.updated_at),
  };
}

/**
 * The app's icon (app-scoped, needs write to change):
 *   GET    /v2/app-icon           the icon: default, preset or upload, with its URL
 *   GET    /v2/app-icon/options   shapes, glyphs and colours a picker can offer
 *   PUT    /v2/app-icon           { preset: { shape, glyph, text?, background, background_to?, foreground } }
 *                                 or { upload: { content_type, data: base64 } } (50 KB at most)
 *   DELETE /v2/app-icon           back to the default initials icon
 */
export function appIconRouter(): Router {
  const r = Router();

  r.get('/', wrap(async (req, res) => res.json(await view(req, req.emailApp!._id, req.emailApp!.app_name))));

  r.get('/options', (req, res) => {
    res.json({
      object: 'app_icon_options', shapes: SHAPES, glyphs: ['initials', ...Object.keys(GLYPHS)], palette: PALETTE,
      upload: { max_bytes: MAX_ICON_BYTES, content_types: ['image/svg+xml', 'image/png', 'image/webp', 'image/jpeg'], max_pixels: 1024 },
      default: defaultPreset(req.emailApp!._id, req.emailApp!.app_name),
    });
  });

  r.put('/', wrap(async (req, res) => {
    const app = req.emailApp!;
    const b = req.body ?? {};
    if (!!b.preset === !!b.upload) throw validation('Send either preset or upload');
    if (b.preset) {
      const preset = parsePreset(b.preset, app.app_name);
      const svg = renderPreset(preset);
      await AppIcon.findOneAndUpdate(
        { app_id: app._id },
        { $set: { kind: 'preset', preset, content_type: 'image/svg+xml', data: null, bytes: Buffer.byteLength(svg), etag: etagOf(JSON.stringify(preset)) } },
        { upsert: true, new: true },
      );
    } else {
      const u = b.upload;
      if (typeof u !== 'object' || typeof u.data !== 'string' || typeof u.content_type !== 'string') throw validation('upload needs content_type and data (base64)');
      if (u.data.length > MAX_ICON_BYTES * 1.4 + 100 || !/^[A-Za-z0-9+/=\s]+$/.test(u.data)) throw validation('upload.data must be base64 of a file up to 50 KB');
      const data = Buffer.from(u.data, 'base64');
      const contentType = checkUpload(u.content_type.toLowerCase(), data);
      await AppIcon.findOneAndUpdate(
        { app_id: app._id },
        { $set: { kind: 'upload', preset: null, content_type: contentType, data, bytes: data.length, etag: etagOf(data) } },
        { upsert: true, new: true },
      );
    }
    res.json(await view(req, app._id, app.app_name));
  }));

  r.delete('/', wrap(async (req, res) => {
    await AppIcon.deleteOne({ app_id: req.emailApp!._id });
    res.json(await view(req, req.emailApp!._id, req.emailApp!.app_name));
  }));

  return r;
}

/** Public: GET /icons/:appId — the icon image, for the dashboard, emails and the SDK. */
export function publicIconRouter(): Router {
  const r = Router();
  r.get('/:id', async (req: Request, res: Response) => {
    if (!/^[0-9a-f-]{36}$/.test(req.params.id)) { res.status(404).end(); return; }
    const app = await EmailApp.findById(req.params.id).select('app_name').lean();
    if (!app) { res.status(404).end(); return; }
    const icon = await AppIcon.findOne({ app_id: req.params.id }).lean();
    let body: Buffer | string; let type: string; let etag: string;
    if (icon?.kind === 'upload' && icon.data) {
      body = Buffer.from(icon.data as unknown as Buffer); type = icon.content_type!; etag = icon.etag;
    } else {
      const preset = icon?.preset ?? defaultPreset(req.params.id, app.app_name);
      body = renderPreset(preset); type = 'image/svg+xml'; etag = icon?.etag ?? etagOf(body);
    }
    if (req.headers['if-none-match'] === `"${etag}"`) { res.status(304).end(); return; }
    res.set({
      'Content-Type': type, ETag: `"${etag}"`, 'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'Cross-Origin-Resource-Policy': 'cross-origin',
    }).send(body);
  });
  return r;
}
