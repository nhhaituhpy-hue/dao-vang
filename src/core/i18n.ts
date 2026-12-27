import { Emitter } from './events';
import { vi, type TextKey } from '../locales/vi';
import { en } from '../locales/en';
import type { Lang } from './settings';

const DICTIONARIES: Record<Lang, Record<TextKey, string>> = { vi, en };

let current: Lang = 'vi';

/** Fires after the language changes; live labels re-render themselves. */
export const langChanged = new Emitter<{ change: Lang }>();

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  langChanged.emit('change', lang);
}

export function t(key: TextKey, vars?: Record<string, string | number>): string {
  let text: string = DICTIONARIES[current][key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value));
  }
  return text;
}

/** Money without decimals, grouped the way the active language expects (1.250 / 1,250). */
export function formatMoney(value: number): string {
  return Math.round(value).toLocaleString(current === 'vi' ? 'vi-VN' : 'en-US');
}

/** Timer as m:ss; ceil so the clock shows 1:00 for a full minute and 0:01 until the last moment. */
export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Star summary for records: "★★☆". Never more than three, even for odd input. */
export function starString(stars: number): string {
  const filled = Math.min(3, Math.max(0, Math.floor(Number.isFinite(stars) ? stars : 0)));
  return '★'.repeat(filled) + '☆'.repeat(3 - filled);
}
