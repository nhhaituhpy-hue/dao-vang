import { findLevel, SAMPLE_LEVEL } from '../config/levels';
import { vietnamDay } from '../modes/records';
import { matchesSaveShape, sanitizeSave, SAVE_VERSION, validScore, type SaveData, type SaveStore } from '../core/settings';

const MAX_BYTES = 256 * 1024;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** The display copy is not authority to commit. Bind the original snapshot to this object and tab. */
export interface ImportPreview {
  readonly data: SaveData;
}
const pending = new WeakMap<ImportPreview, { store: SaveStore; stamp: string; data: SaveData }>();

/** Local recovery is deliberately tolerant; a replacement file must instead be a complete save.
 * Fill only fields omitted by known older writers, then require an exact sanitized round trip. */
export function parseSaveFile(text: string): SaveData | null {
  if (typeof text !== 'string' || text.length > MAX_BYTES || new TextEncoder().encode(text).length > MAX_BYTES) return null;
  try {
    const raw: unknown = JSON.parse(text);
    if (!object(raw) || (raw.version !== 1 && raw.version !== SAVE_VERSION) || !object(raw.settings) ||
      !object(raw.levels) || !object(raw.stats) || typeof raw.tutorialDone !== 'boolean') return null;
    const legacy = raw.version === 1;
    if (legacy && (raw.campaign !== undefined || raw.arcade !== undefined)) return null;
    const clean = sanitizeSave(raw);
    if (legacy) {
      raw.version = SAVE_VERSION;
      raw.campaign = clean.campaign;
    }
    const c = raw.campaign;
    if (!object(c) || clean.campaign.journeys === Number.MAX_SAFE_INTEGER) return null;
    if (c.runs === undefined && c.revision === undefined) Object.assign(c, { runs: {}, revision: 0 });
    if (!object(c.runs) || Object.keys(c.runs).length || clean.campaign.journal.some((id) => !/^[a-z0-9-]{1,64}$/.test(id))) return null;
    if (raw.arcade === undefined) raw.arcade = clean.arcade;
    if (!object(raw.arcade)) return null;
    if (raw.arcade.profile === undefined) raw.arcade.profile = clean.arcade.profile;
    for (const [key, n] of Object.entries(clean.stats)) {
      if (n > Number.MAX_SAFE_INTEGER || (key !== 'playSeconds' && !Number.isSafeInteger(n))) return null;
    }
    for (const [id, value] of Object.entries(raw.levels)) {
      // Older saves may retain an inert practice result. It is not a playable preset in public builds.
      const archived = id === `${SAMPLE_LEVEL.world}-demo`;
      if ((!archived && !findLevel(id)) || !object(value)) return null;
      const level = clean.levels[id];
      if (legacy && value.rewarded !== undefined) return null;
      if (value.rewarded === undefined) value.rewarded = level.rewarded;
      if (!validScore(level.bestMoney) || !Number.isSafeInteger(level.bestStars) || !Number.isSafeInteger(level.plays) ||
        !Number.isSafeInteger(level.wins) || level.wins > level.plays || (!level.wins && level.bestStars) ||
        level.rewarded !== (level.wins ? level.bestMoney : 0)) return null;
    }
    // JSON omits optional settings on pre-traditional saves. Reject unknown keys, invalid types,
    // clamping, dropped inventory/records, prototype keys, and malformed date or ticket fields.
    return matchesSaveShape(raw, JSON.parse(JSON.stringify(clean))) ? clean : null;
  } catch {
    return null;
  }
}

/** Close every attempt in the portable copy, without disturbing a game running in another tab. */
export function exportSave(store: SaveStore): Promise<string | null> {
  return store.transfer((current) => {
    current.arcade.tickets.fill(null);
    const text = JSON.stringify(current);
    return parseSaveFile(text) ? { result: text } : null;
  });
}

function replacement(incoming: SaveData, current: SaveData): SaveData | null {
  // Revisions are local concurrency tokens, not transferable progress. A new generation also
  // invalidates queued flushes and transactions that don't carry a campaign quote.
  incoming.campaign.revision = current.campaign.revision + 1;
  incoming.arcade.revision = current.arcade.revision + 1;
  if (!Number.isSafeInteger(incoming.campaign.revision) || !Number.isSafeInteger(incoming.arcade.revision)) return null;
  incoming.campaign.journal = [];
  const old = current.arcade;
  const board = incoming.arcade;
  // Day is a high-water mark (including clock rollback). Never add attempts or import live IDs.
  if (old.day > board.day || (old.day === board.day && old.tickets.length > board.tickets.length)) {
    board.day = old.day;
    board.tickets = Array(old.tickets.length).fill(null);
  } else {
    board.tickets.fill(null);
  }
  return incoming;
}

export async function previewSave(text: string, store: SaveStore): Promise<ImportPreview | null> {
  const incoming = parseSaveFile(text);
  // Allow minor cross-device clock skew across midnight UTC+7, while still rejecting forged future dates.
  const MAX_CLOCK_SKEW_MS = 30 * 60_000;
  if (!incoming || incoming.arcade.day > vietnamDay(Date.now() + MAX_CLOCK_SKEW_MS)) return null;
  return store.transfer((current, stamp) => {
    // Refuse to overwrite a save we could not recover from its archived JSON.
    if (!parseSaveFile(JSON.stringify(current))) return null;
    const data = replacement(incoming, current);
    if (!data) return null;
    const preview: ImportPreview = { data: structuredClone(data) };
    pending.set(preview, { store, stamp, data });
    return { result: preview };
  });
}

/** Call only after explicit confirmation. A failed or stale preview must be opened again. */
export async function importSave(store: SaveStore, preview: ImportPreview): Promise<boolean> {
  const prepared = pending.get(preview);
  if (!prepared || prepared.store !== store) return false;
  pending.delete(preview);
  return await store.transfer((_, stamp) => {
    if (prepared.stamp !== stamp || !matchesSaveShape(preview.data, prepared.data)) return null;
    return { result: true, replacement: prepared.data };
  }) === true;
}
