import assert from 'node:assert/strict';
import { beginRun, buyItem, campaignSummary, EMPTY_CARRIED, settleRun } from '../src/campaign/rules';
import { CAMPAIGN_LEVELS } from '../src/config/levels';
import { ECONOMY, shopItem } from '../src/config/shop';
import { sanitizeSave } from '../src/core/settings';
import { playBot } from './bots';

const price = shopItem('strength').price + shopItem('hourglass').price;

/** Keep the same input seed on wins, advance on losses. No revivals or restarts. */
function journey(initialSeed: number, useShop: boolean) {
  const data = sanitizeSave(null);
  let seed = initialSeed;
  let spent = 0;
  for (const level of CAMPAIGN_LEVELS) {
    while (data.campaign.lives > 0) {
      const withItems = useShop && data.campaign.wallet >= price;
      if (withItems) {
        assert.ok(buyItem(data, 'strength').ok && buyItem(data, 'hourglass').ok);
        spent += price;
      }
      const start = beginRun(data, level.id);
      assert.ok(start.ok);
      start.ticket.launched = true;
      const { sim } = playBot(level, 'aimed', withItems, seed);
      assert.ok(sim.result);
      const report = settleRun(data, start.ticket, {
        result: sim.result, stars: sim.stars, money: sim.money, left: { ...EMPTY_CARRIED, hourglass: sim.hourglass },
      });
      assert.equal(report.kind, sim.result);
      if (sim.result === 'win') break;
      seed++;
    }
    if (!data.campaign.lives) break;
  }
  const { complete, cleared, stars, bestMoney } = campaignSummary(data);
  assert.equal(data.campaign.wallet, ECONOMY.startingPurse + bestMoney - spent);
  return { complete, cleared, stars, lives: data.campaign.lives };
}

for (const useShop of [false, true]) {
  const samples = Array.from({ length: 250 }, (_, i) => journey(i + 1, useShop));
  const median = (key: 'cleared' | 'stars') => {
    const values = samples.map((s) => s[key]).sort((a, b) => a - b);
    const mid = values.length / 2;
    return (values[mid - 1] + values[mid]) / 2;
  };
  const lives = Array.from({ length: ECONOMY.maxLives + 1 }, (_, i) => samples.filter((s) => s.lives === i).length);
  console.log({ useShop, runs: samples.length, wins: samples.filter((s) => s.complete).length, lives,
    medianCleared: median('cleared'), medianStars: median('stars') });
}
