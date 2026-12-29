/** Design space shared by the simulation and the presentation layer. */
export const DESIGN = { width: 1920, height: 1080 } as const;

/** Rope origin: inside the winch drum, above the ground line (y = 270). */
export const PIVOT = { x: 960, y: 232 } as const;

/** Ground line shared by every world (see ASSETS.md). */
export const SURFACE_Y = 270;

export const TUNING = {
  /** Fixed simulation step in seconds; rendering interpolates between steps. */
  simStep: 1 / 60,
  /** Opening swing: half-period (1.6 s at 60 Hz) so the claw finishes pointing straight down. */
  introTicks: 96,

  swing: {
    minDeg: 25,
    maxDeg: 155,
    period: 3.2,
    minPeriod: 2.2,
  },

  dropSpeed: 860,
  retractSpeed: 760,
  pullBase: 960,
  pullWeightK: 0.52,
  pullWeightExp: 1.35,
  pullMin: 85,
  pullMax: 760,
  /** Strength drink: pull speed x1.55 for the level. */
  strengthMultiplier: 1.55,

  /** Rope length while the claw hangs clear of the winch, and when an item is banked. */
  idleLength: 76,
  collectLength: 36,
  /** The jaw bites this far ahead of the rope tip; its mouth is this wide. */
  jawOffset: 52,
  jawRadius: 20,

  grabCloseSeconds: 0.08,
  rearmSeconds: 0.15,
  /** How fast the rope eases back out to its resting length after a bank. */
  rearmSpeed: 400,

  /** The claw may not leave this rectangle (design units). */
  bounds: { left: 36, right: 1884, bottom: 1046 },

  warnSeconds: 10,
  stars: [1, 1.3, 1.6],

  combo: { valuableMin: 100 },

  tnt: { radius: 190 },
  /** Extra rearm time after hitting a temple spike plate. */
  spikes: { delay: 1 },
  /** Sea coins drift within the open space around their original positions. */
  current: { amplitude: 48, period: 4.4 },
  /** Free-floating objects follow a figure eight within their original clearance. */
  orbit: { amplitude: 62, period: 4.4 },
  /** Hot front rises on elapsed play time, independently of bonus seconds. */
  lava: { delay: 3, baseY: 840, risePerLevel: 20, warningDistance: 60 },

  /* Shop items. Design numbers for phase 2: each is covered by unit tests and the balance report. */
  /** Mining bomb: dropped from the claw. Cracks rock, junk and TNT crates inside the circle;
   * gold and gems are untouched. TNT caught in it detonates by its own chain rule. */
  bomb: { radius: 240, fuse: 0.6 },
  /** Magnet: armed for the next drop. Gold and gems inside the circle slide to the claw. */
  magnet: { radius: 150, pull: 520 },
  /** Hourglass: seconds added per use, once. */
  hourglass: { seconds: 10 },
  /** Slowdown: the pendulum swings slower for this long; the level clock keeps its pace. */
  slowdown: { seconds: 8, max: 12, swingScale: 2 },
  /** Jungle plants grant slower aim or extra round time, in seconds. */
  plants: { slowdown: 6, time: 4 },
  /** Oil: the winch pays out and rewinds an empty claw faster. Pulling power is unchanged. */
  oil: { speed: 1.35 },
  /** Double hook: after the first bite the claw may travel this far for a second item. */
  doubleHook: { reach: 145 },
  /** Blast shield: TNT blasts blocked per level. */
  blastShield: { charges: 1 },
} as const;

/** Spawn region for generated items, inside the reachable cone. */
export const SPAWN = { top: 450, bottom: 1030, left: 44, right: 1876, padding: 22, coneMarginDeg: 4 } as const;
