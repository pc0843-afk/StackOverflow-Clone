import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, KeyRound, Laptop, AlertCircle } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';

const DEMO_ACCOUNTS = [
  { label: 'Alex (Admin · Gold · 1250 rep)', id: 'alex@devstack.io' },
  { label: 'Priya (Gold · 620 rep)', id: 'priya@devstack.io' },
  { label: 'Carlos (Silver · 290 rep)', id: 'carlos@devstack.io' },
  { label: 'Lin Wei (Bronze · 115 rep)', id: 'linwei@devstack.io' },
  { label: 'Sam (Free · 35 rep)', id: 'sam@devstack.io' },
];

export function LoginPage() {
  const { refreshUser } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberDevice, setRememberDevice] = useState(true);
  const [simulateNewDevice, setSimulateNewDevice] = useState(false);

  const [otpStep, setOtpStep] = useState<null | {
    challengeId: string;
    maskedTarget: string;
    demoOtp?: string;
    deviceInfo?: any;
  }>(null);
  const [otpCode, setOtpCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<any>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier,
          password,
          rememberDevice,
          simulateNewDevice,
        }),
      });
      if (res.requiresOtp) {
        setOtpStep({
          challengeId: res.challengeId,
          maskedTarget: res.maskedTarget,
          demoOtp: res.demoOtp,
          deviceInfo: res.deviceInfo,
        });
        notify('Unrecognized device detected! OTP verification required.', 'info');
      } else {
        await refreshUser();
        notify('Welcome back!', 'success');
        navigate('/feed');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpStep) return;
    setLoading(true);
    setError('');
    try {
      await apiFetch('/api/auth/verify-device-otp', {
        method: 'POST',
        body: JSON.stringify({
          challengeId: otpStep.challengeId,
          code: otpCode,
          rememberDevice,
        }),
      });
      await refreshUser();
      notify('New device verified & signed in!', 'success');
      navigate('/feed');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto space-y-5 py-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="text-center space-y-1">
          <div className="w-11 h-11 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">{t('login')}</h1>
          <p className="text-xs text-slate-500">
            Device-aware security with trusted device memory & OTP protection
          </p>
        </div>

        {!otpStep ? (
          <form onSubmit={handleLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email, Username, or Phone
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="priya@devstack.io"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">Password</label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-orange-600 hover:underline flex items-center gap-1"
                >
                  <KeyRound className="w-3 h-3" />
                  {t('forgotPassword')}?
                </Link>
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                  className="rounded accent-orange-600"
                />
                <span>Remember this trusted device for future logins</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulateNewDevice}
                  onChange={(e) => setSimulateNewDevice(e.target.checked)}
                  className="rounded accent-orange-600"
                />
                <span className="flex items-center gap-1">
                  <Laptop className="w-3.5 h-3.5 text-slate-400" />
                  Simulate unrecognized new device (triggers OTP + alert)
                </span>
              </label>
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              {loading ? 'Signing in...' : t('login')}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
              <div className="font-bold">Unrecognized Device Verification Required</div>
              <p>
                An OTP was sent to <strong>{otpStep.maskedTarget}</strong> for{' '}
                {otpStep.deviceInfo?.browser} on {otpStep.deviceInfo?.os} ({otpStep.deviceInfo?.ipAddress}).
              </p>
            </div>

            {otpStep.demoOtp && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
                <span>
                  Demo Email OTP: <strong className="font-mono text-sm">{otpStep.demoOtp}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setOtpCode(otpStep.demoOtp!)}
                  className="underline font-bold"
                >
                  Auto-fill
                </button>
              </div>
            )}

            <input
              type="text"
              maxLength={6}
              required
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              placeholder="Enter 6-digit OTP"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-center text-lg tracking-widest"
            />

            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOtpStep(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700"
              >
                {loading ? 'Verifying...' : 'Verify Device & Log In'}
              </button>
            </div>
          </form>
        )}

        <p className="text-center text-xs text-slate-500">
          Don’t have an account?{' '}
          <Link to="/register" className="font-semibold text-orange-600 hover:underline">
            {t('register')}
          </Link>
        </p>
      </div>

      {/* Quick Demo Accounts */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5">
        <div className="text-xs font-bold text-slate-700">
          Quick-Fill Demo Accounts (Password: <code className="font-mono bg-slate-100 px-1 rounded">DemoPass@2026</code>)
        </div>
        <div className="flex flex-wrap gap-1.5">
          {DEMO_ACCOUNTS.map((acc) => (
            <button
              key={acc.id}
              type="button"
              onClick={() => {
                setIdentifier(acc.id);
                setPassword('DemoPass@2026');
                setOtpStep(null);
                setError('');
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-orange-100 text-[11px] font-medium text-slate-700 transition"
            >
              {acc.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
