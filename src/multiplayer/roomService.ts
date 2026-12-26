import { initializeApp, getApps } from 'firebase/app';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  getDocs,
  updateDoc,
  collection,
  onSnapshot,
  Firestore,
} from 'firebase/firestore';
import { firebaseConfig } from './firebaseConfig';
import { RacePlayer, RaceRoom, RaceStatus, RaceStep } from '../types';

const ROOM_WORDS = ['CAKE', 'GUMMY', 'BERRY', 'SUGAR', 'MINTY', 'PEACH', 'FAIRY', 'SWIRL'];
const LOCAL_ROOM_PREFIX = 'sugar_glow_room_';
const MAX_ROOM_PLAYERS = 6;
const ROOM_TTL_MS = 1000 * 60 * 60 * 4;

export const CHEER_EMOJIS = ['👋', '💖', '✨', '🔥', '👏', '👑'];

export type TransportMode = 'firebase' | 'local' | 'bots';

export interface RoomSession {
  code: string;
  mode: TransportMode;
  playerId: string;
  firebaseNotice?: string;
}

let dbInstance: Firestore | null = null;
function getDb(): Firestore {
  if (!dbInstance) {
    const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
    dbInstance = getFirestore(app);
  }
  return dbInstance;
}

export function normalizeRoomCode(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

export function isValidRoomCodeFormat(raw: string): boolean {
  return /^[A-Z]{4,6}[0-9]{2}$/.test(normalizeRoomCode(raw));
}

export function generateRoomCode(): string {
  const word = ROOM_WORDS[Math.floor(Math.random() * ROOM_WORDS.length)];
  const digits = Math.floor(10 + Math.random() * 89);
  return `${word}${digits}`;
}

/**
 * Decodes transient kid-safe emoji cheers packed inside `avatar` as `"base|cheer"`
 * so we stay 100% compatible with existing Firestore security rules (`avatar <= 12`).
 */
export function parseAvatarCheer(raw: string): { baseAvatar: string; cheer: string | null } {
  const idx = raw.indexOf('|');
  if (idx === -1) return { baseAvatar: raw || '🧁', cheer: null };
  const baseAvatar = raw.slice(0, idx) || '🧁';
  const cheer = raw.slice(idx + 1) || null;
  return { baseAvatar, cheer };
}

export function getOrCreatePlayerId(): string {
  const key = 'sugar_glow_player_id';
  try {
    let id = sessionStorage.getItem(key);
    if (!id) {
      id = `pl_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
      sessionStorage.setItem(key, id);
    }
    return id;
  } catch {
    return `pl_${Math.random().toString(36).slice(2, 12)}`;
  }
}

// Local BroadcastChannel fallback for two-tab testing / offline / rules not yet merged
interface LocalRoomData {
  room: RaceRoom;
  players: Record<string, RacePlayer>;
}

const localChannel =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('sugar_glow_race_v1') : null;

// Same-tab pub/sub because BroadcastChannel & storage events never fire in the originating tab!
const localListeners = new Set<(code: string) => void>();

function readLocalRoom(code: string): LocalRoomData | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_ROOM_PREFIX}${code}`);
    return raw ? (JSON.parse(raw) as LocalRoomData) : null;
  } catch {
    return null;
  }
}

function writeLocalRoom(code: string, data: LocalRoomData): void {
  try {
    localStorage.setItem(`${LOCAL_ROOM_PREFIX}${code}`, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
  localChannel?.postMessage({ code, data });
  localListeners.forEach((fn) => fn(code));
}

function pruneExpiredLocalRooms(): void {
  try {
    const now = Date.now();
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(LOCAL_ROOM_PREFIX)) continue;
      const raw = localStorage.getItem(k);
      if (!raw) {
        toRemove.push(k);
        continue;
      }
      const parsed = JSON.parse(raw) as LocalRoomData;
      const exp = parsed.room?.expiresAt ?? (parsed.room?.createdAt || 0) + ROOM_TTL_MS;
      if (now > exp) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }
}

function makeBotPlayers(now: number): RacePlayer[] {
  return [
    {
      id: 'bot_sprinkle',
      name: 'Sprinkle Bot',
      avatar: '🧚',
      isHost: false,
      isBot: true,
      step: 'clean',
      progress: 100, // bots are always Ready in lobby!
      finished: false,
      finishTimeMs: null,
      qualityScore: null,
      speedBonus: null,
      totalScore: null,
      snapshot: null,
      updatedAt: now,
    },
    {
      id: 'bot_frosting',
      name: 'Frosting Belle',
      avatar: '🦄',
      isHost: false,
      isBot: true,
      step: 'clean',
      progress: 100,
      finished: false,
      finishTimeMs: null,
      qualityScore: null,
      speedBonus: null,
      totalScore: null,
      snapshot: null,
      updatedAt: now,
    },
  ];
}

export async function createRaceRoom(
  playerName: string,
  avatar: string,
  characterId: string,
  preferBots = false
): Promise<RoomSession> {
  pruneExpiredLocalRooms();
  const code = generateRoomCode();
  const playerId = getOrCreatePlayerId();
  const now = Date.now();
  const { baseAvatar } = parseAvatarCheer(avatar);

  const room: RaceRoom = {
    code,
    hostId: playerId,
    characterId,
    status: 'lobby',
    createdAt: now,
    startedAt: null,
    countdownEndsAt: null,
    expiresAt: now + ROOM_TTL_MS,
  };

  const me: RacePlayer = {
    id: playerId,
    name: playerName.trim().slice(0, 20) || 'Sugar Star',
    avatar: baseAvatar.slice(0, 12) || '🧁',
    isHost: true,
    isBot: false,
    step: 'clean',
    progress: 0,
    finished: false,
    finishTimeMs: null,
    qualityScore: null,
    speedBonus: null,
    totalScore: null,
    snapshot: null,
    updatedAt: now,
  };

  if (preferBots) {
    const bots = makeBotPlayers(now);
    writeLocalRoom(code, {
      room,
      players: {
        [me.id]: me,
        [bots[0].id]: bots[0],
        [bots[1].id]: bots[1],
      },
    });
    return { code, mode: 'bots', playerId };
  }

  // Try Firebase Firestore first!
  try {
    const db = getDb();
    await setDoc(doc(db, 'sugar_glow_rooms', code), room);
    await setDoc(doc(db, 'sugar_glow_rooms', code, 'players', playerId), me);
    return { code, mode: 'firebase', playerId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    writeLocalRoom(code, { room, players: { [me.id]: me } });
    return {
      code,
      mode: 'local',
      playerId,
      firebaseNotice: msg.toLowerCase().includes('permission')
        ? 'Live cloud rooms are waiting for Firebase rules — using Same-Device / Multi-Tab Race!'
        : 'Offline right now — using Same-Device / Multi-Tab Race!',
    };
  }
}

export async function joinRaceRoom(
  rawCode: string,
  playerName: string,
  avatar: string
): Promise<RoomSession | { error: string }> {
  const code = normalizeRoomCode(rawCode);
  if (!isValidRoomCodeFormat(code)) {
    return { error: 'Enter a candy room code like CAKE42!' };
  }

  const playerId = getOrCreatePlayerId();
  const now = Date.now();
  const cleanName = playerName.trim().slice(0, 20) || 'Candy Stylist';
  const { baseAvatar } = parseAvatarCheer(avatar);
  const cleanAvatar = baseAvatar.slice(0, 12) || '🍭';

  const makeJoiner = (isHost: boolean): RacePlayer => ({
    id: playerId,
    name: cleanName,
    avatar: cleanAvatar,
    isHost,
    isBot: false,
    step: 'clean',
    progress: 0,
    finished: false,
    finishTimeMs: null,
    qualityScore: null,
    speedBonus: null,
    totalScore: null,
    snapshot: null,
    updatedAt: now,
  });

  // Try Firestore
  try {
    const db = getDb();
    const roomSnap = await getDoc(doc(db, 'sugar_glow_rooms', code));
    if (roomSnap.exists()) {
      const roomData = roomSnap.data() as RaceRoom;
      if (roomData.expiresAt && now > roomData.expiresAt) {
        return { error: `Room "${code}" has expired. Ask the host to create a new room!` };
      }

      const playerRef = doc(db, 'sugar_glow_rooms', code, 'players', playerId);
      const existingPlayerSnap = await getDoc(playerRef);
      const alreadyInRoom = existingPlayerSnap.exists();

      if (!alreadyInRoom) {
        if (roomData.status === 'racing') {
          return {
            error: `Room "${code}" already started racing! Ask the host for a rematch or start a new room.`,
          };
        }
        if (roomData.status === 'countdown') {
          return { error: `Room "${code}" is starting right now! Try again in a moment.` };
        }
        const playersSnap = await getDocs(collection(db, 'sugar_glow_rooms', code, 'players'));
        if (playersSnap.size >= MAX_ROOM_PLAYERS) {
          return { error: `Room "${code}" is full (${MAX_ROOM_PLAYERS}/${MAX_ROOM_PLAYERS} stylists)!` };
        }
        await setDoc(playerRef, makeJoiner(playerId === roomData.hostId));
      } else {
        // Re-join existing room without touching immutable isHost / isBot flags!
        await updateDoc(playerRef, {
          name: cleanName,
          avatar: cleanAvatar,
          updatedAt: now,
        });
      }
      return { code, mode: 'firebase', playerId };
    }
  } catch {
    // fall through to local
  }

  const local = readLocalRoom(code);
  if (local) {
    const exp = local.room.expiresAt ?? local.room.createdAt + ROOM_TTL_MS;
    if (now > exp) {
      return { error: `Room "${code}" has expired. Start a fresh room!` };
    }
    const existing = local.players[playerId];
    if (!existing) {
      if (local.room.status === 'racing') {
        return {
          error: `Room "${code}" already started racing! Ask the host for a rematch or start a new room.`,
        };
      }
      if (local.room.status === 'countdown') {
        return { error: `Room "${code}" is starting right now!` };
      }
      if (Object.keys(local.players).length >= MAX_ROOM_PLAYERS) {
        return { error: `Room "${code}" is full (${MAX_ROOM_PLAYERS}/${MAX_ROOM_PLAYERS} stylists)!` };
      }
      local.players[playerId] = makeJoiner(playerId === local.room.hostId);
    } else {
      local.players[playerId] = {
        ...existing,
        name: cleanName,
        avatar: cleanAvatar,
        updatedAt: now,
      };
    }
    writeLocalRoom(code, local);
    return {
      code,
      mode: 'local',
      playerId,
      firebaseNotice: 'Joined via Same-Device / Multi-Tab Race channel!',
    };
  }

  return { error: `No room found with code "${code}". Check the code or start a new room!` };
}

export function subscribeToRoom(
  session: RoomSession,
  onUpdate: (room: RaceRoom | null, players: RacePlayer[]) => void
): () => void {
  if (session.mode === 'firebase') {
    const db = getDb();
    let currentRoom: RaceRoom | null = null;
    let currentPlayers: RacePlayer[] = [];

    const unsubRoom = onSnapshot(
      doc(db, 'sugar_glow_rooms', session.code),
      (snap) => {
        currentRoom = snap.exists() ? (snap.data() as RaceRoom) : null;
        onUpdate(currentRoom, currentPlayers);
      },
      () => onUpdate(currentRoom, currentPlayers)
    );

    const unsubPlayers = onSnapshot(
      collection(db, 'sugar_glow_rooms', session.code, 'players'),
      (snap) => {
        currentPlayers = snap.docs
          .map((d) => d.data() as RacePlayer)
          .sort((a, b) =>
            a.isHost === b.isHost ? a.name.localeCompare(b.name) : a.isHost ? -1 : 1
          );
        onUpdate(currentRoom, currentPlayers);
      },
      () => onUpdate(currentRoom, currentPlayers)
    );

    return () => {
      unsubRoom();
      unsubPlayers();
    };
  }

  // Local / bots subscription
  const emit = () => {
    const data = readLocalRoom(session.code);
    if (!data) {
      onUpdate(null, []);
      return;
    }
    const players = Object.values(data.players).sort((a, b) =>
      a.isHost === b.isHost ? a.name.localeCompare(b.name) : a.isHost ? -1 : 1
    );
    onUpdate(data.room, players);
  };

  emit();

  const onMsg = (ev: MessageEvent) => {
    if (ev.data?.code === session.code) emit();
  };
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === `${LOCAL_ROOM_PREFIX}${session.code}`) emit();
  };
  const onLocal = (c: string) => {
    if (c === session.code) emit();
  };
  localListeners.add(onLocal);
  localChannel?.addEventListener('message', onMsg);
  window.addEventListener('storage', onStorage);

  return () => {
    localListeners.delete(onLocal);
    localChannel?.removeEventListener('message', onMsg);
    window.removeEventListener('storage', onStorage);
  };
}

export function leaveLocalRoom(session: RoomSession): void {
  if (session.mode === 'firebase') return;
  const local = readLocalRoom(session.code);
  if (!local) return;
  if (local.room.hostId === session.playerId) return; // keep host room alive
  if (local.players[session.playerId]) {
    delete local.players[session.playerId];
    writeLocalRoom(session.code, local);
  }
}

export async function updateRoomCharacter(
  session: RoomSession,
  characterId: string
): Promise<void> {
  if (session.mode === 'firebase') {
    const db = getDb();
    await updateDoc(doc(db, 'sugar_glow_rooms', session.code), { characterId });
    return;
  }
  const local = readLocalRoom(session.code);
  if (local) {
    local.room.characterId = characterId;
    writeLocalRoom(session.code, local);
  }
}

export async function updateRoomStatus(
  session: RoomSession,
  status: RaceStatus,
  extra: Partial<Pick<RaceRoom, 'startedAt' | 'countdownEndsAt'>> = {}
): Promise<void> {
  if (session.mode === 'firebase') {
    const db = getDb();
    await updateDoc(doc(db, 'sugar_glow_rooms', session.code), { status, ...extra });
    return;
  }
  const local = readLocalRoom(session.code);
  if (local) {
    local.room = { ...local.room, status, ...extra };
    writeLocalRoom(session.code, local);
  }
}

export async function setPlayerReady(
  session: RoomSession,
  playerId: string,
  ready: boolean
): Promise<void> {
  await updatePlayerProgress(session, playerId, 'clean', ready ? 100 : 0);
}

const cheerClearTimers = new Map<string, number>();

export async function sendPlayerCheer(
  session: RoomSession,
  playerId: string,
  rawAvatar: string,
  cheer: string
): Promise<void> {
  const { baseAvatar } = parseAvatarCheer(rawAvatar);
  const packed = `${baseAvatar}|${cheer}`.slice(0, 12);
  const now = Date.now();

  const applyAvatar = async (val: string) => {
    if (session.mode === 'firebase') {
      try {
        const db = getDb();
        await updateDoc(doc(db, 'sugar_glow_rooms', session.code, 'players', playerId), {
          avatar: val,
          updatedAt: Date.now(),
        });
      } catch {
        // ignore transient error
      }
      return;
    }
    const local = readLocalRoom(session.code);
    if (local && local.players[playerId]) {
      local.players[playerId] = {
        ...local.players[playerId],
        avatar: val,
        updatedAt: now,
      };
      writeLocalRoom(session.code, local);
    }
  };

  await applyAvatar(packed);
  const key = `${session.code}:${playerId}`;
  const prev = cheerClearTimers.get(key);
  if (prev !== undefined) window.clearTimeout(prev);
  const t = window.setTimeout(() => {
    cheerClearTimers.delete(key);
    void applyAvatar(baseAvatar);
  }, 3500);
  cheerClearTimers.set(key, t);
}

export async function addBotsToRoom(session: RoomSession): Promise<void> {
  const now = Date.now();
  const bots = makeBotPlayers(now);

  if (session.mode === 'firebase') {
    const db = getDb();
    try {
      const playersSnap = await getDocs(collection(db, 'sugar_glow_rooms', session.code, 'players'));
      const existingIds = new Set(playersSnap.docs.map((d) => d.id));
      let count = playersSnap.size;
      for (const bot of bots) {
        if (existingIds.has(bot.id) || count >= MAX_ROOM_PLAYERS) continue;
        await setDoc(doc(db, 'sugar_glow_rooms', session.code, 'players', bot.id), bot);
        count++;
      }
    } catch {
      // ignore if offline
    }
    return;
  }

  const local = readLocalRoom(session.code);
  if (!local) return;
  let count = Object.keys(local.players).length;
  for (const bot of bots) {
    if (local.players[bot.id] || count >= MAX_ROOM_PLAYERS) continue;
    local.players[bot.id] = bot;
    count++;
  }
  writeLocalRoom(session.code, local);
}

export async function resetRoomForRematch(
  session: RoomSession,
  players: RacePlayer[]
): Promise<void> {
  const now = Date.now();
  const resetPatch = (p: RacePlayer): Partial<RacePlayer> => ({
    step: 'clean',
    progress: p.isBot ? 100 : 0,
    finished: false,
    finishTimeMs: null,
    qualityScore: null,
    speedBonus: null,
    totalScore: null,
    snapshot: null,
    avatar: parseAvatarCheer(p.avatar).baseAvatar,
    updatedAt: now,
  });

  if (session.mode === 'firebase') {
    const db = getDb();
    await updateDoc(doc(db, 'sugar_glow_rooms', session.code), {
      status: 'lobby',
      startedAt: null,
      countdownEndsAt: null,
    });
    await Promise.all(
      players.map((p) =>
        updateDoc(
          doc(db, 'sugar_glow_rooms', session.code, 'players', p.id),
          resetPatch(p)
        ).catch(() => {})
      )
    );
    return;
  }

  const local = readLocalRoom(session.code);
  if (!local) return;
  local.room = {
    ...local.room,
    status: 'lobby',
    startedAt: null,
    countdownEndsAt: null,
  };
  for (const p of Object.values(local.players)) {
    local.players[p.id] = { ...p, ...resetPatch(p) };
  }
  writeLocalRoom(session.code, local);
}

export async function updatePlayerProgress(
  session: RoomSession,
  playerId: string,
  step: RaceStep,
  progress: number
): Promise<void> {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  const now = Date.now();
  if (session.mode === 'firebase') {
    try {
      const db = getDb();
      await updateDoc(doc(db, 'sugar_glow_rooms', session.code, 'players', playerId), {
        step,
        progress: clamped,
        updatedAt: now,
      });
    } catch {
      // ignore transient network glitches during scrubbing
    }
    return;
  }
  const local = readLocalRoom(session.code);
  if (local && local.players[playerId]) {
    local.players[playerId] = {
      ...local.players[playerId],
      step,
      progress: clamped,
      updatedAt: now,
    };
    writeLocalRoom(session.code, local);
  }
}

export async function submitPlayerFinish(
  session: RoomSession,
  playerId: string,
  payload: {
    finishTimeMs: number;
    qualityScore: number;
    speedBonus: number;
    totalScore: number;
    snapshot: string | null;
  }
): Promise<void> {
  const now = Date.now();
  // Keep snapshot under Firestore rule limit (65KB)
  const safeSnapshot =
    payload.snapshot && payload.snapshot.length <= 64000 ? payload.snapshot : null;

  const patch: Partial<RacePlayer> = {
    step: 'done',
    progress: 100,
    finished: true,
    finishTimeMs: Math.max(0, Math.round(payload.finishTimeMs)),
    qualityScore: Math.max(0, Math.min(100, Math.round(payload.qualityScore))),
    speedBonus: Math.max(0, Math.min(50, Math.round(payload.speedBonus))),
    totalScore: Math.max(0, Math.min(150, Math.round(payload.totalScore))),
    snapshot: safeSnapshot,
    updatedAt: now,
  };

  if (session.mode === 'firebase') {
    try {
      const db = getDb();
      await updateDoc(
        doc(db, 'sugar_glow_rooms', session.code, 'players', playerId),
        patch
      );
    } catch {
      // fallback
    }
    return;
  }

  const local = readLocalRoom(session.code);
  if (local && local.players[playerId]) {
    local.players[playerId] = { ...local.players[playerId], ...patch };
    writeLocalRoom(session.code, local);
  }
}

export function startBotSimulation(session: RoomSession, bots: RacePlayer[]): () => void {
  const activeBots = bots.filter((b) => b.isBot);
  if (!activeBots.length) return () => {};

  const speeds = new Map<string, number>();
  const botProgress = new Map<string, number>();
  const botFinished = new Set<string>();
  const botCheerDone = new Set<string>();
  for (const b of activeBots) {
    speeds.set(
      b.id,
      b.id === 'bot_sprinkle' ? 1.35 + Math.random() * 0.45 : 1.05 + Math.random() * 0.55
    );
    botProgress.set(b.id, 0);
  }

  const startMs = Date.now();
  const interval = window.setInterval(() => {
    let allDone = true;

    for (const bot of activeBots) {
      if (botFinished.has(bot.id)) continue;
      allDone = false;
      const cur = botProgress.get(bot.id) ?? 0;
      const rate = speeds.get(bot.id) || 1.2;
      const next = Math.min(100, cur + rate * (0.8 + Math.random() * 0.7));
      botProgress.set(bot.id, next);
      const step: RaceStep =
        next < 26 ? 'clean' : next < 46 ? 'zits' : next < 70 ? 'mask' : next < 100 ? 'makeup' : 'done';

      if (next >= 100) {
        botFinished.add(bot.id);
        const elapsed = Date.now() - startMs;
        const qualityScore = Math.round(78 + Math.random() * 19);
        const speedBonus = computeSpeedBonus(elapsed);
        void submitPlayerFinish(session, bot.id, {
          finishTimeMs: elapsed,
          qualityScore,
          speedBonus,
          totalScore: Math.min(150, qualityScore + speedBonus),
          snapshot: null,
        });
        void sendPlayerCheer(
          session,
          bot.id,
          parseAvatarCheer(bot.avatar).baseAvatar,
          '👑'
        );
      } else {
        void updatePlayerProgress(session, bot.id, step, Math.round(next));
        if (next >= 48 && !botCheerDone.has(bot.id) && Math.random() < 0.35) {
          botCheerDone.add(bot.id);
          void sendPlayerCheer(
            session,
            bot.id,
            parseAvatarCheer(bot.avatar).baseAvatar,
            Math.random() < 0.5 ? '✨' : '💖'
          );
        }
      }
    }

    if (allDone) {
      window.clearInterval(interval);
    }
  }, 1100);

  return () => window.clearInterval(interval);
}

export function computeSpeedBonus(elapsedMs: number): number {
  const sec = elapsedMs / 1000;
  // Faster than 45s gets max 50, linearly scales down to 5 around 180s
  if (sec <= 45) return 50;
  if (sec >= 180) return 5;
  return Math.round(50 - ((sec - 45) / (180 - 45)) * 45);
}
