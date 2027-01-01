import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Copy, Boxes, CircleAlert } from 'lucide-react';
import { formatDistanceToNowStrict, format } from 'date-fns';
import type { LucideIcon } from 'lucide-react';
import { Badge } from '@/coss/components/badge';
import { Button } from '@/coss/components/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/coss/components/empty';
import { Skeleton } from '@/coss/components/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/coss/components/alert';
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from '@/coss/components/select';
import { cn } from '@/coss/lib/utils';
import { useAppStore } from '../store/appStore';
import { v2List, type V2List } from '../api/v2';

/** Page body with the same width and padding everywhere. */
export function Page({ children, className, wide }: { children: React.ReactNode; className?: string; wide?: boolean }) {
  return <main className={cn('mx-auto flex w-full flex-col gap-6 px-4 py-6 sm:px-6 lg:py-8', wide ? 'max-w-7xl' : 'max-w-6xl', className)}>{children}</main>;
}

export function PageTitle({ title, description, actions, badge }: {
  title: string; description?: React.ReactNode; actions?: React.ReactNode; badge?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="flex items-center gap-2 font-semibold text-2xl tracking-tight">{title}{badge}</h1>
        {description && <p className="mt-1 max-w-2xl text-muted-foreground text-sm">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Shown when a page needs an app and none is selected yet. */
export function NeedsApp({ children }: { children: React.ReactNode }) {
  const app = useAppStore((s) => s.selectedApp);
  if (app) return <>{children}</>;
  return (
    <Empty className="rounded-2xl border border-dashed py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Boxes /></EmptyMedia>
        <EmptyTitle>Pick or create an app</EmptyTitle>
        <EmptyDescription>Everything here belongs to an app. Choose one in the sidebar, or create your first one.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent><Button render={<Link to="/apps?new=1" />}>Create an app</Button></EmptyContent>
    </Empty>
  );
}

export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Empty className="py-14">
      <EmptyHeader>
        <EmptyMedia variant="icon"><Icon /></EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

export function ErrorNote({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <Alert variant="error">
      <CircleAlert />
      <AlertTitle>Couldn't load this</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-2">
        {error}
        {onRetry && <Button size="xs" variant="outline" onClick={onRetry}>Try again</Button>}
      </AlertDescription>
    </Alert>
  );
}

export function RowsSkeleton({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="flex flex-col gap-3 p-4">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex gap-4">{Array.from({ length: cols }).map((_, c) => <Skeleton key={c} className={cn('h-4', c === 0 ? 'w-1/3' : 'flex-1')} />)}</div>
      ))}
    </div>
  );
}

const STATUS: Record<string, 'success' | 'warning' | 'error' | 'info' | 'secondary'> = {
  delivered: 'success', sent: 'info', read: 'success', opened: 'success', clicked: 'success', verified: 'success', active: 'success', enabled: 'success',
  queued: 'secondary', scheduled: 'secondary', pending: 'warning', not_started: 'secondary', sending: 'info', draft: 'secondary',
  delivery_delayed: 'warning', temporary_failure: 'warning', partially_verified: 'warning', canceled: 'secondary', cancelled: 'secondary', disabled: 'secondary',
  failed: 'error', bounced: 'error', complained: 'error', suppressed: 'error', failure: 'error', opted_out: 'error', unsubscribed: 'secondary',
};

export function StatusBadge({ status }: { status: string | null | undefined }) {
  const s = status ?? 'unknown';
  return <Badge variant={STATUS[s] ?? 'outline'} className="capitalize">{s.replace(/_/g, ' ')}</Badge>;
}

export function When({ at }: { at: string | null | undefined }) {
  if (!at) return <span className="text-muted-foreground">—</span>;
  const d = new Date(at);
  return <time dateTime={at} title={format(d, 'PPpp')} className="whitespace-nowrap text-muted-foreground">{formatDistanceToNowStrict(d, { addSuffix: true })}</time>;
}

export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button size="icon-xs" variant="ghost" aria-label={label} onClick={async () => {
      await navigator.clipboard?.writeText(value).catch(() => undefined);
      setDone(true); setTimeout(() => setDone(false), 1200);
    }}>{done ? <Check /> : <Copy />}</Button>
  );
}

export function Mono({ children, className }: { children: React.ReactNode; className?: string }) {
  return <code className={cn('rounded-md bg-muted px-1.5 py-0.5 font-mono text-[12px]', className)}>{children}</code>;
}

/** A small select built on coss ui's Select, for filters. */
export function FilterSelect({ value, onChange, options, className, label }: {
  value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; className?: string; label: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(String(v))} items={options}>
      <SelectTrigger size="sm" className={cn('w-40', className)} aria-label={label}><SelectValue /></SelectTrigger>
      <SelectPopup>{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectPopup>
    </Select>
  );
}

/**
 * Loads a /v2 list for the selected app, with "load more" paging. Reloads when the
 * app changes, so switching apps never shows the last app's rows.
 */
export function useV2List<T extends { id: string }>(path: string, params: Record<string, string | undefined> = {}) {
  const appId = useAppStore((s) => s.selectedApp?._id);
  const [rows, setRows] = useState<T[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const key = JSON.stringify(params);

  const load = useCallback(async (after?: string) => {
    if (!appId) { setLoading(false); return; }
    setLoading(true); setError('');
    try {
      const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v));
      const page: V2List<T> = await v2List<T>(path, { limit: 25, ...clean, ...(after ? { after } : {}) });
      setRows((r) => (after ? [...r, ...page.data] : page.data));
      setHasMore(page.has_more);
    } catch (e) {
      setError((e as Error).message);
      if (!after) setRows([]);
    } finally { setLoading(false); }
  }, [appId, path, key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { void load(); }, [load]);

  return {
    rows, setRows, hasMore, loading, error,
    reload: () => load(),
    more: () => load(rows[rows.length - 1]?.id),
  };
}

export function LoadMore({ hasMore, loading, onClick }: { hasMore: boolean; loading: boolean; onClick: () => void }) {
  if (!hasMore) return null;
  return <div className="flex justify-center border-t p-3"><Button variant="ghost" size="sm" loading={loading} onClick={onClick}>Load more</Button></div>;
}

/** Keeps a tab or filter in the address bar, so links and the back button keep it. */
export function useQueryState(name: string, fallback: string): [string, (v: string) => void] {
  const [params, setParams] = useSearchParams();
  const value = params.get(name) ?? fallback;
  const set = (v: string) => setParams((p) => {
    const n = new URLSearchParams(p);
    if (v === fallback) n.delete(name); else n.set(name, v);
    return n;
  }, { replace: true });
  return [value, set];
}

/** "Are you sure?" built on coss ui's AlertDialog. Resolves true when confirmed. */
import { create as createStore } from 'zustand';
import {
  AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogPopup, AlertDialogTitle,
} from '@/coss/components/alert-dialog';

interface ConfirmReq { title: string; description?: string; action: string; danger?: boolean; resolve: (ok: boolean) => void }
const useConfirmStore = createStore<{ req: ConfirmReq | null }>(() => ({ req: null }));

export function confirmAction(opts: Omit<ConfirmReq, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => useConfirmStore.setState({ req: { ...opts, resolve } }));
}

export function ConfirmHost() {
  const req = useConfirmStore((s) => s.req);
  const close = (ok: boolean) => { req?.resolve(ok); useConfirmStore.setState({ req: null }); };
  return (
    <AlertDialog open={!!req} onOpenChange={(o) => { if (!o) close(false); }}>
      {req && (
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{req.title}</AlertDialogTitle>
            {req.description && <AlertDialogDescription>{req.description}</AlertDialogDescription>}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
            <Button variant={req.danger ? 'destructive' : 'default'} onClick={() => close(true)}>{req.action}</Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      )}
    </AlertDialog>
  );
}
