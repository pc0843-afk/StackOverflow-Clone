import React, { createContext, useContext, useState, useEffect } from 'react';
import { LanguageCode, TRANSLATIONS, TranslationKey } from '../i18n/translations';
import { useAuth } from './AuthContext';

interface LanguageContextValue {
  language: LanguageCode;
  t: (key: TranslationKey) => string;
  pendingTargetLanguage: LanguageCode | null;
  requestLanguageChange: (target: LanguageCode) => void;
  closeLanguageModal: () => void;
  applyLanguageDirect: (lang: LanguageCode) => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: 'en',
  t: (k) => TRANSLATIONS.en[k],
  pendingTargetLanguage: null,
  requestLanguageChange: () => {},
  closeLanguageModal: () => {},
  applyLanguageDirect: () => {},
});

const GUEST_LANG_KEY = 'so_guest_language';

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [language, setLanguage] = useState<LanguageCode>(
    () => (localStorage.getItem(GUEST_LANG_KEY) as LanguageCode) || 'en'
  );
  const [pendingTargetLanguage, setPendingTargetLanguage] = useState<LanguageCode | null>(null);

  useEffect(() => {
    if (user?.preferredLanguage && TRANSLATIONS[user.preferredLanguage]) {
      setLanguage(user.preferredLanguage);
    }
  }, [user?.preferredLanguage]);

  const requestLanguageChange = (target: LanguageCode) => {
    if (target === language) return;
    if (user) {
      // Authenticated users MUST verify via Email OTP (for French) or Mobile SMS OTP (all others)
      setPendingTargetLanguage(target);
    } else {
      // Guests previewing auth pages can switch UI preview, or get notified OTP applies on logged-in accounts
      setLanguage(target);
      localStorage.setItem(GUEST_LANG_KEY, target);
    }
  };

  const applyLanguageDirect = (lang: LanguageCode) => {
    setLanguage(lang);
    localStorage.setItem(GUEST_LANG_KEY, lang);
    setPendingTargetLanguage(null);
  };

  const closeLanguageModal = () => setPendingTargetLanguage(null);

  const t = (key: TranslationKey): string => {
    return TRANSLATIONS[language]?.[key] || TRANSLATIONS.en[key] || key;
  };

  return (
    <LanguageContext.Provider
      value={{
        language,
        t,
        pendingTargetLanguage,
        requestLanguageChange,
        closeLanguageModal,
        applyLanguageDirect,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
