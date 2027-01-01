import { useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, CircleAlert, Eye, EyeOff } from 'lucide-react';
import { AuthHeading, AuthShell } from '../components/AuthShell';
import { useAuthStore } from '../store/authStore';
import { useAccountStore } from '../store/accountStore';
import { useAppStore } from '../store/appStore';
import client from '../api/client';
import type { User } from '../types';
import { Button } from '@/coss/components/button';
import { Input } from '@/coss/components/input';
import { Field, FieldLabel } from '@/coss/components/field';
import { Alert, AlertDescription } from '@/coss/components/alert';
import { Card, CardPanel } from '@/coss/components/card';

const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

export function LoginPage() {
  const [params] = useSearchParams();
  const adding = params.get('add') === '1';
  const others = useAccountStore((s) => s.accounts);
  // The seeded admin login is only filled in on a local copy.
  const [email, setEmail] = useState(params.get('email') ?? (isLocalhost && !adding ? 'admin@example.com' : ''));
  const [password, setPassword] = useState(isLocalhost && !adding && !params.get('email') ? 'changeme123' : '');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { setAuth } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await client.post<{ token: string; user: User }>('/auth/login', { email, password });
      // A new account starts with its own last-used app, picked by the app shell.
      useAppStore.setState({ apps: [], selectedApp: null });
      setAuth(res.data.token, res.data.user);
      navigate('/dashboard');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell>
      <AuthHeading
        title={adding ? 'Add another account' : params.get('email') ? 'Sign in again' : 'Welcome back'}
        lead={adding
          ? 'You stay signed in to your other accounts and can switch between them from the sidebar.'
          : params.get('email') ? 'This account was signed out. Sign in to switch to it.' : 'Sign in to your Kor Send account'}
      />

      <Card>
        <CardPanel className="p-6">
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {error && (
              <Alert variant="error">
                <CircleAlert />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <Field>
              <FieldLabel>Email address</FieldLabel>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus
                autoComplete="email" placeholder="you@company.com" size="lg" />
            </Field>

            <Field>
              <FieldLabel>Password</FieldLabel>
              <div className="relative w-full">
                <Input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)}
                  required autoComplete="current-password" placeholder="Your password" size="lg" className="pe-9" />
                <button type="button" onClick={() => setShow((v) => !v)} tabIndex={-1}
                  aria-label={show ? 'Hide password' : 'Show password'}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </Field>

            <Button type="submit" size="lg" loading={loading} className="w-full">
              {adding ? 'Add account' : 'Sign in'} <ArrowRight />
            </Button>
          </form>

          <p className="mt-5 text-center text-muted-foreground text-sm">
            {adding && others.length > 0 ? (
              <button type="button" onClick={() => navigate(-1)} className="font-medium text-foreground underline underline-offset-4">
                Back to {others[others.length - 1]?.email}
              </button>
            ) : (
              <>
                Don't have an account?{' '}
                <Link to="/register" className="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
                  Create an account
                </Link>
              </>
            )}
          </p>
        </CardPanel>
      </Card>
    </AuthShell>
  );
}
