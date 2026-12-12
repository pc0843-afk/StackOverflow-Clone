import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, Wand2, Copy, Check, AlertTriangle, Mail, Smartphone } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';

export function ForgotPasswordPage() {
  const { t } = useLanguage();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [channel, setChannel] = useState<'email' | 'phone'>('email');
  const [identifier, setIdentifier] = useState('');
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [maskedTarget, setMaskedTarget] = useState('');
  const [demoOtp, setDemoOtp] = useState<string | undefined>(undefined);

  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [generatedPassword, setGeneratedPassword] = useState('');
  const [copied, setCopied] = useState(false);

  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setWarning('');
    try {
      const res = await apiFetch<{
        challengeId: string;
        maskedTarget: string;
        demoOtp?: string;
        message: string;
      }>('/api/auth/forgot-password/request', {
        method: 'POST',
        body: JSON.stringify({ identifier, channel }),
      });
      setChallengeId(res.challengeId);
      setMaskedTarget(res.maskedTarget);
      setDemoOtp(res.demoOtp);
      notify(res.message, 'success');
    } catch (err: any) {
      if (err.status === 429 || err.code === 'FORGOT_PASSWORD_DAILY_LIMIT') {
        setWarning(err.message || 'You can use this option only one time per day.');
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGeneratePassword = async () => {
    try {
      const res = await apiFetch<{ password: string }>(
        '/api/auth/forgot-password/generate-password?length=14'
      );
      setGeneratedPassword(res.password);
      setNewPassword(res.password);
      setCopied(false);
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const copyGenerated = async () => {
    if (!generatedPassword) return;
    await navigator.clipboard?.writeText(generatedPassword);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeId) return;
    setLoading(true);
    setError('');
    try {
      await apiFetch('/api/auth/forgot-password/reset', {
        method: 'POST',
        body: JSON.stringify({
          challengeId,
          code: otpCode,
          newPassword,
        }),
      });
      notify('Password reset successfully! Please log in with your new password.', 'success');
      navigate('/login');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto py-4 space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="text-center space-y-1">
          <div className="w-11 h-11 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center mx-auto">
            <KeyRound className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">{t('forgotPasswordTitle')}</h1>
          <p className="text-xs text-slate-500">{t('forgotPasswordSubtitle')}</p>
        </div>

        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{t('oncePerDayNotice')}</span>
        </div>

        {warning && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-sm font-semibold text-rose-800 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            <span>{warning}</span>
          </div>
        )}

        {!challengeId ? (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setChannel('email')}
                className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold ${
                  channel === 'email'
                    ? 'border-orange-500 bg-orange-50 text-orange-800'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <Mail className="w-4 h-4" />
                Registered Email
              </button>
              <button
                type="button"
                onClick={() => setChannel('phone')}
                className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold ${
                  channel === 'phone'
                    ? 'border-orange-500 bg-orange-50 text-orange-800'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                Registered Phone
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {channel === 'email' ? 'Registered Email Address' : 'Registered Phone Number'}
              </label>
              <input
                type={channel === 'email' ? 'email' : 'text'}
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={channel === 'email' ? 'priya@devstack.io' : '+919876500002'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              {loading ? 'Sending Reset Code...' : 'Request Password Reset'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleReset} className="space-y-4">
            <div className="text-xs text-slate-600">
              Verification code sent to <strong>{maskedTarget}</strong>.
            </div>

            {demoOtp && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
                <span>
                  Demo Reset OTP: <strong className="font-mono text-sm">{demoOtp}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setOtpCode(demoOtp)}
                  className="underline font-bold"
                >
                  Auto-fill
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Verification OTP Code
              </label>
              <input
                type="text"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                placeholder="123456"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-mono text-center text-base tracking-widest"
              />
            </div>

            {/* Letters-only Password Generator */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">{t('generateLettersPassword')}</span>
                <button
                  type="button"
                  onClick={handleGeneratePassword}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Generate
                </button>
              </div>
              <p className="text-[11px] text-slate-500">{t('lettersOnlyHint')}</p>

              {generatedPassword && (
                <div className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200">
                  <code className="font-mono text-sm font-bold text-emerald-700">
                    {generatedPassword}
                  </code>
                  <button
                    type="button"
                    onClick={copyGenerated}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                New Password
              </label>
              <input
                type="text"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter or generate a password"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm"
              />
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
            >
              {loading ? 'Resetting Password...' : 'Reset Password'}
            </button>
          </form>
        )}

        <div className="text-center text-xs text-slate-500">
          Remembered your password?{' '}
          <Link to="/login" className="font-semibold text-orange-600 hover:underline">
            Back to {t('login')}
          </Link>
        </div>
      </div>
    </div>
  );
}
