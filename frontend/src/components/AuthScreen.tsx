import { useState, type FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import type { AuthResponse, LoginPayload, RegisterPayload } from '../types';

type AuthMode = 'login' | 'register' | 'bootstrap';

interface AuthScreenProps {
  hasAdmin: boolean;
  statusLoading: boolean;
  statusError: string | null;
  onRetryStatus: () => void;
  onLogin: (payload: LoginPayload) => Promise<AuthResponse>;
  onRegister: (payload: RegisterPayload) => Promise<AuthResponse>;
  onBootstrapAdmin: (payload: RegisterPayload) => Promise<AuthResponse>;
}

export function AuthScreen({
  hasAdmin,
  statusLoading,
  statusError,
  onRetryStatus,
  onLogin,
  onRegister,
  onBootstrapAdmin,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeMode: AuthMode = hasAdmin && mode === 'bootstrap' ? 'login' : mode;

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError(null);
    setPassword('');
    setConfirmPassword('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(trimmedEmail)) {
      setError('Enter a valid email address.');
      return;
    }

    if (activeMode === 'login') {
      if (!password) {
        setError('Enter your password.');
        return;
      }
      setSubmitting(true);
      try {
        await onLogin({ email: trimmedEmail, password });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to sign in.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Enter your full name.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      if (activeMode === 'bootstrap') {
        await onBootstrapAdmin({
          name: trimmedName,
          email: trimmedEmail,
          password,
        });
      } else {
        await onRegister({
          name: trimmedName,
          email: trimmedEmail,
          password,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Personal Expense Tracker
          </span>
          <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
            Secure Account Access
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-4">
          {!statusLoading && !hasAdmin && activeMode !== 'bootstrap' && !statusError && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    First-run administrator setup available
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    No admin account has been claimed yet. Create the initial admin account to manage users and categories.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => switchMode('bootstrap')}
                className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
              >
                Claim Admin
              </button>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <div className="flex items-center gap-2 mb-1">
              <Lock className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <h1 className="text-xl font-semibold tracking-tight text-slate-900">
                {activeMode === 'login'
                  ? 'Sign in to your ledger'
                  : activeMode === 'bootstrap'
                    ? 'Set up initial administrator'
                    : 'Create your account'}
              </h1>
            </div>
            <p className="text-xs text-slate-500">
              {activeMode === 'login'
                ? 'Access your personal expenses or administrator controls.'
                : activeMode === 'bootstrap'
                  ? 'Claims the single first-run admin role for this database.'
                  : 'New accounts are created with standard user permissions.'}
            </p>

            {/* Mode Switcher */}
            <div className="mt-5 grid grid-flow-col auto-cols-fr gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeMode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeMode === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Register
              </button>
              {!hasAdmin && !statusLoading && !statusError && (
                <button
                  type="button"
                  onClick={() => switchMode('bootstrap')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    activeMode === 'bootstrap'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Admin Setup
                </button>
              )}
            </div>

            {statusError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 space-y-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" aria-hidden="true" />
                  <span>{statusError}</span>
                </div>
                <button
                  type="button"
                  onClick={onRetryStatus}
                  className="rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-800 hover:bg-red-50 transition-colors"
                >
                  Retry Connection
                </button>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
              {activeMode !== 'login' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Alex Morgan"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  maxLength={255}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={activeMode === 'login' ? 'current-password' : 'new-password'}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={activeMode === 'login' ? 'Enter your password' : 'At least 8 characters'}
                    className="w-full rounded-lg border border-slate-300 bg-white pl-3 pr-10 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {activeMode !== 'login' && (
                <div>
                  <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Confirm Password
                  </label>
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 disabled:opacity-50 transition-colors"
              >
                {submitting
                  ? 'Please wait...'
                  : activeMode === 'login'
                    ? 'Sign In'
                    : activeMode === 'bootstrap'
                      ? 'Create Admin Account'
                      : 'Create Account'}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
