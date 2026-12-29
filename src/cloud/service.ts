import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, limit, orderBy, query, setDoc } from 'firebase/firestore';
import { Emitter } from '../core/events';
import type { SaveData, SaveStore } from '../core/settings';
import { vietnamDay } from '../modes/records';
import { exportSave, importSave, previewSave } from '../profile/transfer';
import { getFirebase, handleFirestoreError, OperationType } from './firebase';
import {
  buildCampaignEntry,
  buildDailyEntry,
  buildTimeAttackEntry,
  buildUserSaveDoc,
  decideInitialSync,
  progressFingerprint,
  sanitizeDisplayName,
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

const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/unauthorized-domain',
]);

const isBrowser = typeof window !== 'undefined' && typeof navigator !== 'undefined';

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
 * Coordinates Google Sign-In, background Firestore save sync and global leaderboards.
 * Always keeps localStorage + Web Locks as the synchronous gameplay source of truth so
 * offline play and 60/120fps gameplay never block on the network.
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
  private unsubAuth: (() => void) | null = null;
  private unsubSave: (() => void) | null = null;

  start(store: SaveStore): void {
    if (!this.state.supported || this.started) return;
    this.started = true;
    this.store = store;

    try {
      const { auth } = getFirebase();
      this.unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
        void this.onAuthUser(firebaseUser);
      });
    } catch (error) {
      this.state.supported = false;
      this.state.error = error instanceof Error ? error.message : String(error);
      this.emit();
      return;
    }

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

    try {
      const { auth } = getFirebase();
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
    try {
      const { auth } = getFirebase();
      await signOut(auth);
    } catch (error) {
      this.state.error = error instanceof Error ? error.message : String(error);
    }
    this.state.user = null;
    this.state.status = 'guest';
    this.state.syncStatus = 'idle';
    this.state.conflict = null;
    this.state.lastSyncedAt = null;
    this.state.cloudRevision = 0;
    this.lastPushedFingerprint = '';
    this.emit();
  }

  private async onAuthUser(firebaseUser: User | null): Promise<void> {
    if (!firebaseUser) {
      this.state.user = null;
      this.state.status = 'guest';
      this.state.syncStatus = 'idle';
      this.state.conflict = null;
      this.state.lastSyncedAt = null;
      this.state.cloudRevision = 0;
      this.lastPushedFingerprint = '';
      this.emit();
      return;
    }

    this.state.user = {
      uid: firebaseUser.uid,
      displayName: sanitizeDisplayName(firebaseUser.displayName ?? firebaseUser.email?.split('@')[0], 60),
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
    const { db } = getFirebase();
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

  private async writeCloudSaveAndBoards(uid: string, displayName: string, nextRevision: number): Promise<boolean> {
    const store = this.store;
    if (!store) return false;
    // Never push while a campaign run is open; wait until the level settles.
    if (Object.keys(store.campaign.runs).length > 0) return false;

    const json = await exportSave(store);
    if (!json) return false;

    const data = store.data;
    const now = Date.now();
    const userDoc = buildUserSaveDoc(uid, displayName, json, data, nextRevision, now);
    const { db } = getFirebase();
    const userPath = `users/${uid}`;

    try {
      await setDoc(doc(db, 'users', uid), userDoc);
    } catch (error) {
      if (isPermissionError(error)) handleFirestoreError(error, OperationType.WRITE, userPath);
      throw error;
    }

    await this.publishLeaderboards(uid, displayName, data, now);

    this.state.cloudRevision = userDoc.cloudRevision;
    this.state.lastSyncedAt = now;
    this.state.syncStatus = 'synced';
    this.state.error = null;
    this.lastPushedFingerprint = progressFingerprint(data);
    this.emit();
    return true;
  }

  private async publishLeaderboards(uid: string, displayName: string, data: SaveData, now: number): Promise<void> {
    const { db } = getFirebase();
    const tasks: Promise<void>[] = [];

    const camp = buildCampaignEntry(uid, displayName, data, now);
    if (camp) {
      const path = `leaderboard_campaign/${uid}`;
      tasks.push(
        setDoc(doc(db, 'leaderboard_campaign', uid), camp).catch((error) => {
          if (isPermissionError(error)) handleFirestoreError(error, OperationType.WRITE, path);
          throw error;
        }),
      );
    }

    const ta = buildTimeAttackEntry(uid, displayName, data, now);
    if (ta) {
      const path = `leaderboard_time_attack/${uid}`;
      tasks.push(
        setDoc(doc(db, 'leaderboard_time_attack', uid), ta).catch((error) => {
          if (isPermissionError(error)) handleFirestoreError(error, OperationType.WRITE, path);
          throw error;
        }),
      );
    }

    const today = vietnamDay();
    const daily = buildDailyEntry(uid, displayName, data, today, now);
    if (daily) {
      const path = `leaderboard_daily/${today}/entries/${uid}`;
      tasks.push(
        setDoc(doc(db, 'leaderboard_daily', today, 'entries', uid), daily).catch((error) => {
          if (isPermissionError(error)) handleFirestoreError(error, OperationType.WRITE, path);
          throw error;
        }),
      );
    }

    if (tasks.length > 0) await Promise.all(tasks);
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
      if (cloud) this.state.cloudRevision = cloud.cloudRevision;
      const { decision, cloudSave } = decideInitialSync(store.data, cloud);

      if (decision === 'same') {
        this.state.conflict = null;
        this.lastPushedFingerprint = progressFingerprint(store.data);
        await this.publishLeaderboards(user.uid, user.displayName, store.data, Date.now());
        this.state.lastSyncedAt = cloud?.updatedAt ?? Date.now();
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
          await this.publishLeaderboards(user.uid, user.displayName, store.data, Date.now());
          this.state.lastSyncedAt = cloud.updatedAt;
          this.state.syncStatus = 'synced';
          this.emit();
          return true;
        }
        // Fallback to manual conflict if a run was open and blocked automatic import.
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
        await this.publishLeaderboards(user.uid, user.displayName, store.data, Date.now());
        this.state.lastSyncedAt = conflict.cloud.updatedAt;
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
    const { auth, db } = getFirebase();
    if (!auth.currentUser) return null;

    if (kind === 'campaign') {
      const path = 'leaderboard_campaign';
      try {
        const snap = await getDocs(query(collection(db, 'leaderboard_campaign'), orderBy('rankScore', 'desc'), limit(20)));
        return snap.docs.map((d) => {
          const v = d.data() as CampaignLeaderboardEntry;
          return { uid: v.uid, displayName: v.displayName, skin: v.skin, primary: v.stars, secondary: v.bestMoney, extra: v.cleared, updatedAt: v.updatedAt };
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
          return { uid: v.uid, displayName: v.displayName, skin: v.skin, primary: v.score, updatedAt: v.updatedAt };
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
        return { uid: v.uid, displayName: v.displayName, skin: v.skin, primary: v.score, secondary: v.streak, updatedAt: v.updatedAt };
      });
    } catch (error) {
      if (isPermissionError(error)) handleFirestoreError(error, OperationType.LIST, path);
      throw error;
    }
  }
}
