import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Trophy,
  Send,
  CheckCircle2,
  Lock,
  ArrowUpRight,
  ArrowDownLeft,
  Info,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';

export function ReputationPage() {
  const { user, refreshUser } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();

  const [data, setData] = useState<any>(null);
  const [receiverUsername, setReceiverUsername] = useState('');
  const [amount, setAmount] = useState('10');
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);

  const load = async () => {
    if (!user) return;
    try {
      const res = await apiFetch('/api/reputation/me');
      setData(res);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    load();
  }, [user]);

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const res = await apiFetch<{ remainingToday: number }>('/api/reputation/transfer', {
        method: 'POST',
        body: JSON.stringify({
          receiverUsername,
          amount: Number(amount),
          reason,
        }),
      });
      notify(
        `Transferred ${amount} reputation points to @${receiverUsername}! (${res.remainingToday} pts remaining today)`,
        'success'
      );
      setReceiverUsername('');
      setReason('');
      await refreshUser();
      await load();
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  if (!user) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
        <Trophy className="w-10 h-10 text-amber-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Sign in to view your Reputation & Rewards</h2>
        <Link to="/login" className="inline-block px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">
          Log In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-amber-500 to-orange-600 rounded-2xl p-6 text-white flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="text-xs uppercase tracking-wider font-semibold text-amber-100">
            {t('reputationCenter')}
          </div>
          <div className="text-3xl font-extrabold mt-1">{user.reputation} Points</div>
          <p className="text-xs text-amber-50 mt-1">
            Earned through answers (+5), accepted answers (+10), upvotes, and profile completion (+10).
          </p>
        </div>
        <Link
          to={`/profile/${user.id}`}
          className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold backdrop-blur-xs"
        >
          View Public Profile Ledger
        </Link>
      </div>

      {/* Rules + Privileges */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500" />
            {t('privileges')}
          </h2>
          <div className="space-y-2.5">
            {(data?.privileges || user.privileges).map((p: any) => (
              <div
                key={p.key}
                className={`p-3 rounded-xl border flex items-start justify-between gap-3 ${
                  p.unlocked
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-slate-50 border-slate-200 opacity-80'
                }`}
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    {p.unlocked ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-400" />
                    )}
                    {p.label}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{p.description}</p>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-xs font-bold text-slate-800 shrink-0">
                  {p.threshold} pts
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Reputation Rules + Transfer Form */}
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Info className="w-4 h-4 text-sky-600" />
              Reputation Scoring Rules
            </h2>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-900">+5 Post an answer</div>
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-900">+10 Accepted answer</div>
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-900">+5 Answer gets 5 upvotes</div>
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-900">+2 Question gets 10 upvotes</div>
              <div className="p-2 rounded-lg bg-emerald-50 text-emerald-900">+10 Complete profile bonus</div>
              <div className="p-2 rounded-lg bg-rose-50 text-rose-900">-2 Downvote received</div>
              <div className="p-2 rounded-lg bg-rose-50 text-rose-900">-5 Delete own answer</div>
              <div className="p-2 rounded-lg bg-rose-50 text-rose-900">-10 Admin content removal</div>
            </div>
          </div>

          <form
            onSubmit={handleTransfer}
            className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <Send className="w-4 h-4 text-orange-600" />
                {t('transferReputation')}
              </h2>
              {data?.transferLimits && (
                <span className="text-xs text-slate-500">
                  Remaining today: <strong>{data.transferLimits.remainingToday}/100</strong>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Requires &gt;50 reputation. Max 50 pts/transaction and 100 pts/day.
            </p>

            {user.reputation <= 50 && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                You need strictly more than 50 reputation points to transfer points (current: {user.reputation}).
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={receiverUsername}
                onChange={(e) => setReceiverUsername(e.target.value)}
                placeholder="Recipient username (e.g. lin_wei)"
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <input
                type="number"
                required
                min={1}
                max={50}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Amount (1-50)"
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <input
              type="text"
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason (e.g. Great help debugging WebSocket auth!)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <button
              type="submit"
              disabled={sending || user.reputation <= 50}
              className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700 disabled:opacity-50"
            >
              {sending ? 'Transferring...' : 'Send Reputation Points'}
            </button>
          </form>
        </div>
      </div>

      {/* History Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h3 className="font-bold text-slate-900">{t('activityHistory')}</h3>
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {(data?.history || []).map((item: any) => (
              <div key={item.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                <div>
                  <div className="font-medium text-slate-800">{item.description}</div>
                  <div className="text-slate-400 mt-0.5">
                    {new Date(item.created_at).toLocaleString()} · Balance: {item.balance_after}
                  </div>
                </div>
                <span
                  className={`font-bold px-2 py-0.5 rounded-md shrink-0 ${
                    item.delta >= 0
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {item.delta > 0 ? `+${item.delta}` : item.delta}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h3 className="font-bold text-slate-900">{t('transferHistory')}</h3>
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {(data?.transfers || []).length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No transfers yet.</p>
            ) : (
              (data?.transfers || []).map((tr: any) => {
                const isSent = tr.sender_id === user.id;
                return (
                  <div key={tr.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                    <div className="flex items-start gap-2">
                      {isSent ? (
                        <ArrowUpRight className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      ) : (
                        <ArrowDownLeft className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-semibold text-slate-900">
                          {isSent ? `To @${tr.receiver_username}` : `From @${tr.sender_username}`}
                        </div>
                        <div className="text-slate-600">{tr.reason}</div>
                        <div className="text-slate-400">{new Date(tr.created_at).toLocaleString()}</div>
                      </div>
                    </div>
                    <span
                      className={`font-bold px-2 py-0.5 rounded-md shrink-0 ${
                        isSent ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {isSent ? `-${tr.amount}` : `+${tr.amount}`}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
