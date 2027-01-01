import crypto from 'crypto';
import { Router, Request } from 'express';
import { wrap, str, isEmail, iso } from '../http';
import { notFound, validation, V2Error } from '../errors';

const TTL_MS = 24 * 3600_000;

async function sendVerification(req: Request, alias: { name: string; from_email: string }, token: string) {
  const base = (process.env.SERVER_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  const url = `${base}/v1/verify-alias?token=${token}`;
  try {
    const { sendSystemEmail } = await import('../../services/platformMailerService');
    await sendSystemEmail({
      to: alias.from_email,
      subject: `Verify your sender alias: ${alias.name}`,
      html: `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:32px 24px"><h2 style="margin:0 0 8px;font-size:20px">Verify your sender alias</h2><p style="color:#555">Confirm that you control <strong>${alias.from_email}</strong> to send as <strong>${alias.name}</strong>. The link expires in 24 hours.</p><p><a href="${url}" style="display:inline-block;background:#5f7aed;color:#fff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600">Verify alias</a></p><p style="color:#999;font-size:12px">If you did not ask for this, ignore this email.</p></div>`,
      text: `Verify your sender alias "${alias.name}" (${alias.from_email}): ${url}`,
    });
    return true;
  } catch (err) {
    console.warn('[v2 aliases] verification email failed:', (err as Error).message);
    return false;
  }
}

/** Sender aliases with an API key (v1 only had them behind dashboard sign-in). Verification uses the same link as v1. */
export function aliasesRouter(): Router {
  const r = Router();
  const view = (a: { name: string; from_email: string; from_name: string; verified: boolean; token_expires_at?: Date }) => ({
    object: 'alias', name: a.name, from_email: a.from_email, from_name: a.from_name, verified: a.verified,
    verification_expires_at: a.verified ? null : iso(a.token_expires_at),
  });

  r.get('/', wrap(async (req, res) => {
    res.json({ object: 'list', has_more: false, data: req.emailApp!.aliases.map(view) });
  }));

  r.post('/', wrap(async (req, res) => {
    const app = req.emailApp!;
    const name = str(req.body?.name, 'name', { required: true, max: 64 })!.toLowerCase().trim().replace(/[^a-z0-9_-]/g, '-');
    const fromEmail = str(req.body?.from_email, 'from_email', { required: true, max: 320 })!.toLowerCase().trim();
    if (!isEmail(fromEmail)) throw validation('from_email must be an email address');
    if (app.aliases.some((a) => a.name === name)) throw new V2Error(409, 'conflict', `Alias "${name}" already exists.`);
    const token = crypto.randomBytes(32).toString('hex');
    app.aliases.push({ name, from_email: fromEmail, from_name: str(req.body?.from_name, 'from_name', { max: 200 }) ?? '', verified: false, token, token_expires_at: new Date(Date.now() + TTL_MS) });
    await app.save();
    const alias = app.aliases.find((a) => a.name === name)!;
    const sent = await sendVerification(req, alias, token);
    res.status(201).json({ ...view(alias), verification_email_sent: sent });
  }));

  r.delete('/:name', wrap(async (req, res) => {
    const app = req.emailApp!;
    const before = app.aliases.length;
    app.aliases = app.aliases.filter((a) => a.name !== req.params.name);
    if (app.aliases.length === before) throw notFound('Alias');
    await app.save();
    res.json({ object: 'alias', name: req.params.name, deleted: true });
  }));

  // Sends a fresh verification link.
  r.post('/:name/verify', wrap(async (req, res) => {
    const app = req.emailApp!;
    const alias = app.aliases.find((a) => a.name === req.params.name);
    if (!alias) throw notFound('Alias');
    if (alias.verified) throw new V2Error(409, 'conflict', 'This alias is already verified.');
    alias.token = crypto.randomBytes(32).toString('hex');
    alias.token_expires_at = new Date(Date.now() + TTL_MS);
    await app.save();
    const sent = await sendVerification(req, alias, alias.token);
    res.json({ ...view(alias), verification_email_sent: sent });
  }));

  return r;
}
