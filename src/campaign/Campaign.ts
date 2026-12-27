import { beginRun, buyItem, canPlay, revive, settleRun, startNewJourney, type Abandon, type BeginResult, type Blocked, type Carried, type PurchaseResult, type ReviveResult, type RunOutcome, type RunTicket, type SettleResult } from './rules';
import type { SaveData, SaveStore } from '../core/settings';

/** Per-tab memory of the open run; survives a reload, never shared between tabs. */
const RUN_KEY = 'dao-vang.run.v1';

function readTicket(): RunTicket | null {
  try {
    const text = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(RUN_KEY) : null;
    if (!text) return null;
    const raw = JSON.parse(text) as Partial<RunTicket>;
    if (typeof raw.runId !== 'string' || typeof raw.levelId !== 'string') return null;
    return { runId: raw.runId, levelId: raw.levelId, launched: raw.launched === true, carried: { ...({} as Carried), ...(raw.carried ?? {}) } };
  } catch {
    return null;
  }
}

function writeTicket(ticket: RunTicket): void {
  try {
    sessionStorage?.setItem(RUN_KEY, JSON.stringify(ticket));
  } catch {
    // Without session storage the run is only tracked in memory.
  }
}

function clearTicket(): void {
  try {
    sessionStorage?.removeItem(RUN_KEY);
  } catch {
    // Nothing to clear.
  }
}

/**
 * The campaign as the game uses it: a thin, storage-aware front of the pure rules.
 * Every change is one transaction that commits before it is reported.
 */
export class Campaign {
  private ticket: RunTicket | null = null;
  /** Active items still unused, as the level last reported them (for an abrupt page hide). */
  private leftover: Carried | null = null;

  constructor(private readonly store: SaveStore) {
    // Nothing can be awaited when the page goes away: settle the open run on the spot.
    store.beforeHide = () => {
      if (this.ticket) this.emergencyAbandon(this.leftover ?? this.ticket.carried);
    };
  }

  get data(): SaveData {
    return this.store.data;
  }

  /** The run this tab has open, if any. */
  get openRun(): RunTicket | null {
    return this.ticket;
  }

  /** At boot: a run this tab left open (reload, crash) was abandoned. Settle it exactly once. */
  async recover(): Promise<SettleResult | null> {
    const ticket = readTicket();
    if (!ticket) return null;
    this.ticket = ticket;
    return this.settle({ abandon: true, left: ticket.carried });
  }

  canPlay(levelId: string): Blocked | null {
    return canPlay(this.store.data, levelId);
  }

  /** Start a level attempt. Refused levels never open; a storage failure starts an unrecorded run. */
  async begin(levelId: string): Promise<BeginResult | { ok: false; reason: 'storage' }> {
    if (this.ticket) await this.settle({ abandon: true, left: this.leftover ?? this.ticket.carried });
    this.leftover = null;
    const result = await this.store.transact((data) => beginRun(data, levelId));
    if (!result) return { ok: false, reason: 'storage' };
    if (!result.ok) return result;
    this.ticket = result.ticket;
    this.leftover = { ...result.ticket.carried };
    writeTicket(result.ticket);
    return result;
  }

  /** The player released the claw: from now on leaving costs a life. */
  markLaunched(): void {
    if (!this.ticket || !this.ticket.runId || this.ticket.launched) return;
    this.ticket.launched = true;
    writeTicket(this.ticket);
  }

  /** The level reports what is left in its pockets, so a page hide can put it back exactly. */
  noteLeftover(left: Carried): void {
    if (this.ticket) this.leftover = { ...left };
  }

  /** Close the open run (level end, quit, restart). Safe to call again: the second call is ignored. */
  async settle(outcome: RunOutcome | Abandon): Promise<SettleResult> {
    const ticket = this.ticket;
    if (!ticket) return { kind: 'ignored' };
    this.ticket = null;
    this.leftover = null;
    const result = await this.store.transact((data) => settleRun(data, ticket, outcome));
    clearTicket();
    return result ?? { kind: 'failed' };
  }

  /** Page hide: nothing can be awaited, so settle the open run on the spot. */
  emergencyAbandon(left: Carried): void {
    const ticket = this.ticket;
    if (!ticket) return;
    const result = this.store.transactSync((data) => settleRun(data, ticket, { abandon: true, left }));
    if (result) {
      this.ticket = null;
      this.leftover = null;
      clearTicket();
    }
  }

  async buy(itemId: string): Promise<PurchaseResult | { ok: false; reason: 'storage' }> {
    const result = await this.store.transact((data) => buyItem(data, itemId, this.ticket !== null));
    return result ?? { ok: false, reason: 'storage' };
  }

  async useRevival(): Promise<ReviveResult | { ok: false; reason: 'storage' }> {
    const result = await this.store.transact((data) => revive(data));
    return result ?? { ok: false, reason: 'storage' };
  }

  async newJourney(): Promise<ReturnType<typeof startNewJourney> | null> {
    return this.store.transact((data) => startNewJourney(data));
  }
}
