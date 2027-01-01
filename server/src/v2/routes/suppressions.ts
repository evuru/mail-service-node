import { Router } from 'express';
import { Suppression, ISuppression } from '../../models/Suppression';
import { wrap, str, iso, isEmail } from '../http';
import { listPage } from '../list';
import { notFound, validation } from '../errors';
import { isE164 } from '../../channels/types';

const CHANNELS = ['email', 'sms', 'whatsapp', 'telegram', 'kornekt'];
const serialize = (s: ISuppression) => ({
  object: 'suppression', id: s._id, channel: s.channel, address: s.address, reason: s.reason, source: s.source, created_at: iso(s.created_at),
});

/** Addresses v2 will not send to, per channel. Bounces, complaints and opt-outs land here on their own. */
export function suppressionsRouter(): Router {
  const r = Router();
  r.get('/', wrap(async (req, res) => {
    const filter: Record<string, unknown> = { app_id: req.emailApp!._id };
    if (typeof req.query.channel === 'string') filter.channel = req.query.channel;
    res.json(await listPage(Suppression, req, filter, serialize));
  }));
  r.post('/', wrap(async (req, res) => {
    const channel = str(req.body?.channel, 'channel') ?? 'email';
    if (!CHANNELS.includes(channel)) throw validation(`channel must be one of ${CHANNELS.join(', ')}`);
    const address = str(req.body?.address, 'address', { required: true, max: 320 })!.trim().toLowerCase();
    if (channel === 'email' && !isEmail(address)) throw validation('address must be an email address');
    if ((channel === 'sms' || channel === 'whatsapp') && !isE164(address)) throw validation('address must be a phone number in E.164 format');
    const s = await Suppression.findOneAndUpdate(
      { app_id: req.emailApp!._id, channel, address },
      { $setOnInsert: { reason: 'manual', source: null } },
      { upsert: true, new: true },
    );
    res.status(201).json(serialize(s!));
  }));
  r.delete('/:id', wrap(async (req, res) => {
    const s = await Suppression.findOneAndDelete({ _id: req.params.id, app_id: req.emailApp!._id });
    if (!s) throw notFound('Suppression');
    res.json({ object: 'suppression', id: s._id, deleted: true });
  }));
  return r;
}
