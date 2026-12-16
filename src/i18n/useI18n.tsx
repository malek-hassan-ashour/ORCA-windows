import React, { createContext, useContext, useEffect, useMemo } from 'react';
import type { AppLanguage } from '../types/orca';
import { AR_STRINGS, EN_STRINGS, type TranslationKey } from './translations';

interface I18nContextValue {
  lang: 'en' | 'ar';
  isRtl: boolean;
  t: (key: TranslationKey, ...args: Array<string | number>) => string;
  formatNumber: (num: number) => string;
  formatTimeAgo: (epochMs: number | null | undefined) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function resolveEffectiveLang(setting: AppLanguage): 'en' | 'ar' {
  if (setting === 'ar') return 'ar';
  if (setting === 'en') return 'en';
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('ar')) {
    return 'ar';
  }
  return 'en';
}

function formatArabicUnit(n: number, one: string, two: string, few: string, many: string, other: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  const mod100 = n % 100;
  if (mod100 >= 3 && mod100 <= 10) return few.replace('%d', String(n));
  if (mod100 >= 11 && mod100 <= 99) return many.replace('%d', String(n));
  return other.replace('%d', String(n));
}

export function I18nProvider({
  languageSetting,
  children
}: {
  languageSetting: AppLanguage;
  children: React.ReactNode;
}) {
  const lang = resolveEffectiveLang(languageSetting);
  const isRtl = lang === 'ar';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  }, [lang, isRtl]);

  const value = useMemo<I18nContextValue>(() => {
    const dict = lang === 'ar' ? AR_STRINGS : EN_STRINGS;

    const t = (key: TranslationKey, ...args: Array<string | number>): string => {
      let str = dict[key] ?? EN_STRINGS[key] ?? key;
      args.forEach((arg, idx) => {
        str = str.replace(`{${idx}}`, String(arg));
      });
      return str;
    };

    const formatNumber = (num: number): string => {
      if (!Number.isFinite(num) || num < 0) return '';
      const abs = Math.abs(num);
      if (abs < 1000) return String(num);
      let divisor = 1000;
      let suffix = dict.thousands_suffix;
      if (abs >= 1_000_000_000) {
        divisor = 1_000_000_000;
        suffix = dict.billions_suffix;
      } else if (abs >= 1_000_000) {
        divisor = 1_000_000;
        suffix = dict.millions_suffix;
      }
      const whole = Math.floor(abs / divisor);
      let out = num < 0 ? '-' : '';
      out += String(whole);
      if (whole < 10) {
        const frac = Math.floor((abs / (divisor / 100)) % 100);
        if (frac > 0) {
          out += `${dict.decimal_separator}${Math.floor(frac / 10)}`;
          if (frac % 10 !== 0) out += String(frac % 10);
        }
      }
      return lang === 'ar' ? `${out} ${suffix}` : `${out}${suffix}`;
    };

    const formatTimeAgo = (epochMs: number | null | undefined): string => {
      if (!epochMs || !Number.isFinite(epochMs)) return '';
      const diff = Math.max(0, Date.now() - epochMs);
      const sec = Math.floor(diff / 1000);
      const min = Math.floor(sec / 60);
      const hr = Math.floor(min / 60);
      const day = Math.floor(hr / 24);
      const week = Math.floor(day / 7);
      const month = Math.floor(day / 30);
      const year = Math.floor(day / 365);

      if (lang === 'ar') {
        if (year > 0) return formatArabicUnit(year, 'منذ سنة', 'منذ سنتين', 'منذ %d سنوات', 'منذ %d سنة', 'منذ %d سنة');
        if (month > 0) return formatArabicUnit(month, 'منذ شهر', 'منذ شهرين', 'منذ %d أشهر', 'منذ %d شهراً', 'منذ %d شهر');
        if (week > 0) return formatArabicUnit(week, 'منذ أسبوع', 'منذ أسبوعين', 'منذ %d أسابيع', 'منذ %d أسبوعاً', 'منذ %d أسبوع');
        if (day > 0) return formatArabicUnit(day, 'منذ يوم', 'منذ يومين', 'منذ %d أيام', 'منذ %d يوماً', 'منذ %d يوم');
        if (hr > 0) return formatArabicUnit(hr, 'منذ ساعة', 'منذ ساعتين', 'منذ %d ساعات', 'منذ %d ساعة', 'منذ %d ساعة');
        if (min > 0) return formatArabicUnit(min, 'منذ دقيقة', 'منذ دقيقتين', 'منذ %d دقائق', 'منذ %d دقيقة', 'منذ %d دقيقة');
        if (sec > 30) return formatArabicUnit(sec, 'منذ ثانية', 'منذ ثانيتين', 'منذ %d ثوانٍ', 'منذ %d ثانية', 'منذ %d ثانية');
        return dict.just_now;
      }

      if (year > 0) return `${year} ${year === 1 ? 'year' : 'years'} ago`;
      if (month > 0) return `${month} ${month === 1 ? 'month' : 'months'} ago`;
      if (week > 0) return `${week} ${week === 1 ? 'week' : 'weeks'} ago`;
      if (day > 0) return `${day} ${day === 1 ? 'day' : 'days'} ago`;
      if (hr > 0) return `${hr} ${hr === 1 ? 'hour' : 'hours'} ago`;
      if (min > 0) return `${min} ${min === 1 ? 'minute' : 'minutes'} ago`;
      if (sec > 30) return `${sec} seconds ago`;
      return dict.just_now;
    };

    return { lang, isRtl, t, formatNumber, formatTimeAgo };
  }, [lang, isRtl]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
