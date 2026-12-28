import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { CAMPAIGN_LEVELS } from '../../src/config/levels';
import { ITEMS } from '../../src/config/items';
import { setLang } from '../../src/core/i18n';
import { sanitizeSave } from '../../src/core/settings';
import { collection, equippedSkin, profileStats, setSkin, wardrobe } from '../../src/profile/catalog';

const manifest = JSON.parse(readFileSync('public/assets/manifest.json', 'utf8'));
afterEach(() => setLang('vi'));

describe('profile catalog', () => {
  it.each(['vi', 'en'] as const)('describes every real item and outfit with original artwork in %s', (lang) => {
    setLang(lang);
    const data = sanitizeSave(null);
    const before = structuredClone(data);
    const items = collection(data);
    expect(items).toHaveLength(38);
    expect(items.map((i) => i.id).sort()).toEqual(Object.keys(ITEMS).sort());
    expect(items.filter((i) => i.hazard).map((i) => i.id).sort()).toEqual(['sea-mine', 'spikes', 'tnt']);
    for (const i of items) {
      expect(manifest.images[i.icon]).toBeDefined();
      expect(i.name && i.group && i.worlds).toBeTruthy();
      expect(i.count).toBe(0);
    }
    expect(wardrobe(data).map((o) => o.icon)).toEqual(manifest.sets.idleSkins);
    expect(profileStats(data)).toMatchObject({ accuracy: 0, found: 0, largest: '—', cleared: 0, unlocked: 0 });
    expect(data).toEqual(before);
  });

  it('computes accuracy from launches instead of counting both jaws as two launches', () => {
    const data = sanitizeSave({ stats: { launches: 6, misses: 1, grabs: 8, playSeconds: 23.8, gold: 10250, maxCombo: 4 },
      arcade: { profile: { counts: { 'gold-giant': 4, bullion: 3, diamond: 1 }, diamonds: 102, revenue: 1500000 }, versus: [3, 7] } });
    expect(profileStats(data)).toMatchObject({ seconds: 23, launches: 6, accuracy: 83.3, largest: 'Vàng khổng lồ', found: 3,
      gold: 10250, diamonds: 102, revenue: 1500000, combo: 4, versus: [3, 7] });
    setLang('en');
    expect(profileStats(data).largest).toBe('Giant nugget');
  });

  it('never trusts a locked choice, and changes only the active outfit when eligible', () => {
    const data = sanitizeSave({ arcade: { profile: { skin: 'royal' } } });
    expect(equippedSkin(data)).toBe('idle');
    expect(wardrobe(data).filter((s) => s.unlocked).map((s) => s.id)).toEqual(['idle']);
    for (const id of ['royal', 'constructor', '../cowboy', 'jade', 'cowboy']) expect(setSkin(data, id)).toBe(false);
    for (const level of CAMPAIGN_LEVELS) {
      data.levels[level.id] = { bestMoney: level.target, bestStars: 1, plays: 1, wins: 1, rewarded: level.target };
    }
    expect(wardrobe(data).filter((s) => !s.unlocked).map((s) => s.id)).toEqual(['golden', 'jade', 'royal']);
    for (const level of CAMPAIGN_LEVELS) data.levels[level.id].bestStars = 3;
    data.arcade.feats.revenue = 100000;
    data.arcade.puzzles = [3, 4, 2, 2, 1];
    const before = structuredClone(data);
    for (const skin of wardrobe(data)) {
      expect(setSkin(data, skin.id)).toBe(true);
      expect(equippedSkin(sanitizeSave(data))).toBe(skin.id);
      expect(wardrobe(data).filter((s) => s.equipped)).toHaveLength(1);
      before.arcade.profile.skin = skin.id;
      expect(data).toEqual(before);
    }
  });
});
