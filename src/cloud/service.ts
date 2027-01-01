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
  setDoc,
} from 'firebase/firestore';
import { Emitter } from '../core/events';
import type { SaveData, SaveStore } from '../core/settings';
import { vietnamDay } from '../modes/records';
import { equippedSkin } from '../profile/catalog';
import { exportSave, importSave, previewSave } from '../profile/transfer';
import { offline } from '../pwa/client';
import { getFirebaseAuth, getFirebaseDb, handleFirestoreError, OperationType } from './firebase';
import {
  buildUserSaveDoc,
  decideInitialSync,
  isNewerOrUnsupportedCloudSave,
  NICKNAME_MAX,
  progressFingerprint,
  sanitizeDisplayName,
  sanitizeSkinId,
  timestampToMs,
  validateNickname,
  type CampaignLeaderboardEntry,
  type DailyLeaderboardEntry,
  type TimeAttackLeaderboardEntry,
  type UserSaveDoc,
} from './logic';
import type { VerifiedReplay } from './replay';

export type AuthStatus = 'guest' | 'signing-in' | 'signed-in' | 'error';
export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'conflict' | 'offline' | 'update-required' | 'error';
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

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain',
]);

const GUEST_NAME_KEY = 'dao-vang.guest-name';
const NICKNAME_PREFIX = 'dao-vang.nickname.';
const SIGNED_IN_KEY = 'dao-vang.cloud.signed-in';
const VERIFIED_QUEUE_KEY = 'dao-vang.verified-queue.v1';
const MAX_QUEUE_LEN = 32;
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
  private lastSyncedSkin = '';
  private lastSyncCheckAt = 0;
  private pushing = false;
  private flushing = false;
  private unsubAuth: (() => void) | null = null;
  private unsubSave: (() => void) | null = null;
  private readonly onOnline = (): void => {
    if (this.state.status !== 'signed-in') return;
    if (this.state.syncStatus === 'offline' || this.state.syncStatus === 'error') void this.syncNow();
    else void this.flushVerifiedQueue();
  };
  private readonly onVisibilityChange = (): void => {
    if (!isBrowser || document.hidden || this.state.status !== 'signed-in') return;
    if (this.state.conflict || this.state.syncStatus === 'update-required' || this.pushing || !navigator.onLine) return;
    const store = this.store;
    if (!store || Object.keys(store.campaign.runs).length > 0) return;
    if (Date.now() - this.lastSyncCheckAt >= 15_000) {
      void this.syncNow();
    }
  };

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
      if (this.state.status === 'signed-in' && !this.state.conflict && this.state.syncStatus !== 'update-required') {
        this.schedulePush();
      }
    });

    window.addEventListener('online', this.onOnline);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  dispose(): void {
    if (this.pushTimer !== null) {
      window.clearTimeout(this.pushTimer);
      this.pushTimer = null;
    }
    if (isBrowser) {
      window.removeEventListener('online', this.onOnline);
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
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

  private readVerifiedQueue(): VerifiedReplay[] {
    const raw = readStorage(VERIFIED_QUEUE_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as VerifiedReplay[]) : [];
    } catch {
      return [];
    }
  }

  private writeVerifiedQueue(queue: VerifiedReplay[]): void {
    if (queue.length === 0) removeStorage(VERIFIED_QUEUE_KEY);
    else writeStorage(VERIFIED_QUEUE_KEY, JSON.stringify(queue));
  }

  /** Persist a completed run replay locally and flush it to the server verifier when signed in & online. */
  enqueueVerifiedRun(replay: VerifiedReplay): void {
    if (!isBrowser) return;
    const queue = this.readVerifiedQueue();
    queue.push(replay);
    if (queue.length > MAX_QUEUE_LEN) queue.splice(0, queue.length - MAX_QUEUE_LEN);
    this.writeVerifiedQueue(queue);
    if (this.state.status === 'signed-in' && navigator.onLine) {
      void this.flushVerifiedQueue();
    }
  }

  /** Flush queued run replays to POST /api/leaderboard/submit using Firebase ID token auth. */
  async flushVerifiedQueue(): Promise<void> {
    if (!isBrowser || this.flushing || this.state.status !== 'signed-in' || !this.state.user || !navigator.onLine) {
      return;
    }
    const auth = this.unsubAuth ? getFirebaseAuth() : null;
    const currentUser = auth?.currentUser;
    if (!currentUser) return;

    this.flushing = true;
    try {
      while (this.state.status === 'signed-in' && navigator.onLine) {
        const queue = this.readVerifiedQueue();
        if (queue.length === 0) break;
        const item = queue[0];
        let bearer = await currentUser.getIdToken();
        let res = await fetch('/api/leaderboard/submit', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${bearer}`,
          },
          body: JSON.stringify(item),
        });
        if (res.status === 401) {
          bearer = await currentUser.getIdToken(true);
          res = await fetch('/api/leaderboard/submit', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${bearer}`,
            },
            body: JSON.stringify(item),
          });
        }
        if (res.ok || res.status === 400 || res.status === 409 || res.status === 422) {
          const latest = this.readVerifiedQueue();
          if (latest.length > 0) {
            latest.shift();
            this.writeVerifiedQueue(latest);
          }
          continue;
        }
        // Network proxy, 404 on static preview, 429, or 5xx: keep queued for retry without noisy errors.
        break;
      }
    } catch {
      // Silently retain queued replays when offline or when API endpoint is unavailable.
    } finally {
      this.flushing = false;
    }
  }

  private async syncLeaderboardProfile(displayName: string, skin: string): Promise<void> {
    if (!isBrowser || !navigator.onLine || this.state.status !== 'signed-in' || !this.state.user) return;
    const currentUser = this.unsubAuth ? getFirebaseAuth().currentUser : null;
    if (!currentUser) return;
    const payload = JSON.stringify({ displayName, skin });
    try {
      let bearer = await currentUser.getIdToken();
      let res = await fetch('/api/leaderboard/profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bearer}`,
        },
        body: payload,
      });
      if (res.status === 401) {
        bearer = await currentUser.getIdToken(true);
        await fetch('/api/leaderboard/profile', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${bearer}`,
          },
          body: payload,
        });
      }
    } catch {
      // Best-effort profile update on leaderboards; cloud save already holds authoritative displayName/skin.
    }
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
    this.lastSyncedSkin = '';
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
    if (!isBrowser || this.state.status !== 'signed-in' || this.state.conflict || this.state.syncStatus === 'update-required') return;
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

  /** Write only the owner's private cloud save /users/{uid}. Leaderboards are written exclusively by the server. */
  private async writeCloudSave(uid: string, displayName: string, nextRevision: number): Promise<boolean> {
    const store = this.store;
    if (!store) return false;
    if (Object.keys(store.campaign.runs).length > 0) return false;

    const json = await exportSave(store);
    if (!json) return false;

    const data = store.data;
    const cleanName = sanitizeDisplayName(displayName, NICKNAME_MAX);
    const userDoc = buildUserSaveDoc(uid, cleanName, json, data, nextRevision, serverTimestamp());
    const db = getFirebaseDb();

    try {
      await setDoc(doc(db, 'users', uid), userDoc);
    } catch (error) {
      if (isPermissionError(error)) handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
      throw error;
    }

    this.state.cloudRevision = userDoc.cloudRevision;
    this.state.lastSyncedAt = Date.now();
    this.lastSyncCheckAt = this.state.lastSyncedAt;
    this.state.syncStatus = 'synced';
    this.state.error = null;
    this.lastPushedFingerprint = progressFingerprint(data);
    this.emit();
    return true;
  }

  private markUpdateRequired(): void {
    this.state.conflict = null;
    this.state.syncStatus = 'update-required';
    this.state.error = 'update-required';
    this.emit();
    void offline.checkUpdate();
  }

  /** Change the player's public nickname in /users/{uid} and sync it to leaderboards via the backend API. */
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
      const remote = await this.readCloudSave(user.uid);
      if (remote && isNewerOrUnsupportedCloudSave(remote)) {
        this.markUpdateRequired();
        return { ok: false, reason: 'update-required' };
      }
      const nextRev = Math.max(this.state.cloudRevision, remote?.cloudRevision ?? -1) + 1;
      const ok = await this.writeCloudSave(user.uid, checked.value, nextRev);
      if (!ok) {
        this.state.syncStatus = 'error';
        this.state.error = 'save-export-failed';
        this.emit();
        return { ok: false, reason: 'error' };
      }
      user.displayName = checked.value;
      writeStorage(`${NICKNAME_PREFIX}${user.uid}`, checked.value);
      const curSkin = sanitizeSkinId(equippedSkin(store.data));
      this.lastSyncedSkin = curSkin;
      void this.syncLeaderboardProfile(checked.value, curSkin);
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
      this.lastSyncCheckAt = Date.now();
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
      this.lastSyncedSkin = sanitizeSkinId(equippedSkin(store.data));

      if (decision === 'update-required') {
        this.markUpdateRequired();
        return false;
      }

      if (decision === 'same') {
        this.state.conflict = null;
        this.lastPushedFingerprint = progressFingerprint(store.data);
        this.state.lastSyncedAt = timestampToMs(cloud?.updatedAt) ?? Date.now();
        this.state.syncStatus = 'synced';
        this.emit();
        void this.flushVerifiedQueue();
        return true;
      }

      if (decision === 'upload') {
        this.state.conflict = null;
        if (Object.keys(store.campaign.runs).length > 0) {
          this.state.syncStatus = 'idle';
          this.emit();
          return false;
        }
        const nextRev = cloud ? cloud.cloudRevision + 1 : 1;
        const ok = await this.writeCloudSave(user.uid, user.displayName, nextRev);
        if (ok) {
          void this.flushVerifiedQueue();
          return true;
        }
        this.state.syncStatus = 'error';
        this.state.error = 'save-export-failed';
        this.emit();
        return false;
      }

      if (decision === 'download' && cloud && cloudSave) {
        this.state.conflict = null;
        const preview = await previewSave(cloud.saveJson, store);
        if (preview && await importSave(store, preview)) {
          this.lastPushedFingerprint = progressFingerprint(store.data);
          this.lastSyncedSkin = sanitizeSkinId(equippedSkin(store.data));
          this.state.lastSyncedAt = timestampToMs(cloud.updatedAt) ?? Date.now();
          this.state.syncStatus = 'synced';
          this.emit();
          void this.flushVerifiedQueue();
          return true;
        }
        this.state.conflict = { cloud, cloudSave };
        this.state.syncStatus = 'conflict';
        this.state.error = 'import-failed';
        this.emit();
        return false;
      }

      if (decision === 'conflict' && cloud && cloudSave) {
        this.state.conflict = { cloud, cloudSave };
        this.state.syncStatus = 'conflict';
        this.emit();
        return false;
      }

      this.state.syncStatus = 'error';
      this.state.error = 'sync-unhandled';
      this.emit();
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
    if (!user || !store || this.pushing || this.state.conflict || this.state.syncStatus === 'update-required') return;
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
    this.state.error = null;
    this.emit();
    try {
      const remote = await this.readCloudSave(user.uid);
      this.lastSyncCheckAt = Date.now();
      if (remote && remote.cloudRevision > this.state.cloudRevision) {
        this.state.cloudRevision = remote.cloudRevision;
        const { decision, cloudSave } = decideInitialSync(store.data, remote);
        if (decision === 'update-required') {
          this.markUpdateRequired();
          return;
        }
        if (decision === 'same') {
          this.lastPushedFingerprint = fp;
          this.state.lastSyncedAt = timestampToMs(remote.updatedAt) ?? Date.now();
          this.state.syncStatus = 'synced';
          this.emit();
          return;
        }
        if (decision === 'download' && cloudSave) {
          const preview = await previewSave(remote.saveJson, store);
          if (preview && await importSave(store, preview)) {
            this.lastPushedFingerprint = progressFingerprint(store.data);
            this.lastSyncedSkin = sanitizeSkinId(equippedSkin(store.data));
            this.state.lastSyncedAt = timestampToMs(remote.updatedAt) ?? Date.now();
            this.state.syncStatus = 'synced';
            this.emit();
            return;
          }
        }
        if (cloudSave) {
          this.state.conflict = { cloud: remote, cloudSave };
          this.state.syncStatus = 'conflict';
          this.emit();
          return;
        }
      }

      const nextRev = Math.max(this.state.cloudRevision, remote?.cloudRevision ?? 0) + 1;
      const ok = await this.writeCloudSave(user.uid, user.displayName, nextRev);
      if (ok) {
        const curSkin = sanitizeSkinId(equippedSkin(store.data));
        if (curSkin !== this.lastSyncedSkin) {
          this.lastSyncedSkin = curSkin;
          void this.syncLeaderboardProfile(user.displayName, curSkin);
        }
      } else {
        this.state.syncStatus = Object.keys(store.campaign.runs).length > 0 ? 'idle' : 'error';
        if (this.state.syncStatus === 'error') this.state.error = 'save-export-failed';
        this.emit();
      }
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
        if (!preview || !(await importSave(store, preview))) {
          this.state.syncStatus = 'conflict';
          this.state.error = 'import-failed';
          this.emit();
          return false;
        }
        this.state.conflict = null;
        this.state.cloudRevision = conflict.cloud.cloudRevision;
        this.lastPushedFingerprint = progressFingerprint(store.data);
        this.lastSyncedSkin = sanitizeSkinId(equippedSkin(store.data));
        this.state.lastSyncedAt = timestampToMs(conflict.cloud.updatedAt) ?? Date.now();
        this.lastSyncCheckAt = Date.now();
        this.state.syncStatus = 'synced';
        this.emit();
        void this.flushVerifiedQueue();
        return true;
      }

      const remote = await this.readCloudSave(user.uid);
      if (remote && isNewerOrUnsupportedCloudSave(remote)) {
        this.markUpdateRequired();
        return false;
      }
      const nextRev = Math.max(this.state.cloudRevision, conflict.cloud.cloudRevision, remote?.cloudRevision ?? 0) + 1;
      this.state.conflict = null;
      const ok = await this.writeCloudSave(user.uid, user.displayName, nextRev);
      if (ok) {
        const curSkin = sanitizeSkinId(equippedSkin(store.data));
        if (curSkin !== this.lastSyncedSkin) {
          this.lastSyncedSkin = curSkin;
          void this.syncLeaderboardProfile(user.displayName, curSkin);
        }
        void this.flushVerifiedQueue();
        return true;
      }
      this.state.conflict = conflict;
      this.state.syncStatus = 'conflict';
      this.state.error = 'save-export-failed';
      this.emit();
      return false;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.state.conflict = conflict;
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
