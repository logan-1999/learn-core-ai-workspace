import { useEffect, useState } from 'react';
import { GraduationCap, AlertCircle } from 'lucide-react';
import { authConfig, login, signup, type AuthUser } from '../api';
import './auth.css';

interface LoginPageProps {
  onAuthenticated: (user: AuthUser) => void;
}

export function LoginPage({ onAuthenticated }: LoginPageProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [allowSignup, setAllowSignup] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    authConfig().then((cfg) => {
      if (!active) return;
      setAllowSignup(cfg.allowSignup);
      if (!cfg.allowSignup) setMode('login');
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = mode === 'login' ? await login(email, password) : await signup(email, password);
      setPassword('');
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card" aria-labelledby="auth-brand">
        <h1 className="auth-card__brand" id="auth-brand">
          <span className="auth-card__brand-icon"><GraduationCap size={20} aria-hidden="true" /></span>
          <span className="auth-card__brand-word">learn-core-ai</span>
        </h1>

        {allowSignup && (
          <div className="auth-tabs" role="group" aria-label="Account access">
            <button
              type="button"
              className={`auth-tab${mode === 'login' ? ' auth-tab--active' : ''}`}
              aria-pressed={mode === 'login'}
              disabled={submitting}
              onClick={() => {
                setMode('login');
                setError(null);
              }}
            >
              Log in
            </button>
            <button
              type="button"
              className={`auth-tab${mode === 'signup' ? ' auth-tab--active' : ''}`}
              aria-pressed={mode === 'signup'}
              disabled={submitting}
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
            >
              Sign up
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form">
          <label className="auth-field">
            Email or username
            <input
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={mode === 'login' ? 'admin' : 'you@example.com'}
              autoComplete="username"
              required
            />
          </label>
          <label className="auth-field">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={mode === 'signup' ? 6 : undefined}
              required
            />
          </label>

          <p className="auth-hint">
            {mode === 'login'
              ? 'Local playground login. Default admin account: admin / admin.'
              : 'Create a local account to isolate your stored chunks, cache, and knowledge graph.'}
          </p>

          {error && (
            <div className="auth-error" role="alert">
              <AlertCircle size={13} />
              {error}
            </div>
          )}

          <button type="submit" className="auth-submit" disabled={submitting}>
            {submitting ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create account'}
          </button>
        </form>
      </div>
    </div>
  );
}
