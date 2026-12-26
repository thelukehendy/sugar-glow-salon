import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Character,
  CharacterDraft,
  MakeoverScore,
  PlayerSave,
  RacePlayer,
  RaceRoom,
  RestorableSalonState,
  SavedCreation,
  ScreenId,
  ShopCategory,
  ShopItem,
  StepId,
} from './types';
import { CHARACTERS, getCharacterById } from './data/characters';
import { STYLE_PROMPTS } from './data/stylePrompts';
import {
  deleteCreation,
  deleteDraft,
  getAllCreations,
  getAllDrafts,
  saveCreation,
} from './data/creationsStore';
import {
  loadSave,
  needsCandyJobRescue,
  persistSave,
  resetSave,
} from './data/economyStore';
import { soundEngine } from './audio/soundEngine';
import { voiceEngine } from './audio/voiceEngine';
import { MainMenu } from './components/MainMenu';
import { ClientSelect } from './components/ClientSelect';
import { LookbookScreen } from './components/LookbookScreen';
import { SalonWorkspace } from './components/SalonWorkspace';
import { RevealScreen } from './components/RevealScreen';
import { CandyShopModal } from './components/CandyShopModal';
import { CandyCatchGame } from './components/CandyCatchGame';
import { MultiplayerLobby } from './components/MultiplayerLobby';
import { RacePodium } from './components/RacePodium';
import {
  addBotsToRoom,
  computeSpeedBonus,
  createRaceRoom,
  isValidRoomCodeFormat,
  joinRaceRoom,
  leaveLocalRoom,
  normalizeRoomCode,
  resetRoomForRematch,
  RoomSession,
  sendPlayerCheer,
  setPlayerReady,
  startBotSimulation,
  submitPlayerFinish,
  subscribeToRoom,
  updatePlayerProgress,
  updateRoomCharacter,
  updateRoomStatus,
} from './multiplayer/roomService';

const AMBIENT_BUBBLES = Array.from({ length: 14 }).map((_, i) => ({
  id: i,
  left: `${(i * 7.4 + 4) % 96}%`,
  size: 16 + (i % 5) * 14,
  duration: 12 + (i % 6) * 3,
  delay: -(i * 2.1),
}));

export default function App() {
  const [save, setSave] = useState<PlayerSave>(() => loadSave());
  const [screen, setScreen] = useState<ScreenId>('menu');
  const [activeChar, setActiveChar] = useState<Character>(CHARACTERS[0]);
  const [lastScore, setLastScore] = useState<MakeoverScore | null>(null);
  const [lastSnapshot, setLastSnapshot] = useState<string>('');
  const [draftsByChar, setDraftsByChar] = useState<Record<string, CharacterDraft>>({});
  const [creations, setCreations] = useState<SavedCreation[]>([]);
  const [activeDraft, setActiveDraft] = useState<RestorableSalonState | null>(null);
  const [editingCreationId, setEditingCreationId] = useState<string | null>(null);
  const [lastSavedCreation, setLastSavedCreation] = useState<SavedCreation | null>(null);
  const [lastWasUpdate, setLastWasUpdate] = useState(false);
  const [salonKey, setSalonKey] = useState(0);
  const [shopOpen, setShopOpen] = useState(false);
  const [shopCategory, setShopCategory] = useState<ShopCategory>('cleanser');
  const [catchGameOpen, setCatchGameOpen] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [currentTrackTitle, setCurrentTrackTitle] = useState(() => soundEngine.getCurrentTrack().title);

  // Multiplayer race state
  const [raceSession, setRaceSession] = useState<RoomSession | null>(null);
  const [raceRoom, setRaceRoom] = useState<RaceRoom | null>(null);
  const [racePlayers, setRacePlayers] = useState<RacePlayer[]>([]);
  const [lobbyError, setLobbyError] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [startingRace, setStartingRace] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [raceRewardCoins, setRaceRewardCoins] = useState(0);
  const botStopRef = useRef<(() => void) | null>(null);
  const raceUnsubRef = useRef<(() => void) | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const progressThrottleRef = useRef(0);
  const lastBeepSecRef = useRef<number | null>(null);
  const racePlayersRef = useRef<RacePlayer[]>([]);
  racePlayersRef.current = racePlayers;
  const raceSessionRef = useRef<RoomSession | null>(null);
  raceSessionRef.current = raceSession;

  // Detect ?race=CODE invite link on load and jump straight to Multiplayer Lobby!
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get('race');
      if (raw && isValidRoomCodeFormat(raw)) {
        setInviteCode(normalizeRoomCode(raw));
        setScreen('lobby');
        params.delete('race');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // ignore URL parsing errors
    }
  }, []);

  // Synchronized countdown ticker for BOTH host and guests (driven by room.countdownEndsAt)
  useEffect(() => {
    if (raceRoom?.status !== 'countdown' || !raceRoom.countdownEndsAt) {
      if (raceRoom?.status !== 'countdown') {
        setCountdown(null);
        lastBeepSecRef.current = null;
      }
      return;
    }

    const tick = () => {
      const secs = Math.max(0, Math.ceil((raceRoom.countdownEndsAt! - Date.now()) / 1000));
      setCountdown(secs);
      if (lastBeepSecRef.current !== secs) {
        lastBeepSecRef.current = secs;
        soundEngine.playCountdownBeep(secs <= 0);
      }
    };
    tick();
    const id = window.setInterval(tick, 180);
    return () => window.clearInterval(id);
  }, [raceRoom?.status, raceRoom?.countdownEndsAt]);

  // Load persisted in-progress drafts & saved Lookbook creations from IndexedDB
  useEffect(() => {
    let alive = true;
    void Promise.all([getAllDrafts(), getAllCreations()]).then(([draftList, creationList]) => {
      if (!alive) return;
      const map: Record<string, CharacterDraft> = {};
      for (const d of draftList) map[d.characterId] = d;
      setDraftsByChar(map);
      setCreations(creationList);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Sync audio preferences
  useEffect(() => {
    soundEngine.musicEnabled = save.settings.musicEnabled;
    soundEngine.sfxEnabled = save.settings.sfxEnabled;
    voiceEngine.voiceEnabled = save.settings.voiceEnabled;
    persistSave(save);
  }, [save]);

  // First gesture starts fairytale music gently
  useEffect(() => {
    const wake = () => {
      soundEngine.init();
      window.removeEventListener('pointerdown', wake);
    };
    window.addEventListener('pointerdown', wake);
    return () => window.removeEventListener('pointerdown', wake);
  }, []);

  // Cleanup multiplayer subscriptions & timers on unmount
  useEffect(() => {
    return () => {
      raceUnsubRef.current?.();
      botStopRef.current?.();
      if (countdownTimerRef.current !== null) window.clearInterval(countdownTimerRef.current);
    };
  }, []);

  const updateSave = useCallback((fn: (prev: PlayerSave) => PlayerSave) => {
    setSave((prev) => {
      const next = fn(prev);
      persistSave(next);
      return next;
    });
  }, []);

  const handleBuyItem = (item: ShopItem) => {
    if (save.coins < item.cost) return;
    updateSave((prev) => {
      if (prev.coins < item.cost) return prev;
      if (item.permanent) {
        return {
          ...prev,
          coins: prev.coins - item.cost,
          unlockedPermanent: { ...prev.unlockedPermanent, [item.id]: true },
        };
      }
      return {
        ...prev,
        coins: prev.coins - item.cost,
        inventory: {
          ...prev.inventory,
          [item.id]: (prev.inventory[item.id] ?? 0) + item.usesPerPack,
        },
      };
    });
    soundEngine.playCoinClink(3);
    voiceEngine.react(activeChar, 'shop_buy', 1200);
  };

  const handleConsumeSupply = useCallback(
    (itemId: string) => {
      updateSave((prev) => {
        const cur = prev.inventory[itemId] ?? 0;
        if (cur <= 0) return prev;
        return {
          ...prev,
          inventory: { ...prev.inventory, [itemId]: cur - 1 },
        };
      });
    },
    [updateSave]
  );

  const attachRoomSubscription = (session: RoomSession) => {
    raceUnsubRef.current?.();
    botStopRef.current?.();
    raceUnsubRef.current = subscribeToRoom(session, (room, players) => {
      setRaceRoom(room);
      setRacePlayers(players);
      if (room?.status === 'racing') {
        setCountdown(null);
        setStartingRace(false);
        setActiveChar(getCharacterById(room.characterId));
        setScreen((cur) => (cur === 'lobby' ? 'salon' : cur));
      } else if (room?.status === 'lobby') {
        setStartingRace(false);
        setScreen((cur) => (cur === 'podium' ? 'lobby' : cur));
      }
    });
  };

  const leaveRace = () => {
    if (raceSessionRef.current) {
      leaveLocalRoom(raceSessionRef.current);
    }
    raceUnsubRef.current?.();
    botStopRef.current?.();
    if (countdownTimerRef.current !== null) {
      window.clearTimeout(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    raceUnsubRef.current = null;
    botStopRef.current = null;
    setRaceSession(null);
    setRaceRoom(null);
    setRacePlayers([]);
    setCountdown(null);
    setStartingRace(false);
    setLobbyError('');
  };

  const handleCreateRoom = async (charId: string, bots: boolean) => {
    setLobbyError('');
    const session = await createRaceRoom(save.playerName || 'Sugar Star', save.playerAvatar, charId, bots);
    setRaceSession(session);
    attachRoomSubscription(session);
  };

  const handleJoinRoom = async (code: string) => {
    setLobbyError('');
    const res = await joinRaceRoom(code, save.playerName || 'Candy Stylist', save.playerAvatar);
    if ('error' in res) {
      setLobbyError(res.error);
      return;
    }
    setInviteCode('');
    setRaceSession(res);
    attachRoomSubscription(res);
  };

  const handleToggleReady = (ready: boolean) => {
    if (!raceSession) return;
    void setPlayerReady(raceSession, raceSession.playerId, ready);
  };

  const handleAddBots = () => {
    if (!raceSession) return;
    void addBotsToRoom(raceSession);
  };

  const handleSendCheer = (cheer: string) => {
    if (!raceSession) return;
    const me = racePlayersRef.current.find((p) => p.id === raceSession.playerId);
    const av = me ? me.avatar : save.playerAvatar;
    void sendPlayerCheer(raceSession, raceSession.playerId, av, cheer);
  };

  const handleRematch = async () => {
    if (!raceSession) return;
    botStopRef.current?.();
    botStopRef.current = null;
    await resetRoomForRematch(raceSession, racePlayersRef.current);
    setScreen('lobby');
  };

  const handleStartRace = async () => {
    if (!raceSession || startingRace || countdown !== null) return;
    setStartingRace(true);
    const endsAt = Date.now() + 3100;
    await updateRoomStatus(raceSession, 'countdown', { countdownEndsAt: endsAt });

    if (countdownTimerRef.current !== null) window.clearTimeout(countdownTimerRef.current);
    countdownTimerRef.current = window.setTimeout(async () => {
      countdownTimerRef.current = null;
      const curPlayers = racePlayersRef.current;
      // Clear lobby "Ready" (100%) flags back to 0% before racing!
      await Promise.all(
        curPlayers
          .filter((p) => !p.isBot && p.progress > 0)
          .map((p) => updatePlayerProgress(raceSession, p.id, 'clean', 0))
      );
      await updateRoomStatus(raceSession, 'racing', {
        startedAt: Date.now(),
        countdownEndsAt: null,
      });
      const bots = curPlayers.filter((p) => p.isBot);
      if (bots.length > 0) {
        botStopRef.current = startBotSimulation(raceSession, bots);
      }
      setStartingRace(false);
    }, 3150);
  };

  const handleRaceProgress = useCallback(
    (step: StepId, progress: number, immediate = false) => {
      if (!raceSession || !raceRoom || raceRoom.status !== 'racing') return;
      const now = Date.now();
      if (!immediate && now - progressThrottleRef.current < 900) return;
      progressThrottleRef.current = now;
      void updatePlayerProgress(raceSession, raceSession.playerId, step, progress);
    },
    [raceSession, raceRoom]
  );

  const handleDraftSaved = useCallback((draft: CharacterDraft) => {
    setDraftsByChar((prev) => ({ ...prev, [draft.characterId]: draft }));
  }, []);

  const handleStartFresh = (char: Character) => {
    leaveRace();
    void deleteDraft(char.id);
    setDraftsByChar((prev) => {
      if (!prev[char.id]) return prev;
      const next = { ...prev };
      delete next[char.id];
      return next;
    });
    setActiveChar(char);
    setActiveDraft(null);
    setEditingCreationId(null);
    setSalonKey((k) => k + 1);
    setScreen('salon');
  };

  const handleResumeDraft = (char: Character, draft: CharacterDraft) => {
    leaveRace();
    setActiveChar(char);
    setActiveDraft(draft.state);
    setEditingCreationId(null);
    setSalonKey((k) => k + 1);
    setScreen('salon');
  };

  const handleEditCreation = (creation: SavedCreation) => {
    leaveRace();
    setActiveChar(getCharacterById(creation.characterId));
    setActiveDraft(creation.state);
    setEditingCreationId(creation.id);
    setSalonKey((k) => k + 1);
    setScreen('salon');
  };

  const handleDeleteDraft = (characterId: string) => {
    void deleteDraft(characterId);
    setDraftsByChar((prev) => {
      const next = { ...prev };
      delete next[characterId];
      return next;
    });
  };

  const handleDeleteCreation = (id: string) => {
    void deleteCreation(id);
    setCreations((prev) => prev.filter((c) => c.id !== id));
    setLastSavedCreation((prev) => (prev?.id === id ? null : prev));
  };

  const handleFinishMakeover = async (
    score: MakeoverScore,
    fullSnap: string,
    thumbSnap: string,
    restorableState: RestorableSalonState
  ) => {
    setLastScore(score);
    setLastSnapshot(fullSnap);

    // Save or update creation in persistent My Lookbook gallery (IndexedDB)
    const now = Date.now();
    const existing = editingCreationId
      ? creations.find((c) => c.id === editingCreationId)
      : undefined;
    const styleObj = STYLE_PROMPTS.find((s) => s.id === restorableState.selectedStyleId);
    const saved: SavedCreation = {
      id: existing ? existing.id : `look_${now}_${Math.random().toString(36).slice(2, 7)}`,
      characterId: activeChar.id,
      characterName: activeChar.name,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
      stars: score.overallStars,
      qualityScore: score.qualityScore,
      styleId: restorableState.selectedStyleId,
      styleName: styleObj ? styleObj.name : activeChar.favoriteStyle,
      snapshotDataUrl: fullSnap,
      state: restorableState,
    };
    await saveCreation(saved);
    setCreations((prev) => {
      const filtered = prev.filter((c) => c.id !== saved.id);
      return [saved, ...filtered].slice(0, 60);
    });
    setLastSavedCreation(saved);
    setLastWasUpdate(Boolean(existing));

    if (!raceSession) {
      void deleteDraft(activeChar.id);
      setDraftsByChar((prev) => {
        if (!prev[activeChar.id]) return prev;
        const next = { ...prev };
        delete next[activeChar.id];
        return next;
      });
    }

    // Update save coins, stars & best score
    updateSave((prev) => {
      const prevBest = prev.bestScores[activeChar.id];
      const nextBest =
        !prevBest || score.qualityScore >= prevBest.score
          ? { stars: score.overallStars, score: score.qualityScore }
          : prevBest;
      return {
        ...prev,
        coins: prev.coins + score.totalCoins,
        totalStars: prev.totalStars + score.overallStars,
        completedCount: prev.completedCount + 1,
        bestScores: { ...prev.bestScores, [activeChar.id]: nextBest },
      };
    });

    if (raceSession && raceRoom && raceRoom.status === 'racing') {
      const elapsedMs = Math.max(1000, Date.now() - (raceRoom.startedAt || Date.now()));
      const speedBonus = computeSpeedBonus(elapsedMs);
      const totalScore = Math.min(150, score.qualityScore + speedBonus);

      await submitPlayerFinish(raceSession, raceSession.playerId, {
        finishTimeMs: elapsedMs,
        qualityScore: score.qualityScore,
        speedBonus,
        totalScore,
        snapshot: thumbSnap || null,
      });

      // Award podium bonus based on rank (require quality >= 30 for full 1st-place trophy bonus!)
      const othersBeaten = racePlayers.filter(
        (p) => p.id !== raceSession.playerId && (!p.finished || (p.totalScore ?? 0) < totalScore)
      ).length;
      const placeBonus =
        score.qualityScore < 30
          ? 20
          : othersBeaten >= 2
            ? 60
            : othersBeaten === 1
              ? 40
              : 25;
      setRaceRewardCoins(placeBonus);
      updateSave((prev) => ({ ...prev, coins: prev.coins + placeBonus }));
      setScreen('podium');
      return;
    }

    setScreen('reveal');
  };

  const toggleSetting = (key: 'musicEnabled' | 'sfxEnabled' | 'voiceEnabled') => {
    soundEngine.init();
    const nextVal = !save.settings[key];
    if (key === 'musicEnabled') soundEngine.setMusicEnabled(nextVal);
    if (key === 'sfxEnabled') soundEngine.setSfxEnabled(nextVal);
    if (key === 'voiceEnabled') {
      voiceEngine.voiceEnabled = nextVal;
      if (!nextVal) voiceEngine.stop();
    }
    updateSave((prev) => ({
      ...prev,
      settings: { ...prev.settings, [key]: nextVal },
    }));
    soundEngine.playPop(nextVal ? 1.15 : 0.8);
  };

  const openShop = (cat: ShopCategory = 'cleanser') => {
    setShopCategory(cat);
    setShopOpen(true);
  };

  return (
    <div className="app-root">
      <div
        className="candyland-backdrop"
        style={{ backgroundImage: "url('./images/candyland-bg.jpg')" }}
      />

      <div className="ambient-bubbles" aria-hidden="true">
        {AMBIENT_BUBBLES.map((b) => (
          <div
            key={b.id}
            className="bubble-dot"
            style={{
              left: b.left,
              width: b.size,
              height: b.size,
              animationDuration: `${b.duration}s`,
              animationDelay: `${b.delay}s`,
            }}
          />
        ))}
      </div>

      {/* Persistent Candy Top HUD */}
      <header className="top-hud">
        <div className="hud-group">
          <button
            className="hud-pill coin-pill"
            onMouseEnter={() => soundEngine.playHover()}
            onClick={() => {
              soundEngine.playPop(1.08);
              openShop('cleanser');
            }}
            title="Open Candy Supply Shop"
          >
            <span>🍬</span>
            <span>{save.coins}</span>
          </button>
          <div className="hud-pill">
            <span>⭐</span>
            <span>{save.totalStars}</span>
          </div>
          {needsCandyJobRescue(save) && (
            <button
              className="candy-btn btn-sky btn-sm"
              onClick={() => {
                soundEngine.playPop(1.1);
                setCatchGameOpen(true);
              }}
            >
              🍭 Earn Free Coins!
            </button>
          )}
        </div>

        <div className="hud-group">
          <button
            className={`icon-btn ${save.settings.musicEnabled ? '' : 'muted'}`}
            onClick={() => toggleSetting('musicEnabled')}
            title="Toggle Fairytale Music"
          >
            {save.settings.musicEnabled ? '🎵' : '🔇'}
          </button>
          <button
            className={`icon-btn ${save.settings.sfxEnabled ? '' : 'muted'}`}
            onClick={() => toggleSetting('sfxEnabled')}
            title="Toggle Pop Sounds"
          >
            {save.settings.sfxEnabled ? '🔔' : '🔕'}
          </button>
          <button
            className={`icon-btn ${save.settings.voiceEnabled ? '' : 'muted'}`}
            onClick={() => toggleSetting('voiceEnabled')}
            title="Toggle Kid Voices"
          >
            {save.settings.voiceEnabled ? '🗣️' : '🤫'}
          </button>
          <button
            className="icon-btn"
            onClick={() => {
              soundEngine.playPop(0.95);
              setShowResetConfirm(true);
            }}
            title="Reset Save Progress"
          >
            ⚙️
          </button>
        </div>
      </header>

      {/* Active Screen */}
      {screen === 'menu' && (
        <MainMenu
          savedCount={creations.length + Object.keys(draftsByChar).length}
          onPlay={() => setScreen('clients')}
          onOpenLookbook={() => setScreen('lookbook')}
          onMultiplayer={() => setScreen('lobby')}
          onOpenShop={() => openShop('cleanser')}
        />
      )}

      {screen === 'clients' && (
        <ClientSelect
          save={save}
          draftsByChar={draftsByChar}
          savedCount={creations.length + Object.keys(draftsByChar).length}
          onResume={handleResumeDraft}
          onStartFresh={handleStartFresh}
          onOpenLookbook={() => setScreen('lookbook')}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'lookbook' && (
        <LookbookScreen
          drafts={Object.values(draftsByChar).sort((a, b) => b.updatedAt - a.updatedAt)}
          creations={creations}
          onResumeDraft={(draft) => handleResumeDraft(getCharacterById(draft.characterId), draft)}
          onDeleteDraft={handleDeleteDraft}
          onEditCreation={handleEditCreation}
          onDeleteCreation={handleDeleteCreation}
          onStartNew={() => setScreen('clients')}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'salon' && (
        <SalonWorkspace
          key={`${activeChar.id}-${salonKey}-${raceRoom?.code || 'solo'}`}
          character={activeChar}
          save={save}
          initialDraft={raceRoom ? null : activeDraft}
          editingCreationId={raceRoom ? null : editingCreationId}
          onDraftSaved={handleDraftSaved}
          raceRoom={raceRoom}
          racePlayers={racePlayers}
          raceStartMs={raceRoom?.startedAt}
          myPlayerId={raceSession?.playerId}
          onRaceProgress={raceRoom ? handleRaceProgress : undefined}
          onSendCheer={raceRoom ? handleSendCheer : undefined}
          onConsumeSupply={handleConsumeSupply}
          onBuyQuick={handleBuyItem}
          onOpenShop={openShop}
          onFinishMakeover={handleFinishMakeover}
          onBack={() => {
            if (raceSession) {
              leaveRace();
              setScreen('lobby');
            } else {
              setScreen('clients');
            }
          }}
          onGoLookbook={() => {
            leaveRace();
            setScreen('lookbook');
          }}
          onGoMenu={() => {
            leaveRace();
            setScreen('menu');
          }}
        />
      )}

      {screen === 'reveal' && lastScore && (
        <RevealScreen
          character={activeChar}
          score={lastScore}
          snapshotDataUrl={lastSnapshot}
          isUpdatedLook={lastWasUpdate}
          onKeepEditing={() => {
            if (lastSavedCreation) {
              handleEditCreation(lastSavedCreation);
            } else {
              setScreen('clients');
            }
          }}
          onOpenLookbook={() => setScreen('lookbook')}
          onNextClient={() => setScreen('clients')}
          onOpenShop={() => openShop('accessory')}
          onMenu={() => setScreen('menu')}
        />
      )}

      {screen === 'lobby' && (
        <MultiplayerLobby
          playerName={save.playerName}
          playerAvatar={save.playerAvatar}
          session={raceSession}
          room={raceRoom}
          players={racePlayers}
          errorMsg={lobbyError}
          countdown={countdown}
          initialInviteCode={inviteCode}
          isStartingRace={startingRace}
          onUpdateProfile={(playerName, playerAvatar) =>
            updateSave((prev) => ({ ...prev, playerName, playerAvatar }))
          }
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onPickCharacter={(charId) => {
            if (raceSession) updateRoomCharacter(raceSession, charId);
          }}
          onToggleReady={handleToggleReady}
          onAddBots={handleAddBots}
          onSendCheer={handleSendCheer}
          onStartRace={handleStartRace}
          onBack={() => {
            leaveRace();
            setScreen('menu');
          }}
        />
      )}

      {screen === 'podium' && raceSession && (
        <RacePodium
          players={racePlayers}
          myPlayerId={raceSession.playerId}
          rewardCoins={raceRewardCoins}
          isHost={Boolean(raceRoom && raceRoom.hostId === raceSession.playerId)}
          roomCode={raceSession.code}
          onRematch={() => void handleRematch()}
          onSendCheer={handleSendCheer}
          onOpenLookbook={() => {
            leaveRace();
            setScreen('lookbook');
          }}
          onRaceAgain={() => {
            leaveRace();
            setScreen('lobby');
          }}
          onMenu={() => {
            leaveRace();
            setScreen('menu');
          }}
        />
      )}

      {/* Modals */}
      {shopOpen && (
        <CandyShopModal
          save={save}
          initialCategory={shopCategory}
          onBuy={handleBuyItem}
          onOpenCatchGame={() => {
            setShopOpen(false);
            setCatchGameOpen(true);
          }}
          onClose={() => setShopOpen(false)}
        />
      )}

      {catchGameOpen && (
        <CandyCatchGame
          onEarnCoins={(coins) =>
            updateSave((prev) => ({ ...prev, coins: prev.coins + coins }))
          }
          onClose={() => setCatchGameOpen(false)}
        />
      )}

      {showResetConfirm && (
        <div
          className="modal-backdrop"
          onClick={() => {
            setConfirmingReset(false);
            setShowResetConfirm(false);
          }}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 380, padding: 20, textAlign: 'center', gap: 12 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.4rem' }}>
              ⚙️ Salon Settings
            </h3>
            <div style={{ fontSize: '0.88rem', color: '#7c4d84', fontWeight: 700 }}>
              Now Playing: 🎵 {currentTrackTitle}
            </div>
            <button
              className="candy-btn btn-sky btn-sm"
              onClick={() => {
                const next = soundEngine.nextTrack(true);
                setCurrentTrackTitle(next.title);
              }}
            >
              ⏭️ Next Song
            </button>
            <div style={{ fontSize: '0.72rem', color: '#8f5d96', lineHeight: 1.35 }}>
              Music: &ldquo;Carefree&rdquo; &amp; &ldquo;Whimsy Groove&rdquo; by Kevin MacLeod
              (incompetech.com), CC BY 4.0
            </div>
            <div style={{ fontSize: '0.88rem', color: '#7c4d84', fontWeight: 700 }}>
              Makeovers completed: {save.completedCount} • Starting coins: 200
            </div>
            {!confirmingReset ? (
              <button
                className="candy-btn btn-sm"
                onClick={() => {
                  soundEngine.playPop(0.95);
                  setConfirmingReset(true);
                }}
              >
                Reset Coins &amp; Progress
              </button>
            ) : (
              <div
                style={{
                  padding: 10,
                  borderRadius: 16,
                  background: '#fff0f6',
                  border: '2px solid #ff9ad5',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: '0.85rem', fontWeight: 800, color: '#9d174d' }}>
                  Reset all coins, stars &amp; shop items?
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                  <button
                    className="candy-btn btn-sm"
                    onClick={() => {
                      const fresh = resetSave();
                      setSave(fresh);
                      setConfirmingReset(false);
                      setShowResetConfirm(false);
                      soundEngine.playPop(0.9);
                    }}
                  >
                    Yes, Reset
                  </button>
                  <button
                    className="candy-btn btn-soft btn-sm"
                    onClick={() => {
                      soundEngine.playPop(1.0);
                      setConfirmingReset(false);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            <button
              className="candy-btn btn-soft btn-sm"
              onClick={() => {
                setConfirmingReset(false);
                setShowResetConfirm(false);
              }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
