import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  Globe,
  Inbox,
  LogOut,
  Search,
  Layers,
  Shield,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { LANGUAGE_OPTIONS, LanguageCode } from '../i18n/translations';
import { PlanBadge, ReputationPill } from './BadgePill';

export function Navbar({
  onOpenInbox,
  onToggleMobileMenu,
  mobileMenuOpen,
}: {
  onOpenInbox: () => void;
  onToggleMobileMenu: () => void;
  mobileMenuOpen: boolean;
}) {
  const { user, unreadNotifications, logout } = useAuth();
  const { language, requestLanguageChange, t } = useLanguage();
  const [search, setSearch] = useState('');
  const navigate = useNavigate();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!search.trim()) return;
    if (search.trim().startsWith('#')) {
      navigate(`/feed?hashtag=${encodeURIComponent(search.trim().slice(1))}`);
    } else {
      navigate(`/questions?q=${encodeURIComponent(search.trim())}`);
    }
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onToggleMobileMenu}
            className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100"
            aria-label="Toggle Menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-amber-600 flex items-center justify-center text-white shadow-sm">
              <Layers className="w-5 h-5" />
            </div>
            <div className="hidden sm:block">
              <span className="font-bold text-slate-900 text-base tracking-tight">
                {t('appTitle')}
              </span>
            </div>
          </Link>
        </div>

        <form onSubmit={handleSearch} className="flex-1 max-w-md hidden md:flex relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="w-full pl-9 pr-4 py-2 text-sm rounded-xl bg-slate-100 border border-transparent focus:bg-white focus:border-orange-400 focus:outline-none transition"
          />
        </form>

        <div className="flex items-center gap-2">
          {/* Language Switcher */}
          <div className="relative flex items-center gap-1 bg-slate-100 rounded-xl px-2.5 py-1.5 border border-slate-200">
            <Globe className="w-4 h-4 text-slate-500 shrink-0" />
            <select
              value={language}
              onChange={(e) => requestLanguageChange(e.target.value as LanguageCode)}
              className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer"
              title="Switch platform language (OTP verified)"
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeName} {lang.code === 'fr' ? '(Email OTP)' : '(SMS OTP)'}
                </option>
              ))}
            </select>
          </div>

          {user && (
            <>
              <button
                onClick={onOpenInbox}
                className="p-2 rounded-xl text-slate-600 hover:bg-slate-100 relative"
                title={t('navInbox')}
              >
                <Inbox className="w-5 h-5" />
              </button>

              <Link
                to="/notifications"
                className="p-2 rounded-xl text-slate-600 hover:bg-slate-100 relative"
                title={t('navNotifications')}
              >
                <Bell className="w-5 h-5" />
                {unreadNotifications > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-orange-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadNotifications > 99 ? '99+' : unreadNotifications}
                  </span>
                )}
              </Link>

              {user.role === 'admin' && (
                <Link
                  to="/admin"
                  className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
                >
                  <Shield className="w-3.5 h-3.5" />
                  Admin
                </Link>
              )}

              <Link
                to="/profile"
                className="flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-xl border border-slate-200 hover:border-orange-300 bg-white transition"
              >
                <div className="w-7 h-7 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center justify-center uppercase">
                  {user.username.slice(0, 2)}
                </div>
                <div className="hidden sm:flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-800">{user.username}</span>
                  <ReputationPill reputation={user.reputation} />
                  <PlanBadge plan={user.subscriptionPlan} />
                </div>
              </Link>

              <button
                onClick={logout}
                className="p-2 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                title={t('logout')}
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          )}

          {!user && (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="px-3.5 py-1.5 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                {t('login')}
              </Link>
              <Link
                to="/register"
                className="px-3.5 py-1.5 rounded-xl text-sm font-semibold bg-orange-600 text-white hover:bg-orange-700 shadow-xs"
              >
                {t('register')}
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
