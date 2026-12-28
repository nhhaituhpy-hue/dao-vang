import { findLevel } from '../config/levels';
import { beginRun, buyItem, canPlay, EMPTY_CARRIED, remaining, revive, runCounts, runFeats, settleRun, startNewJourney, transactionId, type Abandon, type BeginResult, type Blocked, type Carried, type PurchaseResult, type ReviveResult, type RunOutcome, type RunTicket, type SettleResult } from './rules';
import type { SaveData, SaveStore } from '../core/settings';

const activityLock = (id: string) => `dao-vang.active.${id}`;
const RUN_KEY = 'dao-vang.run.v1';
const STORAGE_FAILURE = { ok: false, reason: 'storage' } as const;
type Outcome = RunOutcome | Abandon;
interface Checkpoint extends RunTicket {
  left: Carried;
  pending?: Outcome;
}

function readTicket(): Checkpoint | null {
  try {
    const text = sessionStorage.getItem(RUN_KEY);
    if (!text) return null;
    const raw = JSON.parse(text) as Partial<Checkpoint>;
    if (typeof raw.runId !== 'string' || !/^run-[a-z0-9-]{1,56}$/.test(raw.runId) || typeof raw.levelId !== 'string') return null;
    const level = findLevel(raw.levelId);
    if (!level || level.hidden || !raw.carried) return null;
    const carried = remaining(raw.carried, raw.carried);
    const left = remaining(carried, raw.left ?? carried);
    const ticket: Checkpoint = { runId: raw.runId, levelId: level.id, launched: raw.launched === true, carried, left };
    const pending = raw.pending;
    if (pending && typeof pending === 'object') {
      if ('abandon' in pending) ticket.pending = { abandon: true, left };
      else if ((pending.result === 'win' || pending.result === 'lose') && Number.isFinite(pending.money) && pending.money >= 0 &&
        pending.money <= 99_999_999 && Number.isInteger(pending.stars) && pending.stars >= 0 && pending.stars <= 3) {
        ticket.pending = { result: pending.result, money: pending.money, stars: pending.stars, left,
          feats: runFeats(pending.feats), counts: runCounts(pending.counts, level) };
      }
    }
    return ticket;
  } catch {
    return null;
  }
}

function checkpoint(ticket: Checkpoint): boolean {
  try {
    // Non-browser callers may supply a private in-memory SaveStore without a tab.
    if (typeof window === 'undefined' && typeof sessionStorage === 'undefined') return true;
    sessionStorage.setItem(RUN_KEY, JSON.stringify(ticket));
    return true;
  } catch {
    return false;
  }
}

function clearTicket(runId: string): void {
  try {
    if (readTicket()?.runId === runId) sessionStorage.removeItem(RUN_KEY);
  } catch {
    // A leftover checkpoint cannot settle without a matching open reservation.
  }
}

/** Tab-local checkpoint and durable, cross-tab campaign operations. */
export class Campaign {
  private ticket: Checkpoint | null = null;
  private starting = false;
  private closing: Promise<SettleResult> | null = null;
  private buying = false;
  private releaseActivity?: () => void;

  /** This lock lives only as long as the tab/run. It never holds up a wallet transaction. */
  private markActive(id: string): void {
    if (typeof window === 'undefined' || !window.navigator.locks?.query) return;
    const alive = new Promise<void>((resolve) => { this.releaseActivity = resolve; });
    void window.navigator.locks.request(activityLock(id), () => alive).catch(() => undefined);
  }

  /** Do not infer abandonment from a missing sessionStorage value in a different tab. */
  async interruptedRun(): Promise<string | null> {
    if (this.starting || this.closing || this.ticket || !window.navigator.locks?.query) return null;
    const state = await window.navigator.locks.query().catch(() => null);
    if (!state) return null;
    const active = new Set([...(state.held ?? []), ...(state.pending ?? [])].map((lock) => lock.name));
    return Object.keys(this.data.campaign.runs).find((id) => !active.has(activityLock(id))) ?? null;
  }

  /** Only after the player confirms: a lost checkpoint cannot prove any unused active items. */
  async abandonInterrupted(id: string): Promise<boolean> {
    if (this.ticket || this.starting || this.closing || !window.navigator.locks?.query) return false;
    return window.navigator.locks.request(activityLock(id), { ifAvailable: true }, async (lock) => {
      if (!lock) return false;
      return await this.store.transact((data) => {
        if (!Object.hasOwn(data.campaign.runs, id)) return false;
        const ticket = { runId: id, levelId: data.campaign.runs[id].levelId, launched: true, carried: EMPTY_CARRIED };
        return settleRun(data, ticket, { abandon: true, left: EMPTY_CARRIED }).kind === 'abandon';
      }) === true;
    }).catch(() => false);
  }

  constructor(private readonly store: SaveStore) {
    store.beforeHide = () => {
      if (this.ticket) this.emergencyAbandon(this.ticket.left);
    };
  }

  get data(): SaveData {
    return this.store.data;
  }

  get openRun(): RunTicket | null {
    return this.ticket;
  }

  /** Retry the original terminal outcome, or abandon only if the level was still in play. */
  async recover(): Promise<SettleResult | null> {
    if (this.closing) return this.closing;
    this.ticket ??= readTicket();
    if (!this.ticket) return null;
    return this.settle(this.ticket.pending ?? { abandon: true, left: this.ticket.left });
  }

  canPlay(levelId: string): Blocked | null {
    return canPlay(this.store.data, levelId);
  }

  async begin(levelId: string, id?: string): Promise<BeginResult | typeof STORAGE_FAILURE> {
    if (findLevel(levelId)?.hidden) return beginRun(this.data, levelId);
    if (this.starting) return STORAGE_FAILURE;
    this.starting = true;
    const journey = this.data.campaign.journeys;
    let staged: Checkpoint | undefined;
    try {
      if (this.ticket) {
        if (!this.ticket.pending && !this.closing) return STORAGE_FAILURE;
        if ((await this.recover())?.kind === 'failed') return STORAGE_FAILURE;
      }
      const result = await this.store.transact((data) => {
        if (journey !== data.campaign.journeys) return null;
        const begun = beginRun(data, levelId, id);
        if (begun.ok) {
          // Stage before localStorage commit: even a reload immediately after the write has a ticket.
          staged = { ...begun.ticket, left: { ...begun.ticket.carried } };
          if (!checkpoint(staged)) throw new Error('Could not persist the run ticket');
          this.markActive(staged.runId);
        }
        return begun;
      });
      if (!result && staged) {
        this.releaseActivity?.();
        this.releaseActivity = undefined;
        clearTicket(staged.runId);
      }
      if (result?.ok && staged) this.ticket = staged;
      return result ?? STORAGE_FAILURE;
    } finally {
      this.starting = false;
    }
  }

  markLaunched(): void {
    if (!this.ticket || this.ticket.launched || this.ticket.pending) return;
    this.ticket.launched = true;
    checkpoint(this.ticket);
  }

  noteLeftover(left: Carried): void {
    const ticket = this.ticket;
    if (!ticket || ticket.pending) return;
    const next = remaining(ticket.left, left);
    if ((Object.keys(next) as (keyof Carried)[]).every((key) => ticket.left[key] === next[key])) return;
    ticket.left = next;
    checkpoint(ticket);
  }

  /** The first terminal outcome wins. Never replace a pending win with a pagehide abandonment. */
  async settle(outcome: Outcome): Promise<SettleResult> {
    const ticket = this.ticket;
    if (!ticket || this.closing) return { kind: 'ignored' };
    if (!ticket.pending) {
      ticket.left = remaining(ticket.left, outcome.left);
      ticket.pending = 'abandon' in outcome ? { abandon: true, left: ticket.left } :
        { ...outcome, left: ticket.left, feats: runFeats(outcome.feats), counts: runCounts(outcome.counts, findLevel(ticket.levelId)) };
    }
    checkpoint(ticket);
    const pending = ticket.pending;
    this.closing = this.store.transact((data) => settleRun(data, ticket, pending)).then((result): SettleResult => {
      if (!result) return { kind: 'failed' };
      clearTicket(ticket.runId);
      this.releaseActivity?.();
      this.releaseActivity = undefined;
      this.ticket = null;
      return result;
    }).finally(() => { this.closing = null; });
    return this.closing;
  }

  /** Checkpoint synchronously. If the browser suspends the lock request, boot will retry it. */
  emergencyAbandon(left: Carried): void {
    if (this.ticket && !this.closing) void this.settle({ abandon: true, left });
  }

  async buy(itemId: string, id = transactionId(this.data, 'buy')): Promise<PurchaseResult | typeof STORAGE_FAILURE> {
    if (this.buying || this.starting || this.ticket?.pending) return STORAGE_FAILURE;
    this.buying = true;
    try {
      const result = await this.store.transact((data) => buyItem(data, itemId, !!this.ticket, id));
      return result ?? STORAGE_FAILURE;
    } finally {
      this.buying = false;
    }
  }

  async useRevival(id = transactionId(this.data, 'revive')): Promise<ReviveResult | typeof STORAGE_FAILURE> {
    if (this.ticket || this.starting) return STORAGE_FAILURE;
    const result = await this.store.transact((data) => revive(data, id));
    return result ?? STORAGE_FAILURE;
  }

  async newJourney(id = transactionId(this.data, 'reset')): Promise<ReturnType<typeof startNewJourney> | null> {
    if (this.ticket || this.starting) return null;
    return this.store.transact((data) => {
      if (data.campaign.lives !== 0 || id !== transactionId(data, 'reset')) return null;
      return startNewJourney(data, id);
    });
  }
}
