import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import express from 'express';
import { Contact } from '../../models/Contact';
import { Topic } from '../../models/Contact';
import { emitEvent } from '../webhooks/events';
import { serializeContact } from './serialize';

/**
 * Unsubscribe links in broadcasts: /u/<token>. GET shows a confirm button (mail
 * scanners open links, so GET changes nothing); POST unsubscribes, which is also
 * what one-click List-Unsubscribe-Post does. With a topic, only that topic is left.
 */
const secret = () => `unsub:${process.env.KORSEND_SECRET_KEY || process.env.JWT_SECRET}`;

export function unsubscribeToken(contactId: string, topicId: string | null): string {
  const body = Buffer.from(`${contactId}.${topicId ?? ''}`).toString('base64url');
  const mac = crypto.createHmac('sha256', secret()).update(body).digest('base64url').slice(0, 32);
  return `${body}.${mac}`;
}

function readToken(token: string): { contactId: string; topicId: string | null } | null {
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const want = crypto.createHmac('sha256', secret()).update(body).digest('base64url').slice(0, 32);
  if (want.length !== mac.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(mac))) return null;
  const [contactId, topicId] = Buffer.from(body, 'base64url').toString('utf8').split('.');
  return { contactId, topicId: topicId || null };
}

const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;background:#fafafa;color:#111;display:grid;place-items:center;min-height:100vh;margin:0}main{background:#fff;border:1px solid #e5e5e5;border-radius:8px;padding:32px;max-width:420px}button{background:#5f7aed;color:#fff;border:0;border-radius:8px;padding:10px 18px;font-size:15px;cursor:pointer}</style></head><body><main>${body}</main></body></html>`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function createUnsubscribeRouter(): Router {
  const r = Router();
  r.use(express.urlencoded({ extended: false }));

  r.get('/:token', async (req: Request, res: Response) => {
    const t = readToken(req.params.token);
    const topic = t?.topicId ? await Topic.findById(t.topicId).lean() : null;
    if (!t) { res.status(404).send(page('Link not valid', '<p>This unsubscribe link is not valid.</p>')); return; }
    const what = topic ? `emails about <strong>${esc(topic.name)}</strong>` : 'these emails';
    res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'")
      .send(page('Unsubscribe', `<p>Stop getting ${what}?</p><form method="post"><button type="submit">Unsubscribe</button></form>`));
  });

  r.post('/:token', async (req: Request, res: Response) => {
    const t = readToken(req.params.token);
    if (!t) { res.status(404).send(page('Link not valid', '<p>This unsubscribe link is not valid.</p>')); return; }
    const contact = await Contact.findById(t.contactId);
    if (contact) {
      if (t.topicId) {
        contact.topics = contact.topics.filter((x) => x.topic_id !== t.topicId);
        contact.topics.push({ topic_id: t.topicId, subscription: 'opt_out' });
      } else {
        contact.unsubscribed = true;
      }
      await contact.save();
      await emitEvent(contact.app_id, 'contact.updated', serializeContact(contact));
    }
    res.send(page('Unsubscribed', '<p>You are unsubscribed.</p>'));
  });
  return r;
}
