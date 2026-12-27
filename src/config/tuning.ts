/** Design space shared by the simulation and the presentation layer. */
export const DESIGN = { width: 1920, height: 1080 } as const;

/** Rope origin: inside the winch drum, above the ground line (y = 270). */
export const PIVOT = { x: 960, y: 232 } as const;

/** Ground line shared by every world (see ASSETS.md). */
export const SURFACE_Y = 270;

export const TUNING = {
  /** Fixed simulation step in seconds; rendering interpolates between steps. */
  simStep: 1 / 60,

  swing: {
    minDeg: 25,
    maxDeg: 155,
    period: 2.2,
    minPeriod: 1.55,
  },

  dropSpeed: 1100,
  retractSpeed: 900,
  pullBase: 1100,
  pullWeightK: 0.45,
  pullMin: 90,
  pullMax: 900,
  /** Strength drink: pull speed x1.5 for the level. */
  strengthMultiplier: 1.5,

  /** Rope length while the claw hangs clear of the winch, and when an item is banked. */
  idleLength: 96,
  collectLength: 40,
  /** The jaw bites this far ahead of the rope tip; its mouth is this wide. */
  jawOffset: 70,
  jawRadius: 26,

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
} as const;

/** Spawn region for generated items, inside the reachable cone. */
export const SPAWN = { top: 450, bottom: 1030, left: 44, right: 1876, padding: 22, coneMarginDeg: 4 } as const;
