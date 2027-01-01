import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2 } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { ConfirmModal } from '../components/ConfirmModal';
import { AuthShell } from '../components/AuthShell';
import client from '../api/client';
import type { User, Organization } from '../types';

export function OrgSetupPage() {
  const [orgName, setOrgName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const { setAuth, token, clearAuth } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await client.post<Organization>('/orgs', { name: orgName });
      const meRes = await client.get<User>('/auth/me');
      setAuth(token!, meRes.data);
      navigate('/apps');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    clearAuth();
    navigate('/login');
  };

  return (
    <AuthShell>
        <div className="mb-6">
          <span className="inline-flex size-10 items-center justify-center rounded-xl border border-kor-border bg-kor-card">
            <Building2 className="size-5 text-kor-primary-text" />
          </span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">Create your organisation</h1>
          <p className="text-sm text-kor-muted-fg mt-1">
            Your apps, templates and team live in an organisation.
          </p>
        </div>

        <div className="card p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2 text-sm text-red-600 dark:text-red-400">
                {error}
              </div>
            )}

            <div>
              <label className="input-label">Organisation name</label>
              <input
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                autoFocus
                required
                className="input"
                placeholder="Acme Inc."
              />
            </div>

            <button type="submit" disabled={loading || !orgName.trim()} className="btn-primary w-full">
              {loading ? 'Creating...' : 'Create organisation'}
            </button>
          </form>

          <p className="text-center text-sm text-kor-muted-fg mt-4">
            Wrong account?{' '}
            <button onClick={() => setShowLogoutConfirm(true)} className="text-kor-fg underline underline-offset-4 decoration-kor-border hover:decoration-kor-fg font-medium">
              Sign out
            </button>
          </p>
        </div>
      {showLogoutConfirm && (
        <ConfirmModal
          title="Sign out"
          message="Are you sure you want to sign out?"
          confirmLabel="Sign out"
          danger
          onConfirm={handleLogout}
          onCancel={() => setShowLogoutConfirm(false)}
        />
      )}
    </AuthShell>
  );
}
