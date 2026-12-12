import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiFetch, setSessionExpiredHandler } from '../api/client';
import { useToast } from './ToastContext';
import { LanguageCode } from '../i18n/translations';

export interface Privilege {
  key: string;
  threshold: number;
  label: string;
  description: string;
  unlocked: boolean;
}

export interface PlanDetails {
  id: string;
  name: string;
  priceInr: number;
  dailyQuestionLimit: number | null;
  searchTier: string;
  badge: string | null;
  prioritySupport: boolean;
  visibility: string;
  maxBookmarks: number | null;
  exclusiveFeatures: boolean;
  features: string[];
}

export interface User {
  id: number;
  username: string;
  email: string;
  phone: string;
  fullName: string;
  bio: string;
  location: string;
  skills: string;
  githubUrl: string;
  avatarUrl: string;
  profileCompletedBonus: boolean;
  isProfileComplete: boolean;
  role: 'user' | 'admin';
  reputation: number;
  subscriptionPlan: 'free' | 'bronze' | 'silver' | 'gold';
  subscriptionStatus: string;
  subscriptionRenewalDate: string | null;
  planDetails: PlanDetails;
  privileges: Privilege[];
  preferredLanguage: LanguageCode;
  isSuspended: boolean;
  warningCount: number;
  createdAt: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  currentSessionId: string | null;
  sessionTimeoutMinutes: number;
  unreadNotifications: number;
  refreshUser: () => Promise<void>;
  refreshNotificationsCount: () => Promise<void>;
  setUserDirect: (user: User | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  currentSessionId: null,
  sessionTimeoutMinutes: 30,
  unreadNotifications: 0,
  refreshUser: async () => {},
  refreshNotificationsCount: async () => {},
  setUserDirect: () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState(30);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const { notify } = useToast();

  const refreshNotificationsCount = useCallback(async () => {
    try {
      const data = await apiFetch<{ unreadCount: number }>('/api/notifications');
      setUnreadNotifications(data.unreadCount || 0);
    } catch {
      // ignore if unauthenticated
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { credentials: 'include' });
      const data = await res.json();
      setSessionTimeoutMinutes(data.sessionTimeoutMinutes || 30);
      if (data.user) {
        setUser(data.user);
        setCurrentSessionId(data.currentSessionId || null);
      } else {
        setUser(null);
        setCurrentSessionId(null);
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setSessionExpiredHandler((msg) => {
      setUser(null);
      setCurrentSessionId(null);
      notify(msg, 'error');
    });
    refreshUser();
  }, [refreshUser, notify]);

  useEffect(() => {
    if (user) {
      refreshNotificationsCount();
      const timer = setInterval(refreshNotificationsCount, 20000);
      return () => clearInterval(timer);
    } else {
      setUnreadNotifications(0);
    }
  }, [user, refreshNotificationsCount]);

  const logout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setUser(null);
    setCurrentSessionId(null);
    setUnreadNotifications(0);
    notify('Signed out successfully.', 'info');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        currentSessionId,
        sessionTimeoutMinutes,
        unreadNotifications,
        refreshUser,
        refreshNotificationsCount,
        setUserDirect: setUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
