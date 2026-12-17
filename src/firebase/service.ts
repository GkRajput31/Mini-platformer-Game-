import { type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './config';
import type {
  Difficulty,
  LeaderboardScore,
  LevelData,
  LevelTheme,
  RunResult,
  UserProfile,
} from '../types/game';

function clampStr(val: string | null | undefined, max: number, fallback = ''): string {
  const s = (val ?? fallback).trim();
  if (!s) return fallback;
  return s.slice(0, max);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function clampDifficulty(d: Difficulty): Difficulty {
  return ['Easy', 'Medium', 'Hard', 'Expert'].includes(d) ? d : 'Medium';
}

function clampTheme(t: LevelTheme): LevelTheme {
  return ['dawn', 'noon', 'dusk', 'night'].includes(t) ? t : 'dawn';
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const displayName = clampStr(
      user.displayName || user.email?.split('@')[0],
      40,
      'Skyrunner',
    );
    const photoURL = user.photoURL ? user.photoURL.slice(0, 512) : undefined;

    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        displayName,
        totalClears: 0,
        levelsPublished: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      await setDoc(ref, payload);
    } else {
      const existing = snap.data();
      if (
        existing.displayName !== displayName ||
        (photoURL && existing.photoURL !== photoURL)
      ) {
        const updates: Record<string, unknown> = {
          displayName,
          updatedAt: serverTimestamp(),
        };
        if (photoURL) updates.photoURL = photoURL;
        await updateDoc(ref, updates);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCommunityLevels(): Promise<LevelData[]> {
  const path = 'levels';
  try {
    const q = query(
      collection(db, 'levels'),
      where('isPublished', '==', true),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title ?? 'Untitled'),
        description: String(data.description ?? ''),
        difficulty: clampDifficulty(data.difficulty),
        theme: clampTheme(data.theme),
        width: Number(data.width ?? 54),
        height: Number(data.height ?? 18),
        tiles: String(data.tiles ?? ''),
        enemies: Array.isArray(data.enemies) ? data.enemies : [],
        authorId: String(data.authorId ?? ''),
        authorName: String(data.authorName ?? 'Anonymous'),
        isCampaign: false,
        isPublished: true,
        isVerified: Boolean(data.isVerified),
        playsCount: Number(data.playsCount ?? 0),
        likesCount: Number(data.likesCount ?? 0),
        clearsCount: Number(data.clearsCount ?? 0),
        createdAt: data.createdAt?.toMillis?.() ?? 0,
        updatedAt: data.updatedAt?.toMillis?.() ?? 0,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchTopRunners(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(
      collection(db, 'users'),
      where('totalClears', '>=', 0),
      orderBy('totalClears', 'desc'),
      limit(25),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid ?? d.id),
        displayName: String(data.displayName ?? 'Runner'),
        photoURL: data.photoURL ? String(data.photoURL) : undefined,
        totalClears: Number(data.totalClears ?? 0),
        levelsPublished: Number(data.levelsPublished ?? 0),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchLevelLeaderboard(
  levelId: string,
  isCampaign: boolean,
): Promise<LeaderboardScore[]> {
  const rootCol = isCampaign ? 'campaign_levels' : 'levels';
  const path = `${rootCol}/${levelId}/scores`;
  try {
    const q = query(
      collection(db, rootCol, levelId, 'scores'),
      where('bestTimeMs', '>=', 200),
      orderBy('bestTimeMs', 'asc'),
      limit(25),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        userId: String(data.userId ?? d.id),
        levelId: String(data.levelId ?? levelId),
        playerName: String(data.playerName ?? 'Runner'),
        playerPhoto: data.playerPhoto ? String(data.playerPhoto) : undefined,
        bestTimeMs: Number(data.bestTimeMs ?? 0),
        bestScore: Number(data.bestScore ?? 0),
        coinsCollected: Number(data.coinsCollected ?? 0),
        totalCoins: Number(data.totalCoins ?? 0),
        updatedAtMs: data.updatedAt?.toMillis?.() ?? 0,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitLevelRun(
  user: User,
  result: RunResult,
): Promise<{ isNewPersonalBest: boolean }> {
  const rootCol = result.isCampaign ? 'campaign_levels' : 'levels';
  const scorePath = `${rootCol}/${result.levelId}/scores/${user.uid}`;
  const timeMs = Math.max(200, Math.min(36000000, Math.round(result.timeMs)));
  const score = Math.max(0, Math.min(10000000, Math.round(result.score)));
  const totalCoins = Math.max(0, Math.min(10000, result.totalCoins));
  const coinsCollected = Math.max(0, Math.min(totalCoins, result.coinsCollected));

  const playerName = clampStr(
    user.displayName || user.email?.split('@')[0],
    40,
    'Skyrunner',
  );
  const playerPhoto = user.photoURL ? user.photoURL.slice(0, 512) : undefined;

  let isNewPersonalBest = false;
  try {
    const scoreRef = doc(db, rootCol, result.levelId, 'scores', user.uid);
    const existingSnap = await getDoc(scoreRef);

    if (!existingSnap.exists()) {
      isNewPersonalBest = true;
      const payload: Record<string, unknown> = {
        userId: user.uid,
        levelId: result.levelId,
        playerName,
        bestTimeMs: timeMs,
        bestScore: score,
        coinsCollected,
        totalCoins,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (playerPhoto) payload.playerPhoto = playerPhoto;
      await setDoc(scoreRef, payload);
    } else {
      const prev = existingSnap.data();
      const prevTime = Number(prev.bestTimeMs ?? Number.MAX_SAFE_INTEGER);
      const prevScore = Number(prev.bestScore ?? 0);
      if (timeMs < prevTime || score > prevScore) {
        isNewPersonalBest = timeMs < prevTime;
        const updates: Record<string, unknown> = {
          playerName,
          bestTimeMs: Math.min(prevTime, timeMs),
          bestScore: Math.max(prevScore, score),
          coinsCollected:
            timeMs < prevTime
              ? coinsCollected
              : Math.max(Number(prev.coinsCollected ?? 0), coinsCollected),
          totalCoins,
          updatedAt: serverTimestamp(),
        };
        if (playerPhoto) updates.playerPhoto = playerPhoto;
        await updateDoc(scoreRef, updates);
      }
    }

    // Increment user's career totalClears
    await updateDoc(doc(db, 'users', user.uid), {
      totalClears: increment(1),
      updatedAt: serverTimestamp(),
    });

    // Increment community level clearsCount
    if (!result.isCampaign) {
      await updateDoc(doc(db, 'levels', result.levelId), {
        clearsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
    }

    return { isNewPersonalBest };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, scorePath);
  }
}

export async function recordLevelPlay(
  user: User | null,
  levelId: string,
  isCampaign: boolean,
): Promise<void> {
  if (!user || isCampaign) return;
  const path = `levels/${levelId}`;
  try {
    await updateDoc(doc(db, 'levels', levelId), {
      playsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    // Non-fatal counter increment; log structured info
    console.warn('Could not record level play:', path, error);
  }
}

export async function publishCommunityLevel(
  user: User,
  level: LevelData,
): Promise<string> {
  const levelId = sanitizeId(
    level.authorId === user.uid && level.isPublished
      ? level.id
      : `lvl_${user.uid.slice(0, 6)}_${Date.now()}`,
  );
  const path = `levels/${levelId}`;
  const width = Math.max(30, Math.min(120, Math.round(level.width)));
  const height = Math.max(15, Math.min(32, Math.round(level.height)));
  const expectedLen = width * height;
  const tiles = level.tiles.padEnd(expectedLen, '.').slice(0, expectedLen);
  const enemies = level.enemies.slice(0, 60).map((e) => ({
    x: Math.max(0, Math.min(width - 1, Math.round(e.x))),
    y: Math.max(0, Math.min(height - 1, Math.round(e.y))),
    kind: e.kind,
  }));

  const authorName = clampStr(
    user.displayName || user.email?.split('@')[0],
    40,
    'Skyrunner',
  );

  try {
    const ref = doc(db, 'levels', levelId);
    const snap = await getDoc(ref);
    if (snap.exists() && snap.data().authorId === user.uid) {
      await updateDoc(ref, {
        title: clampStr(level.title, 48, 'Untitled Skyway'),
        description: clampStr(level.description, 200, ''),
        difficulty: clampDifficulty(level.difficulty),
        theme: clampTheme(level.theme),
        width,
        height,
        tiles,
        enemies,
        isVerified: Boolean(level.isVerified),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: levelId,
        authorId: user.uid,
        authorName,
        title: clampStr(level.title, 48, 'Untitled Skyway'),
        description: clampStr(level.description, 200, ''),
        difficulty: clampDifficulty(level.difficulty),
        theme: clampTheme(level.theme),
        width,
        height,
        tiles,
        enemies,
        isPublished: true,
        isVerified: Boolean(level.isVerified),
        playsCount: 0,
        likesCount: 0,
        clearsCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, 'users', user.uid), {
        levelsPublished: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    return levelId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCommunityLevel(
  levelId: string,
): Promise<void> {
  const path = `levels/${levelId}`;
  try {
    await deleteDoc(doc(db, 'levels', levelId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function hasUserLikedLevel(
  userId: string,
  levelId: string,
): Promise<boolean> {
  const path = `levels/${levelId}/likes/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'levels', levelId, 'likes', userId));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function toggleLevelLike(
  user: User,
  levelId: string,
  currentlyLiked: boolean,
): Promise<boolean> {
  const path = `levels/${levelId}/likes/${user.uid}`;
  try {
    const batch = writeBatch(db);
    const likeRef = doc(db, 'levels', levelId, 'likes', user.uid);
    const levelRef = doc(db, 'levels', levelId);

    if (currentlyLiked) {
      batch.delete(likeRef);
      batch.update(levelRef, {
        likesCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return false;
    } else {
      batch.set(likeRef, {
        userId: user.uid,
        levelId,
        createdAt: serverTimestamp(),
      });
      batch.update(levelRef, {
        likesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return true;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveCloudDraft(
  user: User,
  draft: LevelData,
): Promise<string> {
  const draftId = sanitizeId(draft.id.startsWith('draft_') ? draft.id : `draft_${Date.now()}`);
  const path = `users/${user.uid}/drafts/${draftId}`;
  const width = Math.max(30, Math.min(120, Math.round(draft.width)));
  const height = Math.max(15, Math.min(32, Math.round(draft.height)));
  const expectedLen = width * height;
  const tiles = draft.tiles.padEnd(expectedLen, '.').slice(0, expectedLen);
  const enemies = draft.enemies.slice(0, 60).map((e) => ({
    x: Math.max(0, Math.min(width - 1, Math.round(e.x))),
    y: Math.max(0, Math.min(height - 1, Math.round(e.y))),
    kind: e.kind,
  }));

  try {
    const ref = doc(db, 'users', user.uid, 'drafts', draftId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        title: clampStr(draft.title, 48, 'Untitled Skyway'),
        description: clampStr(draft.description, 200, ''),
        difficulty: clampDifficulty(draft.difficulty),
        theme: clampTheme(draft.theme),
        width,
        height,
        tiles,
        enemies,
        isVerified: Boolean(draft.isVerified),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: draftId,
        authorId: user.uid,
        title: clampStr(draft.title, 48, 'Untitled Skyway'),
        description: clampStr(draft.description, 200, ''),
        difficulty: clampDifficulty(draft.difficulty),
        theme: clampTheme(draft.theme),
        width,
        height,
        tiles,
        enemies,
        isVerified: Boolean(draft.isVerified),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return draftId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudDrafts(userId: string): Promise<LevelData[]> {
  const path = `users/${userId}/drafts`;
  try {
    const q = query(collection(db, 'users', userId, 'drafts'), limit(25));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        authorId: userId,
        title: String(data.title ?? 'Untitled'),
        description: String(data.description ?? ''),
        difficulty: clampDifficulty(data.difficulty),
        theme: clampTheme(data.theme),
        width: Number(data.width ?? 54),
        height: Number(data.height ?? 18),
        tiles: String(data.tiles ?? ''),
        enemies: Array.isArray(data.enemies) ? data.enemies : [],
        isVerified: Boolean(data.isVerified),
        updatedAt: data.updatedAt?.toMillis?.() ?? 0,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteCloudDraft(
  userId: string,
  draftId: string,
): Promise<void> {
  const path = `users/${userId}/drafts/${draftId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'drafts', draftId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
