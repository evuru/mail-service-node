import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { AuthHeading, AuthShell } from '../components/AuthShell';
import { PasswordInput } from '../components/PasswordInput';

const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
import { useAuthStore } from '../store/authStore';
import { useAppStore } from '../store/appStore';
import client from '../api/client';
import type { User, EmailApp } from '../types';


export function LoginPage() {
  const [email, setEmail]       = useState('admin@example.com');
  const [password, setPassword] = useState('changeme123');
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);
  const { setAuth }             = useAuthStore();
  const { setApps, setSelectedApp } = useAppStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await client.post<{ token: string; user: User }>('/auth/login', { email, password });
      setAuth(res.data.token, res.data.user);
      try {
        const appsRes = await client.get<EmailApp[]>('/apps');
        setApps(appsRes.data);
        if (appsRes.data.length > 0) setSelectedApp(appsRes.data[0]);
      } catch { /* non-blocker */ }
      navigate('/templates');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
          <AuthHeading title="Welcome back" lead="Sign in to your Kor Send account" />

          <div className="card p-6">
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="px-3 py-2.5 rounded-lg bg-red-50 dark:bg-red-900/20
                                border border-red-200 dark:border-red-800
                                text-sm text-red-600 dark:text-red-400 animate-fade-in">
                  {error}
                </div>
              )}

              <div>
                <label className="input-label">Email address</label>
                <input
                  type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                  required autoFocus placeholder={isLocalhost ? 'you@example.com' : undefined} className="input"
                />
              </div>

              <div>
                <label className="input-label">Password</label>
                <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)}
                  required placeholder={isLocalhost ? '••••••••' : undefined} />
              </div>

              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading ? 'Signing in…' : (
                  <>Sign in <ArrowRight className="w-4 h-4" /></>
                )}
              </button>
            </form>

            <p className="text-center text-sm text-[var(--text-muted)] mt-5">
              Don't have an account?{' '}
              <Link to="/register" className="text-kor-fg underline underline-offset-4 decoration-kor-border hover:decoration-kor-fg font-medium">
                Create an account
              </Link>
            </p>
          </div>
    </AuthShell>
  );
}
