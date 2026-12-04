import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { sanitizeGhostLoadout } from './cosmetics/Cosmetics';
import { isModeId, MODE_IDS } from './modes/ModeRules';
import { sanitizeDailyMissions } from './progress/DailyMissions';
import { defaultStats, levelFromXp, sanitizeSessionHistory } from './progress/Progress';
import type { SaveData } from './storage/SaveStore';

export const ADMIN_EMAIL = 'sodaghost30@gmail.com';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function isAdminAccount(user: User | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.trim().toLowerCase() === ADMIN_EMAIL;
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

function buildSanitizedCloudPayload(save: SaveData) {
  const bestScores: Record<string, number> = {};
  for (const m of MODE_IDS) {
    const val = save.bestScores[m];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      bestScores[m] = Math.min(1_000_000_000_000, Math.floor(val));
    }
  }

  const statsDefaults = defaultStats();
  const stats: Record<string, number> = {};
  for (const k of Object.keys(statsDefaults) as (keyof typeof statsDefaults)[]) {
    const raw = save.profile.stats[k];
    stats[k] = typeof raw === 'number' && Number.isFinite(raw) && raw >= 0
      ? Math.min(1_000_000_000_000, Math.floor(raw))
      : 0;
  }

  const achievements: Record<string, number> = {};
  let achCount = 0;
  for (const [id, ts] of Object.entries(save.profile.achievements)) {
    if (achCount >= 100) break;
    if (typeof ts === 'number' && Number.isFinite(ts) && ts >= 0) {
      achievements[id.slice(0, 64)] = Math.floor(ts);
      achCount++;
    }
  }

  const modeRuns: Record<string, number> = {};
  for (const m of MODE_IDS) {
    const val = save.profile.modeRuns[m];
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
      modeRuns[m] = Math.min(1_000_000_000_000, Math.floor(val));
    }
  }

  const owned = save.profile.owned
    .filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 64)
    .slice(0, 128);

  const equipped: Record<string, string> = {};
  for (const cat of ['pac', 'ghost', 'maze', 'trail'] as const) {
    const val = save.profile.equipped[cat];
    if (typeof val === 'string' && val.length > 0 && val.length <= 64) {
      equipped[cat] = val;
    }
  }

  const xpRaw = Number(save.profile.xp);
  const xp = Number.isFinite(xpRaw) && xpRaw >= 0 ? Math.min(1_000_000_000, Math.floor(xpRaw)) : 0;
  const coinsRaw = Number(save.profile.coins);
  const coins = Number.isFinite(coinsRaw) && coinsRaw >= 0 ? Math.min(1_000_000_000, Math.floor(coinsRaw)) : 0;

  const { ghostSlots, ghostLineup } = sanitizeGhostLoadout(
    save.profile.ghostSlots,
    save.profile.ghostLineup,
    levelFromXp(xp).level,
  );
  const dailyMissions = sanitizeDailyMissions(save.profile.dailyMissions);
  const sessionHistory = sanitizeSessionHistory(save.profile.sessionHistory);

  const difficulty =
    save.settings.difficulty === 'easy' || save.settings.difficulty === 'hard'
      ? save.settings.difficulty
      : 'normal';
  const effects = save.settings.effects === 'reduced' ? 'reduced' : 'full';
  const graphics = save.settings.graphics === 'classic' ? 'classic' : '3d';
  const mode = isModeId(save.settings.mode) ? save.settings.mode : 'classic';

  return {
    version: 3,
    bestScores,
    settings: {
      difficulty,
      sfxVolume: Math.min(1, Math.max(0, Number(save.settings.sfxVolume) || 0)),
      musicVolume: Math.min(1, Math.max(0, Number(save.settings.musicVolume) || 0)),
      muted: Boolean(save.settings.muted),
      effects,
      graphics,
      mode,
      ghostEmotes: Boolean(save.settings.ghostEmotes),
    },
    profile: {
      xp,
      coins,
      stats,
      achievements,
      modeRuns,
      owned,
      equipped,
      ghostSlots,
      ghostLineup,
      dailyMissions,
      sessionHistory,
    },
  };
}

export async function loadCloudSave(uid: string): Promise<unknown | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

const syncQueueByUid = new Map<string, Promise<void>>();

async function performCloudSave(user: User, save: SaveData): Promise<void> {
  if (!user.emailVerified || !user.email) return;
  const path = `users/${user.uid}`;
  const docRef = doc(db, 'users', user.uid);
  const payload = buildSanitizedCloudPayload(save);

  try {
    let snap;
    try {
      snap = await getDocFromServer(docRef);
    } catch (serverReadErr) {
      const code =
        typeof serverReadErr === 'object' && serverReadErr !== null && 'code' in serverReadErr
          ? String((serverReadErr as { code?: unknown }).code)
          : '';
      if (code === 'permission-denied') {
        throw serverReadErr;
      }
      snap = await getDoc(docRef);
    }

    const existing = snap.exists() ? snap.data() : null;
    const allowedKeys = new Set([
      'ownerId',
      'email',
      'version',
      'bestScores',
      'settings',
      'profile',
      'createdAt',
      'updatedAt',
    ]);
    const hasValidCreatedAt =
      typeof (existing?.createdAt as { toMillis?: unknown } | undefined)?.toMillis === 'function';
    const normalizedEmail = user.email.slice(0, 320);
    const hasImmutableHeaders =
      existing &&
      typeof existing.ownerId === 'string' &&
      existing.ownerId === user.uid &&
      typeof existing.email === 'string' &&
      existing.email === normalizedEmail &&
      hasValidCreatedAt &&
      Object.keys(existing).every((k) => allowedKeys.has(k));

    if (!snap.exists()) {
      await setDoc(docRef, {
        ownerId: user.uid,
        email: normalizedEmail,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (!hasImmutableHeaders) {
      await deleteDoc(docRef);
      await setDoc(docRef, {
        ownerId: user.uid,
        email: normalizedEmail,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      try {
        await updateDoc(docRef, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } catch (updateErr) {
        const code =
          typeof updateErr === 'object' && updateErr !== null && 'code' in updateErr
            ? String((updateErr as { code?: unknown }).code)
            : '';
        if (code === 'permission-denied') {
          await deleteDoc(docRef);
          await setDoc(docRef, {
            ownerId: user.uid,
            email: normalizedEmail,
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          throw updateErr;
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncCloudSave(user: User, save: SaveData): Promise<void> {
  if (!user.emailVerified || !user.email) return;
  const prev = syncQueueByUid.get(user.uid) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(() => performCloudSave(user, save));
  syncQueueByUid.set(user.uid, next);
  try {
    await next;
  } finally {
    if (syncQueueByUid.get(user.uid) === next) {
      syncQueueByUid.delete(user.uid);
    }
  }
}
