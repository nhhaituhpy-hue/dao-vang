import { describe, expect, it } from 'vitest';
import { vi as viDict } from '../../src/locales/vi';
import { en } from '../../src/locales/en';
import { formatMoney, formatTime, getLang, langChanged, setLang, starString, t } from '../../src/core/i18n';
import { LEVELS, WORLDS } from '../../src/config/levels';

const keysOf = (dict: Record<string, string>): string[] => Object.keys(dict).sort();

describe('dictionaries', () => {
  it('English covers exactly the Vietnamese keys', () => {
    expect(keysOf(en)).toEqual(keysOf(viDict));
  });

  it('has no empty strings or leftover placeholders', () => {
    for (const dict of [viDict, en]) {
      for (const [key, text] of Object.entries(dict)) {
        expect(text.trim(), key).not.toBe('');
        expect(text, key).not.toMatch(/\{\{/);
      }
    }
  });

  it('uses the same placeholders in both languages', () => {
    const vars = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const key of keysOf(viDict)) {
      expect(vars(en[key as keyof typeof en]), key).toEqual(vars(viDict[key as keyof typeof viDict]));
    }
  });

  it('has a name for every world and level it ships', () => {
    for (const world of WORLDS) expect(viDict[world.nameKey], world.id).toBeTruthy();
    for (const level of LEVELS) expect(viDict[level.nameKey], level.id).toBeTruthy();
  });
});

describe('t()', () => {
  it('speaks Vietnamese by default and fills variables', () => {
    expect(getLang()).toBe('vi');
    expect(t('menu.sample', { world: 'Đồng cỏ' })).toBe('Màn mẫu · Đồng cỏ 1-1');
    expect(t('fx.combo', { n: 3 })).toBe('COMBO ×3');
  });

  it('switches language and notifies live labels', () => {
    const heard: string[] = [];
    const off = langChanged.on('change', (lang) => heard.push(lang));
    setLang('en');
    expect(getLang()).toBe('en');
    expect(t('menu.sample', { world: 'Meadow' })).toBe(en['menu.sample'].replace('{world}', 'Meadow'));
    expect(heard).toEqual(['en']);
    // Switching to the same language again is a no-op.
    setLang('en');
    expect(heard).toEqual(['en']);
    off();
    setLang('vi');
    expect(heard).toEqual(['en']);
    expect(t('menu.sample', { world: 'Đồng cỏ' })).toBe('Màn mẫu · Đồng cỏ 1-1');
  });
});

describe('formatters', () => {
  it('formats money the way each language expects', () => {
    setLang('vi');
    expect(formatMoney(1250)).toBe('1.250');
    setLang('en');
    expect(formatMoney(1250)).toBe('1,250');
    setLang('vi');
  });

  it('shows a ceiling clock, never below zero', () => {
    expect(formatTime(60)).toBe('1:00');
    expect(formatTime(59.2)).toBe('1:00');
    expect(formatTime(9.01)).toBe('0:10');
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(-3)).toBe('0:00');
  });

  it('renders stars', () => {
    expect(starString(0)).toBe('☆☆☆');
    expect(starString(2)).toBe('★★☆');
    expect(starString(3)).toBe('★★★');
    expect(starString(5)).toBe('★★★');
  });
});
