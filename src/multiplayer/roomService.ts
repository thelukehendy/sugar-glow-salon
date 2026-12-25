import { initializeApp, getApps } from 'firebase/app';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  updateDoc,
  collection,
  onSnapshot,
  Firestore,
} from 'firebase/firestore';
import { firebaseConfig } from './firebaseConfig';
import { RacePlayer, RaceRoom, RaceStatus, RaceStep } from '../types';

const ROOM_WORDS = ['CAKE', 'GUMMY', 'BERRY', 'SUGAR', 'MINTY', 'PEACH', 'FAIRY', 'SWIRL'];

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

export function generateRoomCode(): string {
  const word = ROOM_WORDS[Math.floor(Math.random() * ROOM_WORDS.length)];
  const digits = Math.floor(10 + Math.random() * 89);
  return `${word}${digits}`;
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
    const raw = localStorage.getItem(`sugar_glow_room_${code}`);
    return raw ? (JSON.parse(raw) as LocalRoomData) : null;
  } catch {
    return null;
  }
}

function writeLocalRoom(code: string, data: LocalRoomData): void {
  try {
    localStorage.setItem(`sugar_glow_room_${code}`, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
  localChannel?.postMessage({ code, data });
  localListeners.forEach((fn) => fn(code));
}

export async function createRaceRoom(
  playerName: string,
  avatar: string,
  characterId: string,
  preferBots = false
): Promise<RoomSession> {
  const code = generateRoomCode();
  const playerId = getOrCreatePlayerId();
  const now = Date.now();

  const room: RaceRoom = {
    code,
    hostId: playerId,
    characterId,
    status: 'lobby',
    createdAt: now,
    startedAt: null,
    countdownEndsAt: null,
    expiresAt: now + 1000 * 60 * 60 * 4,
  };

  const me: RacePlayer = {
    id: playerId,
    name: playerName.trim().slice(0, 20) || 'Sugar Star',
    avatar: avatar.slice(0, 12) || '🧁',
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
    const bots: RacePlayer[] = [
      {
        id: 'bot_sprinkle',
        name: 'Sprinkle Bot',
        avatar: '🧚',
        isHost: false,
        isBot: true,
        step: 'clean',
        progress: 0,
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
        progress: 0,
        finished: false,
        finishTimeMs: null,
        qualityScore: null,
        speedBonus: null,
        totalScore: null,
        snapshot: null,
        updatedAt: now,
      },
    ];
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
        ? 'Firestore rules for sugar_glow_rooms are not merged yet — switched to Local Same-Device / Multi-Tab Race!'
        : 'Offline right now — switched to Local Same-Device / Multi-Tab Race!',
    };
  }
}

export async function joinRaceRoom(
  rawCode: string,
  playerName: string,
  avatar: string
): Promise<RoomSession | { error: string }> {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z]{4,6}[0-9]{2}$/.test(code)) {
    return { error: 'Enter a candy room code like CAKE42!' };
  }

  const playerId = getOrCreatePlayerId();
  const now = Date.now();
  const me: RacePlayer = {
    id: playerId,
    name: playerName.trim().slice(0, 20) || 'Candy Stylist',
    avatar: avatar.slice(0, 12) || '🍭',
    isHost: false,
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

  // Try Firestore
  try {
    const db = getDb();
    const roomSnap = await getDoc(doc(db, 'sugar_glow_rooms', code));
    if (roomSnap.exists()) {
      await setDoc(doc(db, 'sugar_glow_rooms', code, 'players', playerId), me);
      return { code, mode: 'firebase', playerId };
    }
  } catch {
    // fall through to local
  }

  const local = readLocalRoom(code);
  if (local) {
    local.players[playerId] = me;
    writeLocalRoom(code, local);
    return {
      code,
      mode: 'local',
      playerId,
      firebaseNotice: 'Joined via Local Same-Device / Multi-Tab channel!',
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
          .sort((a, b) => (a.isHost === b.isHost ? a.name.localeCompare(b.name) : a.isHost ? -1 : 1));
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
    if (ev.key === `sugar_glow_room_${session.code}`) emit();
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

export function startBotSimulation(session: RoomSession): () => void {
  if (session.mode !== 'bots') return () => {};

  const speeds = new Map<string, number>([
    ['bot_sprinkle', 1.35 + Math.random() * 0.45],
    ['bot_frosting', 1.05 + Math.random() * 0.55],
  ]);

  const startMs = Date.now();
  const interval = window.setInterval(() => {
    const local = readLocalRoom(session.code);
    if (!local || local.room.status !== 'racing') return;

    let anyChanged = false;
    for (const botId of ['bot_sprinkle', 'bot_frosting']) {
      const bot = local.players[botId];
      if (!bot || bot.finished) continue;

      const rate = speeds.get(botId) || 1.2;
      const next = Math.min(100, bot.progress + rate * (0.8 + Math.random() * 0.7));
      const step: RaceStep =
        next < 26 ? 'clean' : next < 46 ? 'zits' : next < 70 ? 'mask' : next < 100 ? 'makeup' : 'done';

      bot.progress = Math.round(next);
      bot.step = step;
      bot.updatedAt = Date.now();
      anyChanged = true;

      if (next >= 100) {
        const elapsed = Date.now() - startMs;
        const qualityScore = Math.round(78 + Math.random() * 19);
        const speedBonus = computeSpeedBonus(elapsed);
        bot.finished = true;
        bot.finishTimeMs = elapsed;
        bot.qualityScore = qualityScore;
        bot.speedBonus = speedBonus;
        bot.totalScore = Math.min(150, qualityScore + speedBonus);
      }
    }

    if (anyChanged) {
      writeLocalRoom(session.code, local);
    }
  }, 900);

  return () => window.clearInterval(interval);
}

export function computeSpeedBonus(elapsedMs: number): number {
  const sec = elapsedMs / 1000;
  // Faster than 45s gets max 50, linearly scales down to 5 around 180s
  if (sec <= 45) return 50;
  if (sec >= 180) return 5;
  return Math.round(50 - ((sec - 45) / (180 - 45)) * 45);
}
