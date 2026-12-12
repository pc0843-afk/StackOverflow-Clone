import { NavLink } from 'react-router-dom';
import {
  Flame,
  HelpCircle,
  PlusCircle,
  Trophy,
  Crown,
  Bell,
  UserCheck,
  ShieldAlert,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { PlanBadge, ReputationPill } from './BadgePill';

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user, unreadNotifications } = useAuth();
  const { t } = useLanguage();

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
      isActive
        ? 'bg-orange-50 text-orange-700 font-semibold border border-orange-200'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  return (
    <aside className="space-y-4">
      <nav className="bg-white rounded-2xl border border-slate-200 p-2.5 space-y-1 shadow-xs">
        <NavLink to="/feed" className={navClass} onClick={onNavigate}>
          <span className="flex items-center gap-2.5">
            <Flame className="w-4 h-4" />
            {t('navFeed')}
          </span>
        </NavLink>
        <NavLink to="/questions" className={navClass} onClick={onNavigate}>
          <span className="flex items-center gap-2.5">
            <HelpCircle className="w-4 h-4" />
            {t('navQuestions')}
          </span>
        </NavLink>
        <NavLink to="/ask" className={navClass} onClick={onNavigate}>
          <span className="flex items-center gap-2.5">
            <PlusCircle className="w-4 h-4" />
            {t('navAsk')}
          </span>
        </NavLink>
        <NavLink to="/reputation" className={navClass} onClick={onNavigate}>
          <span className="flex items-center gap-2.5">
            <Trophy className="w-4 h-4" />
            {t('navReputation')}
          </span>
        </NavLink>
        <NavLink to="/subscriptions" className={navClass} onClick={onNavigate}>
          <span className="flex items-center gap-2.5">
            <Crown className="w-4 h-4" />
            {t('navSubscriptions')}
          </span>
        </NavLink>
        <NavLink to="/notifications" className={navClass} onClick={onNavigate}>
          <span className="flex items-center gap-2.5">
            <Bell className="w-4 h-4" />
            {t('navNotifications')}
          </span>
          {unreadNotifications > 0 && (
            <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-orange-600 text-white">
              {unreadNotifications}
            </span>
          )}
        </NavLink>
        <NavLink to="/profile" className={navClass} onClick={onNavigate}>
          <span className="flex items-center gap-2.5">
            <UserCheck className="w-4 h-4" />
            {t('navProfile')}
          </span>
        </NavLink>
        <NavLink to="/forgot-password" className={navClass} onClick={onNavigate}>
          <span className="flex items-center gap-2.5">
            <KeyRound className="w-4 h-4" />
            {t('forgotPassword')}
          </span>
        </NavLink>
        {user?.role === 'admin' && (
          <NavLink to="/admin" className={navClass} onClick={onNavigate}>
            <span className="flex items-center gap-2.5 text-indigo-700">
              <ShieldAlert className="w-4 h-4" />
              {t('navAdmin')}
            </span>
          </NavLink>
        )}
      </nav>

      {user && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {t('yourStatus')}
            </span>
            <PlanBadge plan={user.subscriptionPlan} />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-900">@{user.username}</span>
            <ReputationPill reputation={user.reputation} />
          </div>
          <div className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100">
            <div>
              {t('planLabel')}:{' '}
              <strong className="text-slate-900">{user.planDetails?.name}</strong>
            </div>
            <div>
              {t('dailyQuestionsLabel')}:{' '}
              <strong className="text-slate-900">
                {user.planDetails?.dailyQuestionLimit ?? t('unlimitedLabel')}
              </strong>
            </div>
            <div>
              {t('bookmarksLabel')}:{' '}
              <strong className="text-slate-900">
                {user.planDetails?.maxBookmarks ?? t('unlimitedLabel')}
              </strong>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
