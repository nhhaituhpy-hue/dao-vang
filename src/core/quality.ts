/** Graphics quality tiers (plan section 18.1). */
export type Quality = 'auto' | 'high' | 'medium' | 'low';
export type Tier = 'high' | 'medium' | 'low';

/** Upper bound for the texture pixel ratio on each tier. */
export const TIER_CAP: Record<Tier, number> = { high: 3, medium: 1.5, low: 1 };

export interface TierEffects {
  /** Share of the particle budget, 0..1. */
  particles: number;
  parallax: boolean;
  glow: boolean;
  /** Screen-shake multiplier. */
  shake: number;
}

export const TIER_EFFECTS: Record<Tier, TierEffects> = {
  high: { particles: 1, parallax: true, glow: true, shake: 1 },
  medium: { particles: 0.6, parallax: true, glow: true, shake: 0.8 },
  low: { particles: 0.25, parallax: false, glow: false, shake: 0.5 },
};

/** "Auto" defaults to High on modern devices (including iPad/iOS where deviceMemory is absent),
 * stepping down only when the browser explicitly reports low RAM. */
export function detectAutoTier(): Tier {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const memory = nav.deviceMemory;
  if (typeof memory === 'number' && memory <= 2) return 'low';
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const mobile = coarse || /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent);
  if (mobile && typeof memory === 'number' && memory <= 4) return 'medium';
  return 'high';
}

export function resolveTier(quality: Quality): Tier {
  return quality === 'auto' ? detectAutoTier() : quality;
}
