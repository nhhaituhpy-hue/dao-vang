import { itemDef } from '../config/items';
import type { LevelPreset } from '../config/levels';
import { TUNING } from '../config/tuning';
import { generateLevel, grabRadius, type PlacedItem } from '../gameplay/generate';
import { LevelSim, type SimEvent } from '../gameplay/level';

export type SoloConfig =
  | { mode: 'daily'; day: string; ticket: string }
  | { mode: 'puzzle'; index: number }
  | { mode: 'zen'; world: string; tnt: boolean }
  | { mode: 'time-attack' };

type Lang = 'vi' | 'en';
interface Puzzle {
  name: Record<Lang, string>;
  world: string;
  drops: number;
  target: number;
  rule: 'cash' | 'diamonds' | 'no-rock' | 'blast' | 'crown';
  layout: [kind: string, x: number, y: number][];
}

const PUZZLES: Puzzle[] = [
  {
    name: { vi: 'Ba lần định mệnh', en: 'Three Fateful Drops' },
    world: 'meadow', drops: 3, target: 1500, rule: 'cash',
    layout: [
      ['gold-large', 310, 805], ['gold-large', 960, 880], ['gold-large', 1610, 805],
      ['rock-big', 710, 680], ['rock-big', 1210, 680],
      ['gold-medium', 650, 940], ['gold-medium', 1270, 940],
    ],
  },
  {
    name: { vi: 'Thợ săn kim cương', en: 'Diamond Hunter' },
    world: 'ice', drops: 5, target: 2400, rule: 'diamonds',
    layout: [
      ['diamond', 270, 705], ['diamond', 680, 900], ['diamond', 1240, 900], ['diamond', 1650, 705],
      ['gold-giant', 960, 785], ['rock-small', 590, 650], ['rock-small', 1330, 650],
      ['gold-large', 390, 925], ['gold-large', 1530, 925],
    ],
  },
  {
    name: { vi: 'Không chạm đá', en: 'No Rocks' },
    world: 'desert', drops: 4, target: 1500, rule: 'no-rock',
    layout: [
      ['ancient-gold', 500, 865], ['ancient-gold', 1420, 865],
      ['fossil', 960, 610], ['rock-big', 430, 610], ['rock-big', 1490, 610],
      ['gold-medium', 820, 930], ['gold-medium', 1100, 930],
    ],
  },
  {
    name: { vi: 'Kích nổ thông minh', en: 'Smart Blast' },
    world: 'meadow', drops: 2, target: 600, rule: 'blast',
    // The crate is off-axis, in blast range of the boulder but not the diamond.
    layout: [
      ['tnt', 785, 590], ['rock-big', 960, 665], ['diamond', 960, 920],
      ['gold-large', 435, 855], ['gold-large', 1485, 855], ['rock-small', 1190, 590],
    ],
  },
  {
    name: { vi: 'Một phát ăn ngay', en: 'One Shot' },
    world: 'temple', drops: 1, target: 2400, rule: 'crown',
    layout: [
      ['crown', 960, 914], ['rock-big', 815, 620], ['rock-big', 1105, 620],
      ['idol', 450, 750], ['idol', 1470, 750], ['bullion', 690, 925], ['bullion', 1230, 925],
    ],
  },
];

function puzzleAt(index: number): Puzzle {
  const puzzle = PUZZLES[index];
  if (!puzzle) throw new RangeError(`Unknown puzzle: ${index}`);
  return puzzle;
}

export function puzzleName(index: number, lang: Lang): string {
  return puzzleAt(index).name[lang];
}

function puzzleSim(index: number): LevelSim {
  const { layout, world, target } = puzzleAt(index);
  const counts: Record<string, number> = {};
  const items: PlacedItem[] = layout.map(([kind, x, y], i) => {
    const def = itemDef(kind);
    counts[kind] = (counts[kind] ?? 0) + 1;
    return { uid: i + 1, kind, def, x, y, px: x, py: y, r: grabRadius(def), sprite: def.sprites[0], dir: 1, t: 0 };
  });
  return new LevelSim({ id: `puzzle-${index + 1}`, index: index + 1, world, nameKey: 'modes.puzzle', target, time: 0, seed: index + 1, counts }, items);
}

// Use the supplied Vietnam date verbatim. A retry ticket never changes the mine or the bag rolls.
function seedOf(key: string): number {
  let seed = 0;
  for (const char of key) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0;
  return seed;
}

const ZEN_ITEMS: Record<string, Record<string, number>> = {
  meadow: { 'gold-bag': 2, diamond: 3 },
  desert: { 'ancient-gold': 2, 'sun-crystal': 3 },
  ice: { opal: 2, 'diamond-pink': 3 },
  jungle: { emerald: 3, mushroom: 2 },
  ocean: { pearl: 2, chest: 1, 'sea-coin': 2 },
  volcano: { 'hot-gold': 2, ruby: 2, 'diamond-black': 1 },
  temple: { idol: 1, crown: 2, bullion: 2 },
  space: { 'star-shard': 2, amethyst: 2, 'diamond-black': 1 },
  canyon: { 'ancient-gold': 2, 'sun-crystal': 2, fossil: 1 },
  swamp: { emerald: 2, opal: 2, lotus: 1, mushroom: 1 },
  crystal: { opal: 2, amethyst: 2, 'diamond-pink': 2 },
  pirate: { pearl: 2, chest: 2, 'sea-coin': 2 },
  sakura: { 'diamond-pink': 2, emerald: 2, crown: 1, lotus: 1 },
  steampunk: { bullion: 2, 'diamond-black': 2, idol: 1 },
  arctic: { 'diamond-pink': 2, diamond: 2, 'star-shard': 1 },
  atlantis: { crown: 2, pearl: 2, chest: 1, 'sea-coin': 2 },
  sky: { 'sun-crystal': 2, amethyst: 2, 'star-shard': 1, opal: 1 },
  magma: { 'hot-gold': 2, ruby: 2, 'diamond-black': 1 },
  cyber: { 'star-shard': 2, 'diamond-black': 2, bullion: 1 },
  cosmos: { 'star-shard': 2, amethyst: 2, crown: 1, 'diamond-black': 1 },
};

function presetFor(config: Exclude<SoloConfig, { mode: 'puzzle' }>, stage: number): LevelPreset {
  switch (config.mode) {
    case 'daily':
      return {
        id: `daily-${config.day}`, index: 1, world: 'meadow', nameKey: 'modes.daily',
        time: 60, target: 2400, seed: seedOf(config.day), dynamites: 1,
        counts: {
          'gold-giant': 1, 'gold-large': 3, 'gold-medium': 3, 'gold-small': 3, diamond: 4,
          'rock-big': 2, 'rock-small': 3, 'mystery-bag': 2, tnt: 1,
        },
      };
    case 'time-attack':
      return {
        id: `time-attack-${stage}`, index: stage, world: 'jungle', nameKey: 'modes.time-attack',
        time: 180, target: Math.min(3500, 2000 + (stage - 1) * 250), seed: seedOf(`attack-${stage}`),
        counts: {
          'gold-large': 3, 'gold-medium': 4, 'gold-small': 2, diamond: 4, emerald: 2,
          'rock-big': 1, 'rock-small': 3, lotus: 1,
        },
      };
    case 'zen': {
      const { world, tnt } = config;
      const special = ZEN_ITEMS[world];
      if (!special) throw new RangeError(`Unknown world: ${world}`);
      return {
        id: `zen-${world}-${stage}`, index: stage, world, nameKey: 'modes.zen',
        time: 0, target: 0, seed: seedOf(`zen-${world}-${stage}`),
        counts: {
          'gold-large': 2, 'gold-medium': 4, 'gold-small': 3, 'rock-small': 3, ...special,
          [world === 'ocean' || world === 'pirate' || world === 'atlantis' ? 'sea-mine' : 'tnt']: tnt ? 2 : 0,
        },
      };
    }
  }
}

function makeSim(config: SoloConfig, stage: number): LevelSim {
  if (config.mode === 'puzzle') return puzzleSim(config.index);
  const preset = presetFor(config, stage);
  const { items, seed } = generateLevel(preset);
  // Repeatable modes keep the same kinds and exactly one sprite per kind across all mines.
  const placed = config.mode === 'daily' ? items : items.map((item) => ({
    ...item, sprite: item.def.sprites[seedOf(item.kind) % item.def.sprites.length],
  }));
  const sim = new LevelSim({ ...preset, seed }, placed);
  if (config.mode === 'zen') sim.lavaY = null;
  return sim;
}

function comboPercent(n: number): number {
  if (n >= 10) return 200;
  if (n >= 7) return 175;
  if (n >= 5) return 150;
  return n >= 2 ? 100 + (n - 1) * 10 : 100;
}

/** One run owns its clock and score. Only the current mine's quota resets between stages. */
export class SoloRun {
  sim: LevelSim;
  score = 0;
  stage = 1;
  outcome: 'win' | 'lose' | null = null;
  private introLeft: number = TUNING.introTicks;
  private diamonds = 0;
  private blasted = false;
  private warned = false;

  constructor(readonly config: SoloConfig) {
    this.sim = makeSim(config, this.stage);
    this.sim.clockRunning = false;
  }

  get level(): LevelPreset {
    return this.sim.preset;
  }

  get intro(): boolean {
    return this.introLeft > 0;
  }

  press(): SimEvent[] | null {
    return this.intro || this.outcome ? null : this.sim.press();
  }

  dynamite(): SimEvent[] {
    return this.intro || this.outcome ? [] : this.sim.useDynamite();
  }

  step(dt: number): SimEvent[] {
    if (this.outcome) return [];
    const { sim, config } = this;
    const before = sim.money;
    let events = sim.step(dt);
    // A new mine resets LevelSim's warning, but the countdown belongs to the entire run.
    if (config.mode === 'time-attack' && events.some((event) => event.type === 'warn')) {
      if (this.warned) events = events.filter((event) => event.type !== 'warn');
      this.warned = true;
    }
    if (this.intro) {
      if (--this.introLeft === 0) sim.clockRunning = config.mode === 'daily' || config.mode === 'time-attack';
      return events;
    }
    if (config.mode === 'time-attack') {
      for (const e of events) {
        if (e.type !== 'collect') continue;
        const points = Math.round(e.value * comboPercent(e.combo) / 100);
        sim.money += points - e.value;
        e.value = points;
      }
    }
    this.score += sim.money - before;

    switch (config.mode) {
      case 'daily':
        this.outcome = sim.result;
        break;
      case 'puzzle':
        this.checkPuzzle(puzzleAt(config.index), events);
        break;
      case 'time-attack':
        // A quota buys a new mine, not a pass/fail check at the end of the run.
        // A lotus pulled home during overtime can reopen the clock inside LevelSim.step.
        if (sim.result) {
          this.outcome = 'win';
          return events.filter((e) => e.type !== 'end');
        }
        if (sim.money >= this.level.target && !sim.overtime) this.nextMine();
        break;
      case 'zen':
        if (!sim.items.some(({ uid, def }) => !sim.gone.has(uid) && (def.tag === 'gold' || def.tag === 'gem' || def.tag === 'treasure'))) {
          this.nextMine();
        }
        break;
    }
    return events;
  }

  private nextMine(): void {
    const previous = this.sim;
    const next = makeSim(this.config, ++this.stage);
    next.clockRunning = previous.clockRunning;
    next.timeLeft = previous.timeLeft;
    next.combo = previous.combo;
    next.maxCombo = previous.maxCombo;
    this.sim = next;
  }

  private checkPuzzle(puzzle: Puzzle, events: SimEvent[]): void {
    for (const e of events) {
      if (e.type === 'explode' && e.cause === 'tnt') this.blasted = true;
      if (e.type === 'grab' && puzzle.rule === 'no-rock' && e.item.def.tag === 'rock') this.outcome = 'lose';
      if (e.type !== 'collect') continue;
      if (e.item.kind === 'diamond') this.diamonds++;
      switch (puzzle.rule) {
        case 'cash':
        case 'no-rock':
          if (this.score >= puzzle.target) this.outcome = 'win';
          break;
        case 'diamonds':
          if (this.diamonds === 4) this.outcome = 'win';
          break;
        case 'blast':
          if (this.blasted && e.item.kind === 'diamond') this.outcome = 'win';
          break;
        case 'crown':
          if (e.item.kind === 'crown') this.outcome = 'win';
          break;
      }
    }
    // The last release must be allowed to finish its pull (or empty retraction).
    if (!this.outcome && this.sim.grabs >= puzzle.drops && this.sim.state === 'rearm') this.outcome = 'lose';
  }

  goal(lang: Lang): string {
    const vi = lang === 'vi';
    const { config } = this;
    switch (config.mode) {
      case 'daily': return vi ? `Mục tiêu: ${this.level.target}$` : `Target: $${this.level.target}`;
      case 'time-attack': return vi ? `Mỏ ${this.stage}: ${this.sim.money}/${this.level.target}$` : `Mine ${this.stage}: $${this.sim.money}/${this.level.target}`;
      case 'zen': return vi ? `Mỏ ${this.stage} · Không giới hạn` : `Mine ${this.stage} · Unlimited`;
      case 'puzzle': {
        const puzzle = puzzleAt(config.index);
        const left = puzzle.drops - this.sim.grabs;
        const drops = vi ? `${left} lượt` : `${left} drop${left === 1 ? '' : 's'}`;
        const task = {
          cash: vi ? `Kiếm ${puzzle.target}$` : `Earn $${puzzle.target}`,
          diamonds: `${this.diamonds}/4 ${vi ? 'kim cương' : 'diamonds'}`,
          'no-rock': vi ? `${puzzle.target}$, tránh đá` : `$${puzzle.target}, no rocks`,
          blast: this.blasted ? (vi ? 'Kéo kim cương' : 'Grab the diamond') : (vi ? 'Nổ TNT rồi lấy kim cương' : 'TNT then diamond'),
          crown: vi ? 'Kéo vương miện' : 'Grab the crown',
        }[puzzle.rule];
        return `${task} · ${drops}`;
      }
    }
  }
}
