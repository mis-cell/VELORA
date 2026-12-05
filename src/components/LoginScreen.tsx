import React, { useState } from 'react';
import { Eye, EyeOff, ArrowRight, KeyRound, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiPost } from '../lib/api';
import { VeloraLogo } from './VeloraLogo';

export function LoginScreen() {
  const { brandName, version, login } = useAuth();

  // Normal Login Form State
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  // Forgot password modal state
  const [showForgot, setShowForgot] = useState(false);
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);
  const [forgotBusy, setForgotBusy] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Please enter your username and password.');
      return;
    }
    setSubmitting(true);
    try {
      await login(identifier.trim(), password, rememberMe);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotBusy(true);
    setForgotMessage(null);
    try {
      const res = await apiPost<{ message: string }>('/auth/forgot-password', { identifier: forgotIdentifier.trim() });
      setForgotMessage(res.message);
    } catch (err) {
      setForgotMessage(err instanceof Error ? err.message : 'Unable to process reset request.');
    } finally {
      setForgotBusy(false);
    }
  };

  return (
    <div className="min-h-screen feather-canvas flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-4xl bg-white/92 dark:bg-[#1A1824]/95 backdrop-blur-md border border-[#EBDCE2] dark:border-[#2D293E] rounded-2xl shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left Visual Feather Showcase */}
        <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-[540px] bg-gradient-to-br from-[#FCD6CC] via-[#F2D5DF] to-[#90CDE0] overflow-hidden flex flex-col justify-between">
          {!imgError && (
            <img
              src={`${import.meta.env.BASE_URL}assets/aistudio/isolated-feather-studio_ed250dd0.jpg`}
              alt="Velora Iridescent Feather Studio Artwork"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#1F1926]/80 via-[#1F1926]/20 to-transparent" />

          <div className="relative z-10 p-6">
            <VeloraLogo size="md" surface="dark" showWordmark subtitle="Bally Jute Company Limited" />
          </div>

          <div className="relative z-10 p-6 text-white">
            <h1 className="text-xl font-bold tracking-tight leading-snug">
              Enterprise Sales &amp; Distribution ERP
            </h1>
            <p className="mt-1.5 text-xs text-white/85 leading-relaxed">
              Bally Jute Company Limited · Contracts, Bales, JUTE-SMART, Logistics, GST Billing &amp; Analytics.
            </p>
          </div>
        </div>

        {/* Right Clean Normal Login Form */}
        <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-center">
          <div>
            <div className="h-1 w-14 rounded-full feather-accent-bar mb-5" />
            <h2 className="text-2xl font-bold text-[#1F1926] dark:text-[#F6F3F8] tracking-tight">
              Sign in to {brandName}
            </h2>
            <p className="mt-1 text-sm text-[#6E5F73] dark:text-[#A99BB0]">
              Enter your username and password to access your workspace.
            </p>
          </div>

          {error && (
            <div className="mt-5 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#1F1926] dark:text-[#E7D7DF] mb-1.5">
                Username
              </label>
              <input
                type="text"
                autoComplete="username"
                required
                placeholder="Admin"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#E5D5DC] dark:border-[#352F47] bg-white dark:bg-[#13111B] text-sm text-[#1F1926] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#E6324B]/40 focus:border-[#E6324B]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-[#1F1926] dark:text-[#E7D7DF]">Password</label>
                <button
                  type="button"
                  onClick={() => {
                    setShowForgot(true);
                    setForgotMessage(null);
                  }}
                  className="text-xs font-medium text-[#189AB4] dark:text-[#38BDF8] hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  data-enter-submit-allowed="true"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 pr-10 rounded-lg border border-[#E5D5DC] dark:border-[#352F47] bg-white dark:bg-[#13111B] text-sm text-[#1F1926] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#E6324B]/40 focus:border-[#E6324B]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C7B92] hover:text-[#1F1926] dark:hover:text-white"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#6E5F73] dark:text-[#A99BB0] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-[#D8C7D0] accent-[#E6324B]"
              />
              <span>Remember me on this device</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-gradient-to-r from-[#E6324B] via-[#D6285A] to-[#189AB4] hover:opacity-95 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-opacity whitespace-nowrap shadow-sm"
            >
              <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-[#EFE2E7] dark:border-[#2D293E] flex flex-wrap items-center justify-between gap-2 text-xs text-[#7D6E82] dark:text-[#9A8CA3]">
            <span>Bally Jute Company Limited</span>
            <span className="font-mono">{brandName} v{version}</span>
          </div>
        </div>
      </div>

      {/* Forgot Password Dialog */}
      {showForgot && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#1A1824] border border-[#EBDCE2] dark:border-[#2D293E] rounded-xl p-6 shadow-xl">
            <div className="flex items-center gap-2 text-[#1F1926] dark:text-white font-semibold text-base">
              <KeyRound className="w-4 h-4 text-[#E6324B]" />
              <span>Password Recovery</span>
            </div>
            <p className="mt-1.5 text-xs text-[#6E5F73] dark:text-[#A99BB0]">
              Enter your registered username or email to initiate a password reset request.
            </p>
            <form onSubmit={handleForgotSubmit} data-enter-submit-allowed="true" className="mt-4 space-y-3">
              <input
                type="text"
                required
                placeholder="Username or email"
                value={forgotIdentifier}
                onChange={(e) => setForgotIdentifier(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#352F47] bg-white dark:bg-[#13111B] text-sm text-[#1F1926] dark:text-white"
              />
              {forgotMessage && (
                <div className="p-3 rounded-lg bg-cyan-50 dark:bg-cyan-950/40 border border-cyan-200 dark:border-cyan-900 text-xs text-cyan-900 dark:text-cyan-200">
                  {forgotMessage}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForgot(false)}
                  className="px-3.5 py-2 rounded-lg border border-[#E5D5DC] dark:border-[#352F47] text-xs font-medium text-[#5A4C60] dark:text-stone-300"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={forgotBusy}
                  className="px-4 py-2 rounded-lg bg-[#E6324B] hover:bg-[#C81E45] text-white text-xs font-semibold disabled:opacity-60"
                >
                  {forgotBusy ? 'Processing...' : 'Request Reset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
