import { FormEvent, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { ArrowRight, CheckCircle2, Lock, Mail } from 'lucide-react';
import { supabase } from '../supabaseClient.js';
import { sanitizePlainText, validateSignupPassword } from '../utils/sanitize';
import { BreakLoopWordmark } from './BreakLoopLogo';

interface AuthPageProps {
  onSwitchMode: () => void;
  onAuthenticated: (session: Session) => void;
}

export function SignInPage({ onSwitchMode, onAuthenticated }: AuthPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const cleanEmail = sanitizePlainText(email, 254).toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    submittingRef.current = true;
    setLoading(true);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (error) {
        setErrorMsg(error.message || 'Invalid email or password.');
        return;
      }

      if (!data.session) {
        setErrorMsg('Authentication succeeded without an active session. Please verify your email or check Supabase Auth settings.');
        return;
      }

      setPassword('');
      onAuthenticated(data.session);
    } catch {
      setErrorMsg('Unable to reach authentication service. Please try again.');
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F8FAFC] dark:bg-[#0B0F1A] text-slate-900 dark:text-slate-100 flex flex-col justify-center px-4 py-8">
      <div className="w-full max-w-md mx-auto">
        <div className="flex justify-center mb-6">
          <BreakLoopWordmark size="lg" animatedBreak />
        </div>

        <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-slate-950 dark:text-white">
              Sign in to BreakLoop
            </h1>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              Continue your NEET study plan, flashcards, and progress sync.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="signin-email"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="signin-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@example.com"
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="signin-password"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="signin-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] px-5 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
            >
              <span>{loading ? 'Signing in...' : 'Sign In'}</span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>

            {errorMsg && (
              <p
                role="alert"
                className="text-xs font-medium text-rose-600 dark:text-rose-400 pt-0.5"
              >
                {errorMsg}
              </p>
            )}
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3 text-xs">
            <span className="text-slate-500 dark:text-slate-400">New to BreakLoop?</span>
            <button
              type="button"
              onClick={onSwitchMode}
              className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Create an account
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SignUpPage({ onSwitchMode, onAuthenticated }: AuthPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const cleanEmail = sanitizePlainText(email, 254).toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    const passwordIssue = validateSignupPassword(password);
    if (passwordIssue) {
      setErrorMsg(passwordIssue);
      return;
    }

    submittingRef.current = true;
    setLoading(true);
    setErrorMsg(null);
    setVerifyMessage(null);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
      });

      if (error) {
        const msg = (error.message ?? '').toLowerCase();
        if (msg.includes('rate limit')) {
          setErrorMsg(
            'Signup paused by Supabase email rate limit. Turn OFF "Confirm email" in Supabase Authentication → Providers → Email, or wait a few minutes.'
          );
        } else if (msg.includes('already registered')) {
          setErrorMsg('An account with this email already exists. Please sign in instead.');
        } else {
          setErrorMsg(error.message || 'Unable to create account.');
        }
        return;
      }

      // Immediate access when Supabase returns an active session on signup
      if (data.session) {
        setPassword('');
        onAuthenticated(data.session);
        return;
      }

      // Fallback: if Supabase created the account without returning a session,
      // attempt immediate sign-in before deciding whether email confirmation is blocking login.
      const { data: loginData, error: loginError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      setPassword('');

      if (loginData.session) {
        onAuthenticated(loginData.session);
        return;
      }

      const lowerMsg = (loginError?.message ?? '').toLowerCase();
      if (lowerMsg.includes('confirm')) {
        setVerifyMessage(
          `Account created for ${cleanEmail}, but Supabase "Confirm email" is still ON so no session was issued yet. Turn OFF "Confirm email" in Supabase Dashboard → Authentication → Providers → Email.`
        );
        return;
      }

      setErrorMsg(
        loginError?.message ||
          'Account created, but no active session was returned. Please sign in after confirming your email.'
      );
    } catch {
      setErrorMsg('Unable to reach authentication service. Please try again.');
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F8FAFC] dark:bg-[#0B0F1A] text-slate-900 dark:text-slate-100 flex flex-col justify-center px-4 py-8">
      <div className="w-full max-w-md mx-auto">
        <div className="flex justify-center mb-6">
          <BreakLoopWordmark size="lg" animatedBreak />
        </div>

        <div className="rounded-3xl bg-white dark:bg-[#111726] border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-[-0.02em] text-slate-950 dark:text-white">
              Create your account
            </h1>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
              Save your NEET preparation progress, study schedule, and goals securely.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="signup-email"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="signup-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@example.com"
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="signup-password"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="signup-password"
                  type="password"
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars (letters + numbers)"
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#0B0F1A] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/70"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] px-5 py-2.5 rounded-2xl breakloop-gradient-bg text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
            >
              <span>{loading ? 'Creating account...' : 'Sign Up'}</span>
              {!loading && <ArrowRight className="w-4 h-4" />}
            </button>

            {errorMsg && (
              <p
                role="alert"
                className="text-xs font-medium text-rose-600 dark:text-rose-400 pt-0.5"
              >
                {errorMsg}
              </p>
            )}

            {verifyMessage && (
              <div
                role="status"
                className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 px-3.5 py-2.5 text-xs text-indigo-800 dark:text-indigo-200 flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
                <span>{verifyMessage}</span>
              </div>
            )}
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Already have an account?</span>
            <button
              type="button"
              onClick={onSwitchMode}
              className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Sign in instead
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
