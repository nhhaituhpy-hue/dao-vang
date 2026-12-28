import { CAMPAIGN_LEVELS, levelCode, worldLevels } from '../src/config/levels';
import { exposedValue, generateLevel } from '../src/gameplay/generate';
import { playBot } from './bots';

// npm run balance -- desert (node -e puts the first argument at argv[1]).
const world = process.argv[1];
const levels = world ? worldLevels(world) : CAMPAIGN_LEVELS;
if (!levels.length) throw new Error(`No campaign levels for world: ${world}`);
const runs = 250;
console.log('| Màn | Seed | Mục tiêu | Ngắm thẳng | Cách chơi | Đồ | Lượt | Chuỗi bấm khác nhau | Thắng | 0 / 1 / 2 / 3 sao | Trung vị ($) |');
console.log('|---|---:|---:|---:|---|---|---:|---:|---:|---:|---:|');
for (const level of levels) {
  const { seed, items } = generateLevel(level, level.seed, 1);
  const open = exposedValue(items);
  for (const mode of ['random', 'aimed'] as const) {
    for (const withItems of [false, true]) {
      const stars = [0, 0, 0, 0];
      const scores: number[] = [];
      const timings = new Set<string>();
      let wins = 0;
      for (let inputSeed = 1; inputSeed <= runs; inputSeed++) {
        const { sim, presses } = playBot(level, mode, withItems, inputSeed);
        if (sim.result === 'win') wins++;
        stars[sim.stars]++;
        scores.push(sim.money);
        timings.add(presses.join(','));
      }
      if (timings.size !== runs) throw new Error(`${level.id} / ${mode}: duplicate input sequences`);
      scores.sort((a, b) => a - b);
      const median = (scores[Math.floor((runs - 1) / 2)] + scores[Math.floor(runs / 2)]) / 2;
      const row = [
        levelCode(level), seed, level.target, open,
        mode === 'random' ? 'Ngẫu nhiên' : 'Có ngắm', withItems ? 'Có' : 'Không',
        runs, timings.size, `${(100 * wins / runs).toFixed(1)}%`, stars.join(' / '), median,
      ];
      console.log(`| ${row.join(' | ')} |`);
    }
  }
}
