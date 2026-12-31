import { Router } from 'express';
import { Email } from '../../models/Email';
import { wrap, str, addressList } from '../http';
import { notFound, validation } from '../errors';
import { recordEmailEvent } from '../emails/pipeline';

const TYPES = ['delivered', 'delivery_delayed', 'bounced', 'complained'] as const;

/**
 * POST /v2/feedback — delivery results from the app's own SMTP provider.
 * With bring-your-own SMTP, only the provider knows whether mail was delivered,
 * bounced or marked as spam. Point the provider's event webhook (through a small
 * relay, or your own code) here. Hard bounces and complaints suppress the address.
 *
 * { email_id | message_id, type: delivered | delivery_delayed | bounced | complained,
 *   bounce_type?: hard | soft, message?, recipients? }
 */
export function feedbackRouter(): Router {
  const r = Router();
  r.post('/', wrap(async (req, res) => {
    const b = req.body ?? {};
    const type = b.type;
    if (!TYPES.includes(type)) throw validation(`type must be one of ${TYPES.join(', ')}`);
    const emailId = str(b.email_id, 'email_id');
    let messageId = str(b.message_id, 'message_id');
    if (!emailId && !messageId) throw validation('Send email_id or message_id');
    if (messageId && !messageId.startsWith('<')) messageId = `<${messageId}>`;
    const email = await Email.findOne({ app_id: req.emailApp!._id, ...(emailId ? { _id: emailId } : { message_id: messageId }) });
    if (!email) throw notFound('Email');
    const bounceType = b.bounce_type ?? 'hard';
    if (type === 'bounced' && !['hard', 'soft'].includes(bounceType)) throw validation('bounce_type must be hard or soft');
    const recipients = addressList(b.recipients, 'recipients', { max: 150 });
    await recordEmailEvent(email, type, {
      ...(type === 'bounced' ? { type: bounceType } : {}),
      message: str(b.message, 'message', { max: 1000 }) ?? null,
      ...(recipients.length ? { recipients } : {}),
    });
    res.status(202).json({ object: 'email', id: email._id, last_event: email.last_event });
  }));
  return r;
}
