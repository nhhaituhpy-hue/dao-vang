import { GOLD_KINDS, ITEMS, type ItemDef } from '../config/items';
import type { PlacedItem } from '../gameplay/generate';
import type { SimEvent } from '../gameplay/level';

/** One mine only: uids are reused on the next attempt. Nothing here writes the save. */
export class RunDiscovery {
  readonly counts: Record<string, number> = {};
  private readonly seen = new Set<number>();

  observe(events: readonly SimEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'collect':
        case 'mystery':
        case 'snag':
          this.count(event.item);
          break;
        case 'explode':
          // A mining bomb emits its own debris, then a TNT event for each chain it starts.
          if (event.cause === 'tnt') {
            for (const item of event.items) if (item.def.tag === 'tnt') this.count(item);
          }
          break;
      }
    }
  }

  private count({ uid, kind }: PlacedItem): void {
    if (this.seen.has(uid)) return;
    this.seen.add(uid);
    this.counts[kind] = (this.counts[kind] ?? 0) + 1;
  }
}

/** Rank only collected gold, by physical size after weight, never by a buffed payout. */
export function largestGold(counts: Record<string, number>): string {
  let best: ItemDef | undefined;
  for (const kind of GOLD_KINDS) {
    if (!(counts[kind] > 0)) continue;
    const gold = ITEMS[kind];
    if (!best || (gold.weight - best.weight || gold.size - best.size || gold.value - best.value) > 0) best = gold;
  }
  return best?.id ?? '';
}
