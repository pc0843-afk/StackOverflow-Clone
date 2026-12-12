import React, { useState, useEffect } from 'react';
import { X, Mail, Smartphone, ShieldCheck, Loader2 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { LANGUAGE_OPTIONS } from '../i18n/translations';
import { apiFetch } from '../api/client';

export function LanguageModal() {
  const { pendingTargetLanguage, closeLanguageModal, applyLanguageDirect, t } = useLanguage();
  const { setUserDirect } = useAuth();
  const { notify } = useToast();

  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [maskedTarget, setMaskedTarget] = useState('');
  const [demoOtp, setDemoOtp] = useState<string | undefined>(undefined);
  const [channel, setChannel] = useState<'email' | 'sms'>('sms');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!pendingTargetLanguage) {
      setChallengeId(null);
      setCode('');
      setError('');
      setDemoOtp(undefined);
      return;
    }

    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const res = await apiFetch<{
          challengeId: string;
          channel: 'email' | 'sms';
          maskedTarget: string;
          demoOtp?: string;
        }>('/api/language/request-switch', {
          method: 'POST',
          body: JSON.stringify({ targetLanguage: pendingTargetLanguage }),
        });
        if (cancelled) return;
        setChallengeId(res.challengeId);
        setChannel(res.channel);
        setMaskedTarget(res.maskedTarget);
        setDemoOtp(res.demoOtp);
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Failed to send verification OTP.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pendingTargetLanguage]);

  if (!pendingTargetLanguage) return null;

  const targetMeta = LANGUAGE_OPTIONS.find((l) => l.code === pendingTargetLanguage);
  const isFrench = pendingTargetLanguage === 'fr';

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challengeId || !code.trim()) return;
    setVerifying(true);
    setError('');
    try {
      const res = await apiFetch<{ preferredLanguage: any; user: any }>(
        '/api/language/verify-switch',
        {
          method: 'POST',
          body: JSON.stringify({ challengeId, code: code.trim() }),
        }
      );
      setUserDirect(res.user);
      applyLanguageDirect(res.preferredLanguage);
      notify(`Language switched to ${targetMeta?.name}!`, 'success');
    } catch (err: any) {
      setError(err.message || 'Invalid OTP code.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <ShieldCheck className="w-5 h-5 text-orange-500" />
            <span>{t('switchLanguageTitle')}</span>
          </div>
          <button onClick={closeLanguageModal} className="text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-orange-50 border border-orange-100">
            {isFrench ? (
              <Mail className="w-5 h-5 text-orange-600 shrink-0" />
            ) : (
              <Smartphone className="w-5 h-5 text-orange-600 shrink-0" />
            )}
            <div className="text-sm text-slate-700">
              <div className="font-semibold text-slate-900">
                {targetMeta?.name} ({targetMeta?.nativeName})
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                {isFrench ? t('emailOtpForFrench') : t('smsOtpForLanguage')}
              </p>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-6 text-slate-500 gap-2 text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Dispatching {isFrench ? 'Email' : 'Mobile SMS'} OTP...</span>
            </div>
          ) : (
            <form onSubmit={handleVerify} className="space-y-4">
              {maskedTarget && (
                <p className="text-xs text-slate-600">
                  OTP sent via <strong className="uppercase">{channel}</strong> to{' '}
                  <strong className="text-slate-900">{maskedTarget}</strong>
                </p>
              )}

              {demoOtp && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
                  <span>
                    Dev/Demo {isFrench ? 'Email' : 'SMS'} OTP: <strong className="font-mono text-sm">{demoOtp}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCode(demoOtp)}
                    className="underline font-semibold hover:text-emerald-950"
                  >
                    Auto-fill
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('enterOtp')}
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123456"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 font-mono text-center text-lg tracking-widest focus:outline-none focus:ring-2 focus:ring-orange-500"
                  required
                />
              </div>

              {error && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={closeLanguageModal}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={verifying || !challengeId}
                  className="px-4 py-2 rounded-lg text-sm font-semibold bg-orange-600 text-white hover:bg-orange-700 disabled:opacity-50"
                >
                  {verifying ? 'Verifying...' : t('verifyAndSwitch')}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
