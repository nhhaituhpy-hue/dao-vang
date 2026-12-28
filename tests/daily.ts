import assert from 'node:assert/strict';
import { TUNING } from '../src/config/tuning';
import { firstHit } from '../src/gameplay/generate';
import { beginDaily, finishDaily, vietnamDay } from '../src/modes/records';
import { SoloRun } from '../src/modes/solo';
import { sanitizeSave } from '../src/core/settings';

// Reachability check, not a prediction of human success. Try a finer aim on retries.
const data = sanitizeSave(null);
const wins = [0, 0, 0];
const seeds = new Set<number>();
const end = Date.UTC(2036, 0, 1);
for (let now = Date.UTC(2026, 0, 1); now < end; now += 86_400_000) {
  const day = vietnamDay(now);
  let cleared = false;
  for (const [attempt, interval] of [4, 2, 1].entries()) {
    const ticket = beginDaily(data, day);
    assert.ok(ticket, day);
    const run = new SoloRun({ mode: 'daily', day, ticket });
    if (!attempt) {
      assert.ok(!seeds.has(run.level.seed), `Repeated seed: ${day}`);
      seeds.add(run.level.seed);
    }
    for (let tick = 0; !run.outcome && tick < 5000; tick++) {
      const sim = run.sim;
      if (!run.intro && sim.state === 'swing' && sim.money < run.level.target && tick % interval === 0) {
        const item = firstHit(sim.items.filter((it) => !sim.gone.has(it.uid)), sim.angleDeg);
        if (item && (item.def.tag === 'gold' || item.def.tag === 'gem')) run.press();
      }
      run.step(TUNING.simStep);
    }
    assert.ok(run.outcome, `Run did not finish: ${day}`);
    cleared = run.outcome === 'win';
    assert.ok(finishDaily(data, day, ticket, run.score, cleared), day);
    if (cleared) {
      wins[attempt]++;
      break;
    }
  }
  assert.ok(cleared, `No clear in three attempts: ${day}`);
}
assert.equal(data.arcade.bestStreak, seeds.size);
console.log({ uniqueDays: seeds.size, winsByAttempt: wins, bestStreak: data.arcade.bestStreak });
