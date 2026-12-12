import React, { useState, useEffect } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import {
  ShieldCheck,
  Monitor,
  Smartphone,
  Tablet,
  Trash2,
  Bookmark,
  Trophy,
  UserCheck,
  Download,
  Clock,
  Globe,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { PlanBadge, ReputationPill, RoleBadge } from '../components/BadgePill';

export function ProfilePage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const { user, refreshUser, logout } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();

  const targetId = id || (user ? String(user.id) : '');
  const isOwnProfile = Boolean(user && (!id || Number(id) === user.id || id === user.username));

  const [tab, setTab] = useState(searchParams.get('tab') || 'overview');
  const [profileData, setProfileData] = useState<any>(null);
  const [securityData, setSecurityData] = useState<any>(null);
  const [bookmarks, setBookmarks] = useState<any>(null);
  const [subData, setSubData] = useState<any>(null);

  // Edit profile form
  const [fullName, setFullName] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [skills, setSkills] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);

  const loadProfile = async () => {
    if (!targetId) return;
    try {
      const res = await apiFetch<any>(`/api/users/${targetId}`);
      setProfileData(res);
      if (isOwnProfile) {
        setFullName(res.profile.fullName || '');
        setBio(res.profile.bio || '');
        setLocation(res.profile.location || '');
        setSkills(res.profile.skills || '');
        setGithubUrl(res.profile.githubUrl || '');
        setPhone(res.profile.phone || '');
      }
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const loadOwnExtras = async () => {
    if (!isOwnProfile || !user) return;
    try {
      const [sec, bm, sub] = await Promise.all([
        apiFetch('/api/auth/sessions'),
        apiFetch('/api/users/me/bookmarks'),
        apiFetch('/api/subscriptions/me'),
      ]);
      setSecurityData(sec);
      setBookmarks(bm);
      setSubData(sub);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab) setTab(paramTab);
  }, [searchParams]);

  useEffect(() => {
    loadProfile();
    loadOwnExtras();
  }, [targetId, user?.id]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ awardedProfileBonus: boolean }>('/api/users/me', {
        method: 'PUT',
        body: JSON.stringify({ fullName, bio, location, skills, githubUrl, phone }),
      });
      await refreshUser();
      await loadProfile();
      if (res.awardedProfileBonus) {
        notify('Profile completed! You earned a +10 reputation bonus!', 'success');
      } else {
        notify('Profile updated!', 'success');
      }
    } catch (err: any) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      const res = await apiFetch<{ revokedCurrent: boolean }>(`/api/auth/sessions/${sessionId}`, {
        method: 'DELETE',
      });
      notify('Session revoked remotely.', 'info');
      if (res.revokedCurrent) {
        await logout();
      } else {
        loadOwnExtras();
      }
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const handleRemoveTrusted = async (deviceId: number) => {
    try {
      await apiFetch(`/api/auth/trusted-devices/${deviceId}`, { method: 'DELETE' });
      notify('Device removed from trusted list.', 'info');
      loadOwnExtras();
    } catch (err: any) {
      notify(err.message, 'error');
    }
  };

  const toggleFollow = async () => {
    if (!user || !profileData) return notify('Sign in to follow.', 'info');
    const res = await apiFetch<{ following: boolean }>(`/api/users/${profileData.profile.id}/follow`, {
      method: 'POST',
    });
    setProfileData((prev: any) => ({
      ...prev,
      isFollowing: res.following,
      stats: {
        ...prev.stats,
        followersCount: prev.stats.followersCount + (res.following ? 1 : -1),
      },
    }));
  };

  if (!targetId) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
        <UserCheck className="w-10 h-10 text-orange-500 mx-auto" />
        <h2 className="text-lg font-bold text-slate-900">Sign in to view your Profile & Security Dashboard</h2>
        <Link to="/login" className="inline-block px-5 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold">
          Log In
        </Link>
      </div>
    );
  }

  if (!profileData) {
    return <div className="p-8 text-center text-sm text-slate-500">Loading profile...</div>;
  }

  const p = profileData.profile;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-16 h-16 rounded-2xl bg-slate-900 text-white text-xl font-extrabold flex items-center justify-center uppercase shrink-0">
            {p.username.slice(0, 2)}
          </div>
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold text-slate-900">{p.fullName || p.username}</h1>
              <span className="text-sm text-slate-500">@{p.username}</span>
              <ReputationPill reputation={p.reputation} />
              <PlanBadge plan={p.subscriptionPlan} />
              <RoleBadge role={p.role} />
            </div>
            <p className="text-sm text-slate-600">{p.bio || 'No bio added yet.'}</p>
            <div className="flex flex-wrap gap-3 text-xs text-slate-500">
              {p.location && <span>📍 {p.location}</span>}
              {p.skills && <span>🛠 {p.skills}</span>}
              <span>
                <strong>{profileData.stats.followersCount}</strong> followers ·{' '}
                <strong>{profileData.stats.followingCount}</strong> following
              </span>
            </div>
          </div>
        </div>

        {!isOwnProfile && user && (
          <button
            onClick={toggleFollow}
            className={`px-4 py-2 rounded-xl text-xs font-semibold border ${
              profileData.isFollowing
                ? 'bg-slate-100 text-slate-800 border-slate-300'
                : 'bg-orange-600 text-white border-orange-600'
            }`}
          >
            {profileData.isFollowing ? 'Following' : 'Follow'}
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white p-2 rounded-2xl border border-slate-200 shadow-xs">
        {[
          { id: 'overview', label: isOwnProfile ? t('profileEditTab') : t('overviewTab') },
          { id: 'reputation', label: t('reputationLedgerTab') },
          ...(isOwnProfile
            ? [
                { id: 'security', label: t('securityDevicesTab') },
                { id: 'billing', label: t('billingTab') },
                { id: 'bookmarks', label: t('bookmarksTab') },
              ]
            : []),
        ].map((tb) => (
          <button
            key={tb.id}
            onClick={() => setTab(tb.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition ${
              tab === tb.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tb.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {isOwnProfile && (
            <form
              onSubmit={handleSaveProfile}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3.5 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900">{t('editProfileDetails')}</h2>
                {!p.profileCompletedBonus && (
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                    +10 Rep Bonus Available
                  </span>
                )}
              </div>
              {!p.profileCompletedBonus && (
                <p className="text-xs text-slate-500">{t('completeProfileHint')}</p>
              )}

              <div className="space-y-2.5 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Full Name *</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Bio *</label>
                  <textarea
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Location *</label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Mobile Phone *</label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Skills *</label>
                  <input
                    type="text"
                    value={skills}
                    onChange={(e) => setSkills(e.target.value)}
                    placeholder="TypeScript, React, Node.js"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">GitHub URL</label>
                  <input
                    type="url"
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700"
              >
                {saving ? 'Saving...' : t('saveProfileBtn')}
              </button>
            </form>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
            <h2 className="font-bold text-slate-900">{t('recentActivity')}</h2>
            <div className="space-y-2 text-xs">
              {profileData.recentQuestions.map((q: any) => (
                <Link
                  key={`q-${q.id}`}
                  to={`/questions/${q.id}`}
                  className="block p-3 rounded-xl border border-slate-100 hover:border-orange-300"
                >
                  <span className="text-[10px] font-bold uppercase text-orange-600">Question</span>
                  <div className="font-semibold text-slate-900 mt-0.5">{q.title}</div>
                </Link>
              ))}
              {profileData.recentPosts.map((post: any) => (
                <div key={`p-${post.id}`} className="p-3 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-bold uppercase text-sky-600">{post.post_type}</span>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {post.title || post.content.slice(0, 80)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'reputation' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900 flex items-center gap-2">
                <Trophy className="w-4 h-4 text-amber-500" />
                Public Reputation Activity History
              </h2>
              <span className="text-sm font-extrabold text-amber-700">{p.reputation} pts total</span>
            </div>
            {profileData.reputationHistory.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">No reputation events recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {profileData.reputationHistory.map((item: any) => (
                  <div key={item.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <div className="font-medium text-slate-900">{item.description}</div>
                      <div className="text-slate-400">
                        {new Date(item.created_at).toLocaleString()} · Balance after: {item.balance_after}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-bold shrink-0 ${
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
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h3 className="font-bold text-slate-900">{t('transferHistory')}</h3>
            {!profileData.reputationTransfers?.length ? (
              <p className="text-xs text-slate-500 py-2">No reputation transfers recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {profileData.reputationTransfers.map((tr: any) => {
                  const isSent = tr.sender_id === p.id;
                  return (
                    <div key={tr.id} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">
                          {isSent ? `Sent to @${tr.receiver_username}` : `Received from @${tr.sender_username}`}
                        </div>
                        <div className="text-slate-600">{tr.reason}</div>
                        <div className="text-slate-400">{new Date(tr.created_at).toLocaleString()}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-bold shrink-0 ${
                          isSent ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {isSent ? `-${tr.amount}` : `+${tr.amount}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'security' && isOwnProfile && securityData && (
        <div className="space-y-5">
          <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 flex items-center justify-between text-xs text-sky-900">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-600" />
              <span>
                {t('inactivityTimeout')}:{' '}
                <strong>{securityData.sessionTimeoutMinutes} minutes</strong>
              </span>
            </div>
            <span className="font-semibold">OTP + Trusted Device Protection Active</span>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              {t('activeSessions')}
            </h2>
            <div className="space-y-2.5">
              {securityData.sessions.map((s: any) => {
                const Icon =
                  s.device_type === 'Mobile'
                    ? Smartphone
                    : s.device_type === 'Tablet'
                      ? Tablet
                      : Monitor;
                return (
                  <div
                    key={s.id}
                    className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
                      s.isCurrent
                        ? 'bg-emerald-50/60 border-emerald-300'
                        : s.isActive
                          ? 'bg-white border-slate-200'
                          : 'bg-slate-50 border-slate-200 opacity-60'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <Icon className="w-5 h-5 text-slate-700 mt-0.5 shrink-0" />
                      <div>
                        <div className="font-bold text-slate-900 flex items-center gap-2">
                          <span>
                            {s.browser} · {s.os} ({s.device_type})
                          </span>
                          {s.isCurrent && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px]">
                              Current Session
                            </span>
                          )}
                          {!s.isActive && (
                            <span className="px-2 py-0.5 rounded-full bg-slate-300 text-slate-700 text-[10px]">
                              Ended / Revoked
                            </span>
                          )}
                        </div>
                        <div className="text-slate-500 mt-0.5">
                          IP: {s.ip_address} · {s.location} · Login:{' '}
                          {new Date(s.created_at).toLocaleString()}
                        </div>
                        <div className="text-slate-400">
                          Last active: {new Date(s.last_active_at).toLocaleString()}
                        </div>
                      </div>
                    </div>

                    {s.isActive && (
                      <button
                        onClick={() => handleRevokeSession(s.id)}
                        className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold hover:bg-rose-100"
                      >
                        {t('revokeSession')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
              <h3 className="font-bold text-slate-900">{t('trustedDevices')}</h3>
              {securityData.trustedDevices.length === 0 ? (
                <p className="text-xs text-slate-500">No trusted devices remembered yet.</p>
              ) : (
                <div className="space-y-2">
                  {securityData.trustedDevices.map((d: any) => (
                    <div
                      key={d.id}
                      className="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{d.device_label}</div>
                        <div className="text-slate-400">
                          Last used: {new Date(d.last_used_at).toLocaleString()}
                        </div>
                      </div>
                      <button
                        onClick={() => handleRemoveTrusted(d.id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <Globe className="w-4 h-4 text-slate-600" />
                {t('loginActivity')}
              </h3>
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto text-xs">
                {securityData.loginHistory.map((log: any) => (
                  <div key={log.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-800">
                        {log.browser} · {log.os} ({log.ip_address})
                      </div>
                      <div className="text-slate-400">
                        {log.location} · {log.details}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-semibold uppercase text-[10px] ${
                        log.status === 'success'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'billing' && isOwnProfile && subData && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="space-y-1">
              <div className="text-xs text-slate-500">Active Subscription</div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-extrabold text-slate-900">
                  {subData.currentPlan.name} Plan
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                    subData.status === 'active'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {subData.status}
                </span>
                {subData.currentPlan.prioritySupport && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800">
                    Priority Support
                  </span>
                )}
              </div>
              {subData.renewalDate && (
                <div className="text-xs text-slate-500">
                  {t('renewalDate')}: {new Date(subData.renewalDate).toLocaleDateString()}
                </div>
              )}
              <div className="text-xs text-slate-600">
                Features: {subData.currentPlan.features?.join(' · ')}
              </div>
            </div>
            <Link
              to="/subscriptions"
              className="px-4 py-2 rounded-xl bg-orange-600 text-white text-xs font-semibold"
            >
              Manage Plans
            </Link>
          </div>

          <h3 className="font-bold text-sm text-slate-900">Invoices & Billing History</h3>
          {subData.payments.length === 0 ? (
            <p className="text-xs text-slate-500">No invoices generated yet.</p>
          ) : (
            <div className="space-y-2">
              {subData.payments.map((pay: any) => (
                <div
                  key={pay.id}
                  className="p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900">
                      {pay.invoice_number} — {pay.plan_name} (₹{pay.amount_inr}) ·{' '}
                      <span className="uppercase text-slate-500">{pay.provider}</span>
                    </div>
                    <div className="text-slate-600">
                      Billed to: {pay.billing_name} ({pay.billing_email})
                      {pay.billing_address ? ` · ${pay.billing_address}` : ''}
                    </div>
                    <div className="text-slate-400">
                      Payment ID: {pay.provider_payment_id} · Period:{' '}
                      {new Date(pay.period_start).toLocaleDateString()} –{' '}
                      {new Date(pay.period_end).toLocaleDateString()}
                    </div>
                  </div>
                  <a
                    href={`/api/subscriptions/invoices/${encodeURIComponent(pay.invoice_number)}/download`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Invoice
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'bookmarks' && isOwnProfile && bookmarks && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
          <h2 className="font-bold text-slate-900 flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-amber-500" />
            {t('savedBookmarks')}
          </h2>
          {bookmarks.posts.length === 0 && bookmarks.questions.length === 0 ? (
            <p className="text-xs text-slate-500">You haven’t bookmarked any posts or questions yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {bookmarks.questions.map((q: any) => (
                <Link
                  key={`bq-${q.id}`}
                  to={`/questions/${q.id}`}
                  className="block p-3 rounded-xl border border-slate-200 hover:border-orange-300"
                >
                  <span className="text-[10px] font-bold uppercase text-orange-600">Question</span>
                  <div className="font-semibold text-slate-900">{q.title}</div>
                </Link>
              ))}
              {bookmarks.posts.map((bp: any) => (
                <Link
                  key={`bp-${bp.id}`}
                  to={`/feed?post=${bp.id}`}
                  className="block p-3 rounded-xl border border-slate-200 hover:border-orange-300"
                >
                  <span className="text-[10px] font-bold uppercase text-sky-600">{bp.post_type}</span>
                  <div className="font-semibold text-slate-900">
                    {bp.title || bp.content.slice(0, 90)}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
