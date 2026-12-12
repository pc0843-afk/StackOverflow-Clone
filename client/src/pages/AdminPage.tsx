import React, { useState, useEffect } from 'react';
import { ShieldAlert, Ban, CheckCircle, Trash2, Activity, Settings } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';

export function AdminPage() {
  const { user, refreshUser } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();

  const [tab, setTab] = useState<'reports' | 'users' | 'security' | 'settings'>('reports');
  const [overview, setOverview] = useState<any>(null);
  const [reports, setReports] = useState<any[]>([]);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [loginLogs, setLoginLogs] = useState<any[]>([]);
  const [activeSessions, setActiveSessions] = useState<any[]>([]);
  const [timeoutInput, setTimeoutInput] = useState('30');

  const loadAll = async () => {
    if (!user || user.role !== 'admin') return;
    try {
      const [ov, rep, us, sec] = await Promise.all([
        apiFetch('/api/admin/overview'),
        apiFetch('/api/admin/reports'),
        apiFetch('/api/admin/users'),
        apiFetch('/api/admin/login-logs'),
      ]);
      setOverview(ov);
      setTimeoutInput(String(ov.sessionTimeoutMinutes));
      setReports(rep.reports);
      setUsersList(us.users);
      setLoginLogs(sec.logs);
      setActiveSessions(sec.activeSessions);
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  useEffect(() => {
    loadAll();
  }, [user]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
        <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Administrator Access Required</h2>
        <p className="text-xs text-slate-500">
          Log in with an administrator account (e.g. <code className="font-mono">alex@devstack.io</code>) to review reports and security logs.
        </p>
      </div>
    );
  }

  const resolveReport = async (
    reportId: number,
    action: 'remove_content' | 'dismiss',
    suspendUser = false
  ) => {
    try {
      await apiFetch(`/api/admin/reports/${reportId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          suspendUser,
          resolutionNote:
            action === 'remove_content'
              ? 'Removed for community guideline violation'
              : 'Reviewed and dismissed',
        }),
      });
      notify(
        action === 'remove_content'
          ? 'Content removed and -10 reputation deducted from author.'
          : 'Report dismissed.',
        'info'
      );
      loadAll();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const toggleSuspend = async (u: any) => {
    try {
      if (u.isSuspended) {
        await apiFetch(`/api/admin/users/${u.id}/unsuspend`, { method: 'POST' });
        notify(`Unsuspended @${u.username}`, 'success');
      } else {
        await apiFetch(`/api/admin/users/${u.id}/suspend`, {
          method: 'POST',
          body: JSON.stringify({ reason: 'Suspended for repeated guideline violations', days: 7 }),
        });
        notify(`Suspended @${u.username} for 7 days`, 'info');
      }
      loadAll();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const revokeAnySession = async (sessionId: string) => {
    try {
      await apiFetch(`/api/admin/sessions/${sessionId}`, { method: 'DELETE' });
      notify('Session revoked by administrator.', 'info');
      loadAll();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ sessionTimeoutMinutes: number }>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ sessionTimeoutMinutes: Number(timeoutInput) }),
      });
      await refreshUser();
      notify(`Session inactivity timeout updated to ${res.sessionTimeoutMinutes} minutes.`, 'success');
      loadAll();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">{t('adminConsole')}</h1>
        <p className="text-xs text-slate-500 mt-1">
          Moderate reported content (-10 rep on violation), suspend repeat offenders, and monitor security logs.
        </p>
      </div>

      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Total Users</div>
            <div className="text-xl font-extrabold text-slate-900">{overview.totalUsers}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Pending Reports</div>
            <div className="text-xl font-extrabold text-orange-600">{overview.pendingReports}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Suspended Users</div>
            <div className="text-xl font-extrabold text-rose-600">{overview.suspendedUsers}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Active Sessions</div>
            <div className="text-xl font-extrabold text-emerald-600">{overview.activeSessions}</div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">Membership Revenue</div>
            <div className="text-xl font-extrabold text-slate-900">₹{overview.revenueInr}</div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5 bg-white p-2 rounded-2xl border border-slate-200">
        {[
          { id: 'reports', label: t('moderationReports') },
          { id: 'users', label: t('usersSuspensionsTab') },
          { id: 'security', label: t('securityLogs') },
          { id: 'settings', label: t('timeoutSettingsTab') },
        ].map((tb) => (
          <button
            key={tb.id}
            onClick={() => setTab(tb.id as any)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold ${
              tab === tb.id ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'reports' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
          <h2 className="font-bold text-slate-900">{t('moderationReports')}</h2>
          {reports.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No content reports submitted yet.</p>
          ) : (
            <div className="space-y-3">
              {reports.map((r) => (
                <div key={r.id} className="p-4 rounded-xl border border-slate-200 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-slate-100 font-bold uppercase">
                        {r.target_type} #{r.target_id}
                      </span>
                      <span className="font-semibold text-slate-900">
                        Author: @{r.owner_username} (Warnings: {r.owner_warnings})
                      </span>
                      <span className="text-slate-500">Reported by @{r.reporter_username}</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                        r.status === 'pending'
                          ? 'bg-amber-100 text-amber-800'
                          : r.status === 'removed'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {r.status}
                    </span>
                  </div>
                  <div className="text-slate-700 font-medium">Reason: {r.reason}</div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-600">
                    {r.targetPreview}
                  </div>
                  {r.status === 'pending' && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        onClick={() => resolveReport(r.id, 'remove_content', false)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {t('removeContent')}
                      </button>
                      <button
                        onClick={() => resolveReport(r.id, 'remove_content', true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Remove & {t('suspendUser')}
                      </button>
                      <button
                        onClick={() => resolveReport(r.id, 'dismiss')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-semibold"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        {t('dismissReport')}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'users' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 pr-4">User</th>
                <th className="py-2 pr-4">Plan</th>
                <th className="py-2 pr-4">Rep</th>
                <th className="py-2 pr-4">Warnings</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {usersList.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pr-4 font-semibold text-slate-900">
                    @{u.username} <span className="text-slate-400 font-normal">({u.email})</span>
                  </td>
                  <td className="py-2.5 pr-4 uppercase">{u.subscriptionPlan}</td>
                  <td className="py-2.5 pr-4 font-bold">{u.reputation}</td>
                  <td className="py-2.5 pr-4">{u.warningCount}</td>
                  <td className="py-2.5 pr-4">
                    {u.isSuspended ? (
                      <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold">
                        Suspended
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                        Active
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 text-right">
                    {u.role !== 'admin' && (
                      <button
                        onClick={() => toggleSuspend(u)}
                        className={`px-3 py-1 rounded-lg font-semibold ${
                          u.isSuspended
                            ? 'bg-emerald-600 text-white'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {u.isSuspended ? 'Unsuspend' : 'Suspend (7d)'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'security' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-600" />
              System-Wide Login Activity Logs
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Account</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Browser / OS</th>
                    <th className="py-2 pr-3">Device</th>
                    <th className="py-2 pr-3">IP & Location</th>
                    <th className="py-2 pr-3">Details</th>
                    <th className="py-2">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loginLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 pr-3 font-semibold text-slate-900">{log.identifier}</td>
                      <td className="py-2 pr-3">
                        <span
                          className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                            log.status === 'success'
                              ? 'bg-emerald-100 text-emerald-800'
                              : log.status === 'otp_required'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td className="py-2 pr-3">
                        {log.browser} · {log.os}
                      </td>
                      <td className="py-2 pr-3">{log.device_type}</td>
                      <td className="py-2 pr-3">
                        {log.ip_address} ({log.location})
                      </td>
                      <td className="py-2 pr-3 text-slate-500">{log.details}</td>
                      <td className="py-2 text-slate-400">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2">
            <h3 className="font-bold text-sm text-slate-900">Active Sessions ({activeSessions.length})</h3>
            <div className="divide-y divide-slate-100 text-xs">
              {activeSessions.map((s) => (
                <div key={s.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>@{s.username}</strong> — {s.browser} on {s.os} ({s.device_type}) ·{' '}
                    {s.ip_address}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-400">
                      Last active: {new Date(s.last_active_at).toLocaleString()}
                    </span>
                    <button
                      onClick={() => revokeAnySession(s.id)}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold hover:bg-rose-100"
                    >
                      Revoke
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <form
          onSubmit={saveSettings}
          className="bg-white rounded-2xl border border-slate-200 p-5 max-w-md space-y-4 shadow-xs"
        >
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <Settings className="w-4 h-4 text-slate-600" />
            Configurable Session Inactivity Expiration
          </h2>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Inactivity Timeout (minutes)
            </label>
            <input
              type="number"
              min={1}
              max={1440}
              value={timeoutInput}
              onChange={(e) => setTimeoutInput(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
          >
            Save Security Setting
          </button>
        </form>
      )}
    </div>
  );
}
