import { Request, Response, NextFunction } from 'express';
import { Organization } from '../models/Organization';
import { PlanEntitlement } from '../models/AccountSettings';
import { v2Error } from './errors';

export interface Entitlements { marketing: boolean; max_contacts: number; max_messages_per_month: number; plan_id: string | null }
const FREE: Entitlements = { marketing: false, max_contacts: -1, max_messages_per_month: -1, plan_id: null };

/** What the app owner's plan unlocks in v2 (no plan or no entitlement row = free). */
export async function entitlementsForOwner(ownerId: string): Promise<Entitlements> {
  const org = await Organization.findOne({ created_by: ownerId }).select('plan_id plan_expires_at').lean();
  if (!org?.plan_id) return FREE;
  if (org.plan_expires_at && new Date(org.plan_expires_at) < new Date()) return FREE;
  const e = await PlanEntitlement.findOne({ plan_id: org.plan_id }).lean();
  if (!e) return { ...FREE, plan_id: org.plan_id };
  return { marketing: e.marketing, max_contacts: e.max_contacts, max_messages_per_month: e.max_messages_per_month, plan_id: org.plan_id };
}

/** Route guard for paid features, e.g. requireEntitlement('marketing'). */
export function requireEntitlement(feature: 'marketing') {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const e = await entitlementsForOwner(req.emailApp!.owner_id);
      if (!e[feature]) {
        v2Error(res, 402, 'plan_upgrade_required', 'This feature is part of the Pro plan. Upgrade the plan of the account that owns this app to use it.');
        return;
      }
      next();
    } catch {
      v2Error(res, 500, 'internal_server_error', 'Could not check the plan.');
    }
  };
}
