import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Loader2, X } from 'lucide-react';
import type { AuthResult } from '../hooks/useTwoStrangers';
import { COUNTRIES, type PublicProfile } from '../shared/protocol';
import { supabase } from '../supabaseClient';

interface AuthModalProps {
  open: boolean;
  defaultProfile: PublicProfile;
  initialMode?: 'login' | 'register';
  onLogin?: (username: string, password: string) => Promise<AuthResult>;
  onRegister?: (username: string, password: string, profile: PublicProfile) => Promise<AuthResult>;
  onSuccess: () => void;
  onClose: () => void;
}

export function AuthModal({
  open,
  defaultProfile,
  initialMode = 'login',
  onSuccess,
  onClose,
}: AuthModalProps) {
  const [tab, setTab] = useState<'login' | 'register'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nickname, setNickname] = useState(defaultProfile.nickname);
  const [countryCode, setCountryCode] = useState(defaultProfile.countryCode);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialMode);
      setError(null);
      setNotice(null);
      setSubmitting(false);
      setPassword('');
      setNickname(defaultProfile.nickname);
      setCountryCode(defaultProfile.countryCode);
    }
  }, [open, initialMode, defaultProfile.nickname, defaultProfile.countryCode]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose, open, submitting]);

  if (!open) return null;

  const formatAuthError = (message: string): string => {
    const lower = message.toLowerCase();
    if (lower.includes('invalid login credentials')) {
      return 'Invalid email or password. If you have not created a Supabase account yet, switch to Sign Up first.';
    }
    if (lower.includes('email not confirmed')) {
      return 'Email not confirmed yet. Open the confirmation link in your inbox, then sign in.';
    }
    if (lower.includes('user already registered')) {
      return 'An account with this email already exists. Switch to Sign In instead.';
    }
    return message || 'Authentication failed.';
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const response =
        tab === 'login'
          ? await supabase.auth.signInWithPassword({
              email: cleanEmail,
              password,
            })
          : await supabase.auth.signUp({
              email: cleanEmail,
              password,
              options: {
                data: {
                  nickname: nickname.trim() || cleanEmail.split('@')[0],
                  countryCode,
                },
              },
            });

      if (response.error) {
        setError(formatAuthError(response.error.message));
        return;
      }

      // Supabase sends a confirmation email when mailer_autoconfirm is disabled.
      if (tab === 'register' && !response.data.session) {
        setNotice('Account created! Check your email inbox to confirm your account, then sign in.');
        return;
      }

      onSuccess();
      onClose();

      if (window.location.pathname !== '/') {
        window.location.assign('/');
      } else {
        window.history.replaceState({}, '', '/');
      }
    } catch {
      setError('Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="cyber-card animate-fade-up w-full max-w-md p-6 shadow-2xl sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#3A3A3A] pb-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#A5FF69]">
              Access × × ×
            </p>
            <h2 id="auth-modal-title" className="mt-1 font-display text-lg font-bold uppercase text-[#F2F2EE]">
              {tab === 'login' ? 'Sign In' : 'Create Profile'}
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#3A3A3A] bg-[#151515] text-[#F2F2EE] hover:border-[#A5FF69] hover:text-[#A5FF69] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Toggle */}
        <div className="mt-5 grid grid-cols-2 gap-1 border border-[#3A3A3A] bg-[#151515] p-1">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError(null);
              setNotice(null);
            }}
            className={`h-9 font-mono text-xs font-bold uppercase tracking-wider transition-colors ${
              tab === 'login' ? 'bg-[#A5FF69] text-[#151515]' : 'text-[#9E9E9E] hover:text-[#F2F2EE]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError(null);
              setNotice(null);
            }}
            className={`h-9 font-mono text-xs font-bold uppercase tracking-wider transition-colors ${
              tab === 'register' ? 'bg-[#A5FF69] text-[#151515]' : 'text-[#9E9E9E] hover:text-[#F2F2EE]'
            }`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="auth-email" className="block font-mono text-[11px] uppercase tracking-wider text-[#B5B5B5]">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 h-11 w-full border border-[#3A3A3A] bg-[#151515] px-3.5 font-mono text-sm text-[#F2F2EE] placeholder:text-[#666] focus:border-[#A5FF69] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block font-mono text-[11px] uppercase tracking-wider text-[#B5B5B5]">
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="h-11 w-full border border-[#3A3A3A] bg-[#151515] pl-3.5 pr-11 font-mono text-sm text-[#F2F2EE] placeholder:text-[#666] focus:border-[#A5FF69] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-[#9E9E9E] hover:text-[#A5FF69]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {tab === 'register' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="auth-nickname" className="block font-mono text-[11px] uppercase tracking-wider text-[#B5B5B5]">
                  Display Name
                </label>
                <input
                  id="auth-nickname"
                  type="text"
                  maxLength={24}
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Optional"
                  className="mt-1.5 h-11 w-full border border-[#3A3A3A] bg-[#151515] px-3.5 font-mono text-sm text-[#F2F2EE] placeholder:text-[#666] focus:border-[#A5FF69] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="auth-country" className="block font-mono text-[11px] uppercase tracking-wider text-[#B5B5B5]">
                  Country
                </label>
                <select
                  id="auth-country"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="mt-1.5 h-11 w-full border border-[#3A3A3A] bg-[#151515] px-3 font-mono text-sm text-[#F2F2EE] focus:border-[#A5FF69] focus:outline-none"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code || 'none'} value={c.code} className="bg-[#151515] text-[#F2F2EE]">
                      {c.flag ? `${c.flag} ${c.label}` : c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="cyber-btn-lime inline-flex h-12 w-full items-center justify-center gap-2 font-display text-xs font-bold uppercase tracking-wider disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{tab === 'login' ? '<Sign In>' : '<Create Account>'}</span>
          </button>

          {error && (
            <p role="alert" className="border border-[#FF6B6B]/70 bg-[#2A1919] px-3.5 py-2.5 font-mono text-xs text-[#FF9B9B]">
              {error}
            </p>
          )}

          {notice && (
            <p role="status" className="border border-[#A5FF69]/70 bg-[#1B2616] px-3.5 py-2.5 font-mono text-xs text-[#A5FF69]">
              {notice}
            </p>
          )}

          <p className="text-center font-mono text-[10px] uppercase tracking-wider text-[#8C8C8C]">
            Passwords are salted and hashed on the server.
          </p>
        </form>
      </div>
    </div>
  );
}
