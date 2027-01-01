import { useEffect, useState } from 'react';
import client from '../api/client';
import { useAuthStore } from '../store/authStore';
import type { Plan } from '../types';

let cache: { userId: string; plan: Plan | null } | null = null;

/**
 * The organisation's plan. Bulk messaging and email marketing are for paid plans
 * (Pro and up); superadmins always see them so they can support customers.
 */
export function usePlan(): { plan: Plan | null; isPro: boolean; loaded: boolean } {
  const user = useAuthStore((s) => s.user);
  const [state, setState] = useState(() => (cache && user && cache.userId === user._id ? { plan: cache.plan, loaded: true } : { plan: null as Plan | null, loaded: false }));
  useEffect(() => {
    if (!user || (cache && cache.userId === user._id)) return;
    if (!user.org_id) { cache = { userId: user._id, plan: null }; setState({ plan: null, loaded: true }); return; }
    client.get<{ plan: Plan | null }>('/orgs/me/plan')
      .then(({ data }) => { cache = { userId: user._id, plan: data.plan }; setState({ plan: data.plan, loaded: true }); })
      .catch(() => setState({ plan: null, loaded: true }));
  }, [user?._id, user?.org_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const paid = !!state.plan && (state.plan.price_monthly > 0 || state.plan.features?.some((f) => /bulk|marketing|broadcast/i.test(f)));
  return { ...state, isPro: user?.role === 'superadmin' || paid };
}
