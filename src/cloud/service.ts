import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type Auth, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { Emitter } from '../core/events';
import type { SaveData, SaveStore } from '../core/settings';
import { vietnamDay } from '../modes/records';
import { exportSave, importSave, previewSave } from '../profile/transfer';
import { getFirebaseAuth, getFirebaseDb, handleFirestoreError, OperationType } from './firebase';
import {
  buildCampaignEntry,
  buildDailyEntry,
  buildTimeAttackEntry,
  buildUserSaveDoc,
  decideInitialSync,
  NICKNAME_MAX,
  progressFingerprint,
  sanitizeDisplayName,
  timestampToMs,
  validateNickname,
  type CampaignLeaderboardEntry,
  type DailyLeaderboardEntry,
  type TimeAttackLeaderboardEntry,
  type UserSaveDoc,
} from './logic';

export type AuthStatus = 'guest' | 'signing-in' | 'signed-in' | 'error';
export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'conflict' | 'offline' | 'error';
export type LeaderboardKind = 'campaign' | 'daily' | 'time-attack';

export interface CloudUser {
  uid: string;
  displayName: string;
  email: string | null;
}

export interface CloudConflict {
  cloud: UserSaveDoc;
  cloudSave: SaveData;
}

export interface CloudState {
  supported: boolean;
  status: AuthStatus;
  syncStatus: SyncStatus;
  user: CloudUser | null;
  lastSyncedAt: number | null;
  cloudRevision: number;
  conflict: CloudConflict | null;
  error: string | null;
  popupFallback: boolean;
}

export interface LeaderboardRow {
  uid: string;
  displayName: string;
  skin: string;
  primary: number;
  secondary?: number;
  extra?: number;
  updatedAt: number;
}

interface SyncedHighs {
  campaignRank: number;
  campaignStars: number;
  campaignCleared: number;
  campaignBestMoney: number;
  timeAttack: number;
  dailyDay: string;
  dailyScore: number;
  dailyStreak: number;
}

const EMPTY_HIGHS: SyncedHighs = {
  campaignRank: 0,
  campaignStars: 0,
  campaignCleared: 0,
  campaignBestMoney: 0,
  timeAttack: 0,
  dailyDay: '',
  dailyScore: 0,
  dailyStreak: 0,
};

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain',
]);

const GUEST_NAME_KEY = 'dao-vang.guest-name';
const NICKNAME_PREFIX = 'dao-vang.nickname.';
const SIGNED_IN_KEY = 'dao-vang.cloud.signed-in';
const isBrowser = typeof window !== 'undefined' && typeof navigator !== 'undefined';

function readStorage(key: string): string | null {
  if (!isBrowser) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  if (!isBrowser) return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or private-mode errors for display preferences.
  }
}

function removeStorage(key: string): void {
  if (!isBrowser) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore private-mode errors.
  }
}

async function hasPersistedAuthHint(): Promise<boolean> {
  if (!isBrowser) return false;
  if (readStorage(SIGNED_IN_KEY) === '1') return true;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith(NICKNAME_PREFIX) || k.startsWith('firebase:authUser:'))) return true;
    }
  } catch {
    // Ignore storage access errors.
  }
  try {
    if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
      const dbs = await indexedDB.databases();
      if (dbs.some((db) => db.name === 'firebaseLocalStorageDb')) return true;
    }
  } catch {
    // Ignore unsupported indexedDB.databases() errors.
  }
  return false;
}

export function getGuestName(): string {
  return sanitizeDisplayName(readStorage(GUEST_NAME_KEY), NICKNAME_MAX);
}

export function setGuestName(raw: string): { ok: true; value: string } | { ok: false; reason: 'short' | 'long' | 'invalid' } {
  const checked = validateNickname(raw);
  if (checked.ok) writeStorage(GUEST_NAME_KEY, checked.value);
  return checked;
}

function authErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code: unknown }).code === 'string') {
    return (error as { code: string }).code;
  }
  return '';
}

function isPermissionError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied');
}

/**
 * Coordinates Google Sign-In, atomic Firestore save sync, custom nicknames and global leaderboards.
 * Keeps localStorage + Web Locks as the synchronous gameplay source of truth so offline play
 * and 60/120fps gameplay never block on the network. Firestore is only instantiated after auth.
 */
export class CloudService {
  readonly changed = new Emitter<{ change: CloudState }>();
  readonly state: CloudState = {
    supported: isBrowser,
    status: 'guest',
    syncStatus: 'idle',
    user: null,
    lastSyncedAt: null,
    cloudRevision: 0,
    conflict: null,
    error: null,
    popupFallback: false,
  };

  private store: SaveStore | null = null;
  private started = false;
  private pushTimer: number | null = null;
  private lastPushedFingerprint = '';
  private pushing = false;
  private syncedHighs: SyncedHighs = { ...EMPTY_HIGHS };
  private unsubAuth: (() => void) | null = null;
  private unsubSave: (() => void) | null = null;

  private ensureAuth(): Auth | null {
    try {
      const auth = getFirebaseAuth();
      if (!this.unsubAuth) {
        this.unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
          void this.onAuthUser(firebaseUser);
        });
      }
      return auth;
    } catch (error) {
      this.state.supported = false;
      this.state.error = error instanceof Error ? error.message : String(error);
      this.emit();
      return null;
    }
  }

  start(store: SaveStore): void {
    if (!this.state.supported || this.started) return;
    this.started = true;
    this.store = store;

    void hasPersistedAuthHint().then((hasSession) => {
      if (hasSession && this.started) this.ensureAuth();
    });

    this.unsubSave = store.changed.on('change', () => {
      if (this.state.status === 'signed-in' && !this.state.conflict) {
        this.schedulePush();
      }
    });

    window.addEventListener('online', () => {
      if (this.state.status === 'signed-in' && this.state.syncStatus === 'offline') {
        void this.syncNow();
      }
    });
  }

  dispose(): void {
    if (this.pushTimer !== null) {
      window.clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }
    this.unsubAuth?.();
    this.unsubSave?.();
    this.unsubAuth = null;
    this.unsubSave = null;
    this.started = false;
  }

  private emit(): void {
    this.changed.emit('change', { ...this.state });
  }

  /** Sign in with Google via popup only (normalizes 127.0.0.1 -> localhost per Firebase Auth rules). */
  async signIn(): Promise<boolean> {
    if (!this.state.supported) return false;
    if (isBrowser && window.location.hostname === '127.0.0.1') {
      const standaloneUrl = new URL(window.location.href);
      standaloneUrl.hostname = 'localhost';
      window.location.replace(standaloneUrl.toString());
      return false;
    }
    if (isBrowser && window.self !== window.top) {
      this.state.popupFallback = true;
      this.state.error = 'popup-blocked';
      this.emit();
      return false;
    }
    if (isBrowser && !navigator.onLine) {
      this.state.syncStatus = 'offline';
      this.state.error = 'offline';
      this.emit();
      return false;
    }

    this.state.status = 'signing-in';
    this.state.error = null;
    this.state.popupFallback = false;
    this.emit();

    const auth = this.ensureAuth();
    if (!auth) return false;

    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
      return true;
    } catch (error) {
      const code = authErrorCode(error);
      this.state.status = this.state.user ? 'signed-in' : 'guest';
      if (POPUP_FALLBACK_CODES.has(code)) {
        this.state.popupFallback = true;
        this.state.error = code;
      } else {
        this.state.error = code || (error instanceof Error ? error.message : String(error));
      }
      this.emit();
      return false;
    }
  }

  async signOut(): Promise<void> {
    if (!this.state.supported) return;
    if (this.pushTimer !== null) {
      window.clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }
    removeStorage(SIGNED_IN_KEY);
    if (this.unsubAuth) {
      try {
        await signOut(getFirebaseAuth());
      } catch (error) {
        this.state.error = error instanceof Error ? error.message : String(error);
      }
    }
    this.resetSignedOut();
  }

  private resetSignedOut(): void {
    this.state.user = null;
    this.state.status = 'guest';
    this.state.syncStatus = 'idle';
    this.state.conflict = null;
    this.state.lastSyncedAt = null;
    this.state.cloudRevision = 0;
    this.lastPushedFingerprint = '';
    this.syncedHighs = { ...EMPTY_HIGHS };
    this.emit();
  }

  private async onAuthUser(firebaseUser: User | null): Promise<void> {
    if (!firebaseUser) {
      removeStorage(SIGNED_IN_KEY);
      this.resetSignedOut();
      return;
    }

    writeStorage(SIGNED_IN_KEY, '1');
    const cachedNick = readStorage(`${NICKNAME_PREFIX}${firebaseUser.uid}`);
    const fallbackName = sanitizeDisplayName(firebaseUser.displayName, NICKNAME_MAX);
    this.state.user = {
      uid: firebaseUser.uid,
      displayName: cachedNick ? sanitizeDisplayName(cachedNick, NICKNAME_MAX) : fallbackName,
      email: firebaseUser.email ?? null,
    };
    this.state.status = 'signed-in';
    this.state.error = null;
    this.state.popupFallback = false;
    this.emit();

    await this.syncNow();
  }

  private schedulePush(): void {
    if (!isBrowser || this.state.status !== 'signed-in' || this.state.conflict) return;
    if (this.pushTimer !== null) window.clearTimeout(this.pushTimer);
    this.pushTimer = window.setTimeout(() => {
      this.pushTimer = null;
      void this.pushIfClean();
    }, 2200);
  }

  private async readCloudSave(uid: string): Promise<UserSaveDoc | null> {
    const db = getFirebaseDb();
    const path = `users/${uid}`;
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (!snap.exists()) return null;
      return snap.data() as UserSaveDoc;
    } catch (error) {
      if (isPermissionError(error)) handleFirestoreError(error, OperationType.GET, path);
      throw error;
    }
  }

  private async loadSyncedHighs(uid: string): Promise<void> {
    const db = getFirebaseDb();
    const today = vietnamDay();
    const [campSnap, taSnap, dailySnap] = await Promise.all([
      getDoc(doc(db, 'leaderboard_campaign', uid)).catch(() => null),
      getDoc(doc(db, 'leaderboard_time_attack', uid)).catch(() => null),
      getDoc(doc(db, 'leaderboard_daily', today, 'entries', uid)).catch(() => null),
    ]);
    const camp = campSnap ? (campSnap.exists() ? (campSnap.data() as CampaignLeaderboardEntry) : null) : undefined;
    const ta = taSnap ? (taSnap.exists() ? (taSnap.data() as TimeAttackLeaderboardEntry) : null) : undefined;
    const daily = dailySnap ? (dailySnap.exists() ? (dailySnap.data() as DailyLeaderboardEntry) : null) : undefined;
    this.syncedHighs = {
      campaignRank: camp === undefined ? this.syncedHighs.campaignRank : (camp?.rankScore ?? 0),
      campaignStars: camp === undefined ? this.syncedHighs.campaignStars : (camp?.stars ?? 0),
      campaignCleared: camp === undefined ? this.syncedHighs.campaignCleared : (camp?.cleared ?? 0),
      campaignBestMoney: camp === undefined ? this.syncedHighs.campaignBestMoney : (camp?.bestMoney ?? 0),
      timeAttack: ta === undefined ? this.syncedHighs.timeAttack : (ta?.score ?? 0),
      dailyDay: daily === undefined ? this.syncedHighs.dailyDay : (daily ? today : ''),
      dailyScore: daily === undefined ? this.syncedHighs.dailyScore : (daily?.score ?? 0),
      dailyStreak: daily === undefined ? this.syncedHighs.dailyStreak : (daily?.streak ?? 0),
    };
  }

  /** Atomically write /users/{uid} and any eligible leaderboard entries with serverTimestamp(). */
  private async writeCloudSaveAndBoards(uid: string, displayName: string, nextRevision: number): Promise<boolean> {
    const store = this.store;
    if (!store) return false;
    if (Object.keys(store.campaign.runs).length > 0) return false;

    const json = await exportSave(store);
    if (!json) return false;

    const data = store.data;
    const cleanName = sanitizeDisplayName(displayName, NICKNAME_MAX);
    const ts = serverTimestamp();
    const userDoc = buildUserSaveDoc(uid, cleanName, json, data, nextRevision, ts);
    const db = getFirebaseDb();
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid), userDoc);

    const nextHighs: SyncedHighs = { ...this.syncedHighs };

    const camp = buildCampaignEntry(uid, cleanName, data, ts);
    if (camp && camp.rankScore >= this.syncedHighs.campaignRank && camp.cleared >= this.syncedHighs.campaignCleared) {
      batch.set(doc(db, 'leaderboard_campaign', uid), camp);
      nextHighs.campaignRank = camp.rankScore;
      nextHighs.campaignStars = camp.stars;
      nextHighs.campaignCleared = camp.cleared;
      nextHighs.campaignBestMoney = camp.bestMoney;
    }

    const ta = buildTimeAttackEntry(uid, cleanName, data, ts);
    if (ta && ta.score >= this.syncedHighs.timeAttack) {
      batch.set(doc(db, 'leaderboard_time_attack', uid), ta);
      nextHighs.timeAttack = ta.score;
    }

    const today = vietnamDay();
    const daily = buildDailyEntry(uid, cleanName, data, today, ts);
    if (
      daily
      && (this.syncedHighs.dailyDay !== today
        || (daily.score >= this.syncedHighs.dailyScore && daily.streak >= this.syncedHighs.dailyStreak))
    ) {
      batch.set(doc(db, 'leaderboard_daily', today, 'entries', uid), daily);
      nextHighs.dailyDay = today;
      nextHighs.dailyScore = daily.score;
      nextHighs.dailyStreak = daily.streak;
    }

    try {
      await batch.commit();
    } catch (error) {
      if (isPermissionError(error)) handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
      throw error;
    }

    this.syncedHighs = nextHighs;
    this.state.cloudRevision = userDoc.cloudRevision;
    this.state.lastSyncedAt = Date.now();
    this.state.syncStatus = 'synced';
    this.state.error = null;
    this.lastPushedFingerprint = progressFingerprint(data);
    this.emit();
    return true;
  }

  /** Change the player's public nickname and sync it atomically to /users/{uid} and leaderboards. */
  async setNickname(raw: string): Promise<{ ok: boolean; reason?: string }> {
    const checked = validateNickname(raw);
    if (!checked.ok) return { ok: false, reason: checked.reason };
    const user = this.state.user;
    const store = this.store;
    if (!user || !store) return { ok: false, reason: 'auth' };
    if (Object.keys(store.campaign.runs).length > 0) return { ok: false, reason: 'busy' };
    if (isBrowser && !navigator.onLine) return { ok: false, reason: 'offline' };
    if (this.pushing) return { ok: false, reason: 'busy' };

    this.pushing = true;
    this.state.syncStatus = 'syncing';
    this.emit();
    try {
      const [remote] = await Promise.all([
        this.readCloudSave(user.uid),
        this.loadSyncedHighs(user.uid),
      ]);
      const nextRev = Math.max(this.state.cloudRevision, remote?.cloudRevision ?? -1) + 1;
      const ok = await this.writeCloudSaveAndBoards(user.uid, checked.value, nextRev);
      if (!ok) return { ok: false, reason: 'error' };
      user.displayName = checked.value;
      writeStorage(`${NICKNAME_PREFIX}${user.uid}`, checked.value);
      this.emit();
      return { ok: true };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.state.syncStatus = msg.includes('offline') ? 'offline' : 'error';
      this.state.error = msg;
      this.emit();
      return { ok: false, reason: msg.includes('offline') ? 'offline' : 'error' };
    } finally {
      this.pushing = false;
    }
  }

  /** Pull cloud save and reconcile on sign-in or manual sync. */
  async syncNow(): Promise<boolean> {
    const user = this.state.user;
    const store = this.store;
    if (!user || !store) return false;
    if (isBrowser && !navigator.onLine) {
      this.state.syncStatus = 'offline';
      this.emit();
      return false;
    }
    if (this.pushing) return false;
    this.pushing = true;
    this.state.syncStatus = 'syncing';
    this.state.error = null;
    this.emit();

    try {
      const cloud = await this.readCloudSave(user.uid);
      await this.loadSyncedHighs(user.uid);
      if (cloud) {
        this.state.cloudRevision = cloud.cloudRevision;
        // Prefer the server-stored custom nickname if one exists.
        if (cloud.displayName) {
          const clean = sanitizeDisplayName(cloud.displayName, NICKNAME_MAX);
          user.displayName = clean;
          writeStorage(`${NICKNAME_PREFIX}${user.uid}`, clean);
        }
      }
      const { decision, cloudSave } = decideInitialSync(store.data, cloud);

      if (decision === 'same') {
        this.state.conflict = null;
        this.lastPushedFingerprint = progressFingerprint(store.data);
        const camp = buildCampaignEntry(user.uid, user.displayName, store.data);
        const needBoardSeed =
          (!!camp && camp.rankScore > this.syncedHighs.campaignRank && camp.cleared >= this.syncedHighs.campaignCleared)
          || (buildTimeAttackEntry(user.uid, user.displayName, store.data)?.score ?? 0) > this.syncedHighs.timeAttack
          || ((buildDailyEntry(user.uid, user.displayName, store.data)?.score ?? 0) > (this.syncedHighs.dailyDay === vietnamDay() ? this.syncedHighs.dailyScore : 0));
        if (needBoardSeed) {
          return await this.writeCloudSaveAndBoards(user.uid, user.displayName, (cloud?.cloudRevision ?? 0) + 1);
        }
        this.state.lastSyncedAt = timestampToMs(cloud?.updatedAt) ?? Date.now();
        this.state.syncStatus = 'synced';
        this.emit();
        return true;
      }

      if (decision === 'upload') {
        this.state.conflict = null;
        const nextRev = cloud ? cloud.cloudRevision + 1 : 1;
        return await this.writeCloudSaveAndBoards(user.uid, user.displayName, nextRev);
      }

      if (decision === 'download' && cloud && cloudSave) {
        this.state.conflict = null;
        const preview = await previewSave(cloud.saveJson, store);
        if (preview && await importSave(store, preview)) {
          this.lastPushedFingerprint = progressFingerprint(store.data);
          this.state.lastSyncedAt = timestampToMs(cloud.updatedAt) ?? Date.now();
          this.state.syncStatus = 'synced';
          this.emit();
          return true;
        }
        this.state.conflict = { cloud, cloudSave };
        this.state.syncStatus = 'conflict';
        this.emit();
        return false;
      }

      if (decision === 'conflict' && cloud && cloudSave) {
        this.state.conflict = { cloud, cloudSave };
        this.state.syncStatus = 'conflict';
        this.emit();
        return false;
      }

      return false;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.state.syncStatus = msg.includes('offline') ? 'offline' : 'error';
      this.state.error = msg;
      this.emit();
      return false;
    } finally {
      this.pushing = false;
    }
  }

  private async pushIfClean(): Promise<void> {
    const user = this.state.user;
    const store = this.store;
    if (!user || !store || this.pushing || this.state.conflict) return;
    if (Object.keys(store.campaign.runs).length > 0) return;
    const fp = progressFingerprint(store.data);
    if (fp === this.lastPushedFingerprint) return;
    if (isBrowser && !navigator.onLine) {
      this.state.syncStatus = 'offline';
      this.emit();
      return;
    }

    this.pushing = true;
    this.state.syncStatus = 'syncing';
    this.emit();
    try {
      await this.writeCloudSaveAndBoards(user.uid, user.displayName, this.state.cloudRevision + 1);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.state.syncStatus = msg.includes('offline') ? 'offline' : 'error';
      this.state.error = msg;
      this.emit();
    } finally {
      this.pushing = false;
    }
  }

  async resolveConflict(choice: 'cloud' | 'local'): Promise<boolean> {
    const user = this.state.user;
    const store = this.store;
    const conflict = this.state.conflict;
    if (!user || !store || !conflict || this.pushing) return false;
    if (Object.keys(store.campaign.runs).length > 0) return false;

    this.pushing = true;
    this.state.syncStatus = 'syncing';
    this.state.error = null;
    this.emit();

    try {
      if (choice === 'cloud') {
        const preview = await previewSave(conflict.cloud.saveJson, store);
        if (!preview) return false;
        const ok = await importSave(store, preview);
        if (!ok) return false;
        this.state.conflict = null;
        this.state.cloudRevision = conflict.cloud.cloudRevision;
        this.lastPushedFingerprint = progressFingerprint(store.data);
        this.state.lastSyncedAt = timestampToMs(conflict.cloud.updatedAt) ?? Date.now();
        this.state.syncStatus = 'synced';
        this.emit();
        return true;
      }

      this.state.conflict = null;
      return await this.writeCloudSaveAndBoards(user.uid, user.displayName, conflict.cloud.cloudRevision + 1);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.state.syncStatus = msg.includes('offline') ? 'offline' : 'error';
      this.state.error = msg;
      this.emit();
      return false;
    } finally {
      this.pushing = false;
    }
  }

  /** Fetch top 20 entries for a global leaderboard. Requires an authenticated session. */
  async fetchLeaderboard(kind: LeaderboardKind): Promise<LeaderboardRow[] | null> {
    if (!this.state.user) return null;
    if (isBrowser && !navigator.onLine) return null;
    const auth = getFirebaseAuth();
    if (!auth.currentUser) return null;
    const db = getFirebaseDb();

    if (kind === 'campaign') {
      const path = 'leaderboard_campaign';
      try {
        const snap = await getDocs(query(collection(db, 'leaderboard_campaign'), orderBy('rankScore', 'desc'), limit(20)));
        return snap.docs.map((d) => {
          const v = d.data() as CampaignLeaderboardEntry;
          return {
            uid: v.uid,
            displayName: v.displayName,
            skin: v.skin,
            primary: v.stars,
            secondary: v.bestMoney,
            extra: v.cleared,
            updatedAt: timestampToMs(v.updatedAt) ?? 0,
          };
        });
      } catch (error) {
        if (isPermissionError(error)) handleFirestoreError(error, OperationType.LIST, path);
        throw error;
      }
    }

    if (kind === 'time-attack') {
      const path = 'leaderboard_time_attack';
      try {
        const snap = await getDocs(query(collection(db, 'leaderboard_time_attack'), orderBy('score', 'desc'), limit(20)));
        return snap.docs.map((d) => {
          const v = d.data() as TimeAttackLeaderboardEntry;
          return {
            uid: v.uid,
            displayName: v.displayName,
            skin: v.skin,
            primary: v.score,
            updatedAt: timestampToMs(v.updatedAt) ?? 0,
          };
        });
      } catch (error) {
        if (isPermissionError(error)) handleFirestoreError(error, OperationType.LIST, path);
        throw error;
      }
    }

    const today = vietnamDay();
    const path = `leaderboard_daily/${today}/entries`;
    try {
      const snap = await getDocs(query(collection(db, 'leaderboard_daily', today, 'entries'), orderBy('score', 'desc'), limit(20)));
      return snap.docs.map((d) => {
        const v = d.data() as DailyLeaderboardEntry;
        return {
          uid: v.uid,
          displayName: v.displayName,
          skin: v.skin,
          primary: v.score,
          secondary: v.streak,
          updatedAt: timestampToMs(v.updatedAt) ?? 0,
        };
      });
    } catch (error) {
      if (isPermissionError(error)) handleFirestoreError(error, OperationType.LIST, path);
      throw error;
    }
  }
}
