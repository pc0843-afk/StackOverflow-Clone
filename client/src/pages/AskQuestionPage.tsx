import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { HelpCircle, AlertTriangle, Crown } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';

export function AskQuestionPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tags, setTags] = useState('');
  const [quota, setQuota] = useState<{
    planName: string;
    dailyLimit: number | null;
    usedToday: number;
    remainingToday: number | null;
  } | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      apiFetch('/api/questions/quota').then(setQuota).catch(() => {});
    }
  }, [user]);

  if (!user) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
        <HelpCircle className="w-10 h-10 text-orange-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Sign in to ask a question</h2>
        <Link
          to="/login"
          className="inline-block px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold"
        >
          Log In
        </Link>
      </div>
    );
  }

  const limitReached =
    quota && quota.dailyLimit !== null && quota.usedToday >= quota.dailyLimit;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch<{ question: { id: number } }>('/api/questions', {
        method: 'POST',
        body: JSON.stringify({ title, body, tags }),
      });
      notify('Question published!', 'success');
      navigate(`/questions/${res.question.id}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">{t('askPublicQuestion')}</h1>
        <p className="text-sm text-slate-500 mt-1">
          {t('askQuestionSub')}
        </p>
      </div>

      {quota && (
        <div
          className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
            limitReached
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          <div className="flex items-center gap-2.5 text-sm">
            {limitReached ? (
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
            ) : (
              <Crown className="w-5 h-5 text-sky-600 shrink-0" />
            )}
            <span>
              <strong>{quota.planName} Plan</strong>: Used{' '}
              <strong>{quota.usedToday}</strong> of{' '}
              <strong>{quota.dailyLimit ?? 'Unlimited'}</strong> questions today.
            </span>
          </div>
          <Link
            to="/subscriptions"
            className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
          >
            Upgrade Quota
          </Link>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-xs"
      >
        <div>
          <label className="block text-sm font-semibold text-slate-800 mb-1">{t('questionTitleLabel')}</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. How to revoke active sessions immediately in Express + SQLite?"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-800 mb-1">
            {t('questionBodyLabel')}
          </label>
          <textarea
            rows={7}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Describe what you tried, expected behavior, and minimal reproduction..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </div>

        <div>
          <label className="block text-sm font-semibold text-slate-800 mb-1">
            {t('questionTagsLabel')}
          </label>
          <input
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="react, typescript, security, sqlite"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
            {error}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || Boolean(limitReached)}
            className="px-6 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : t('postQuestionBtn')}
          </button>
        </div>
      </form>
    </div>
  );
}
