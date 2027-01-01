import type { IUser } from '../models/User';
import type { IEmailApp } from '../models/EmailApp';

declare global {
  namespace Express {
    interface Request {
      user?: IUser;
      emailApp?: IEmailApp;
      /** Set by v2 auth: which key called and what it may do. */
      v2Key?: { id: string | null; permission: 'full_access' | 'sending_access'; domain_id: string | null };
    }
  }
}
