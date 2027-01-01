import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { Email } from '../models/Email';
import { recordEmailEvent } from './emails/pipeline';

/**
 * Open and click tracking, turned on per domain. Links are rewritten to
 * /t/c/<token>?u=<url>&s=<signature> so the redirect only goes to URLs that were
 * in the email (no open redirect), and a 1x1 pixel /t/o/<token>.gif records opens.
 */
function secret(): string {
  return `track:${process.env.KORSEND_SECRET_KEY || process.env.JWT_SECRET}`;
}

const sign = (emailId: string, url: string) =>
  crypto.createHmac('sha256', secret()).update(`${emailId}|${url}`).digest('base64url').slice(0, 22);

export function addTracking(html: string, emailId: string, base: string, opts: { open: boolean; click: boolean }): string {
  let out = html;
  if (opts.click) {
    out = out.replace(/(<a\b[^>]*?\bhref\s*=\s*)(["'])(https?:\/\/[^"']+)\2/gi, (_m, pre: string, q: string, url: string) => {
      const real = url.replace(/&amp;/g, '&');
      const tracked = `${base}/t/c/${emailId}?u=${encodeURIComponent(real)}&s=${sign(emailId, real)}`;
      return `${pre}${q}${tracked.replace(/&/g, '&amp;')}${q}`;
    });
  }
  if (opts.open) {
    const pixel = `<img src="${base}/t/o/${emailId}.gif" width="1" height="1" alt="" style="display:none;border:0" />`;
    out = /<\/body>/i.test(out) ? out.replace(/<\/body>/i, `${pixel}</body>`) : out + pixel;
  }
  return out;
}

const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const ID = /^[0-9a-f-]{36}$/;

export function createTrackingRouter(): Router {
  const r = Router();

  r.get('/o/:id.gif', (req: Request, res: Response) => {
    res.set({ 'Content-Type': 'image/gif', 'Cache-Control': 'no-store, max-age=0' }).send(GIF);
    if (!ID.test(req.params.id)) return;
    Email.findById(req.params.id).then((email) => {
      if (email?.open_tracking) return recordEmailEvent(email, 'opened', { user_agent: req.get('user-agent') ?? null, ip: req.ip ?? null });
    }).catch(() => undefined);
  });

  r.get('/c/:id', async (req: Request, res: Response) => {
    const url = typeof req.query.u === 'string' ? req.query.u : '';
    const sig = typeof req.query.s === 'string' ? req.query.s : '';
    if (!ID.test(req.params.id) || !/^https?:\/\//i.test(url) || sig.length !== 22) { res.status(404).send('Link not found'); return; }
    const want = Buffer.from(sign(req.params.id, url));
    if (!crypto.timingSafeEqual(want, Buffer.from(sig.padEnd(22).slice(0, 22)))) { res.status(404).send('Link not found'); return; }
    res.redirect(302, url);
    Email.findById(req.params.id).then((email) => {
      if (email?.click_tracking) return recordEmailEvent(email, 'clicked', { link: url, user_agent: req.get('user-agent') ?? null, ip: req.ip ?? null });
    }).catch(() => undefined);
  });

  return r;
}
