import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessoryId,
  Character,
  CharacterDraft,
  MakeoverScore,
  MakeupToolId,
  PlayerSave,
  RacePlayer,
  RaceRoom,
  RestorableSalonState,
  ShopCategory,
  ShopItem,
  StampId,
  StepId,
} from '../types';
import { FaceStage3D, FaceStage3DHandle, FocusAreaId } from './FaceStage3D';
import { computeSpeedBonus, parseAvatarCheer } from '../multiplayer/roomService';
import { saveDraft } from '../data/creationsStore';
import { getItemsByCategory, getShopItem } from '../data/shopItems';
import { STAMP_META, STYLE_PROMPTS } from '../data/stylePrompts';
import { soundEngine } from '../audio/soundEngine';
import { SpeechBubbleEvent, voiceEngine } from '../audio/voiceEngine';
import { calculateMakeoverScore } from '../utils/scoring';

interface SalonWorkspaceProps {
  character: Character;
  save: PlayerSave;
  initialDraft?: RestorableSalonState | null;
  editingCreationId?: string | null;
  onDraftSaved?: (draft: CharacterDraft) => void;
  raceRoom?: RaceRoom | null;
  racePlayers?: RacePlayer[];
  raceStartMs?: number | null;
  myPlayerId?: string;
  onRaceProgress?: (step: StepId, progress: number, immediate?: boolean) => void;
  onSendCheer?: (cheer: string) => void;
  onConsumeSupply: (itemId: string) => void;
  onBuyQuick: (item: ShopItem) => void;
  onOpenShop: (cat: ShopCategory) => void;
  onFinishMakeover: (
    score: MakeoverScore,
    snapshotDataUrl: string,
    thumbDataUrl: string,
    restorableState: RestorableSalonState
  ) => void;
  onBack: () => void;
  onGoLookbook: () => void;
  onGoMenu: () => void;
}

const STEP_META: Array<{ id: StepId; label: string; shortLabel: string; icon: string }> = [
  { id: 'clean', label: '1. Clean', shortLabel: 'Clean', icon: '🫧' },
  { id: 'zits', label: '2. Clear Zits', shortLabel: 'Zits', icon: '🩹' },
  { id: 'mask', label: '3. Face Mask', shortLabel: 'Mask', icon: '🍓' },
  { id: 'makeup', label: '4. Makeup', shortLabel: 'Glam', icon: '💄' },
];

const ACCESSORY_SHORT_LABELS: Record<AccessoryId, string> = {
  bow: 'Pink Bow',
  glasses: 'Glasses',
  earrings: 'Earrings',
  tiara: 'Gold Tiara',
  flowerCrown: 'Flower Crown',
};

const MAKEUP_TOOLS: Array<{ id: MakeupToolId; label: string; icon: string }> = [
  { id: 'eyeshadow', label: 'Shadow', icon: '👁️' },
  { id: 'eyeliner', label: 'Liner', icon: '✒️' },
  { id: 'blush', label: 'Blush', icon: '🌸' },
  { id: 'highlighter', label: 'Glow', icon: '🌟' },
  { id: 'lips', label: 'Lips', icon: '💋' },
  { id: 'glitter', label: 'Glitter', icon: '✨' },
  { id: 'stamp', label: 'Gems', icon: '💎' },
  { id: 'eraser', label: 'Erase', icon: '🧼' },
];

export const SalonWorkspace: React.FC<SalonWorkspaceProps> = ({
  character,
  save,
  initialDraft = null,
  editingCreationId = null,
  onDraftSaved,
  raceRoom,
  racePlayers = [],
  raceStartMs,
  myPlayerId,
  onRaceProgress,
  onSendCheer,
  onConsumeSupply,
  onBuyQuick,
  onOpenShop,
  onFinishMakeover,
  onBack,
  onGoLookbook,
  onGoMenu,
}) => {
  const stageRef = useRef<FaceStage3DHandle>(null);
  const soakIntervalRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const hasUserChangeRef = useRef(false);
  const finishingRef = useRef(false);
  const noZitAnnouncedRef = useRef(Boolean(initialDraft && (initialDraft.zits?.length ?? 0) === 0));

  const [step, setStep] = useState<StepId>(initialDraft?.step ?? 'clean');
  const [showBackMenu, setShowBackMenu] = useState(false);
  const [showCheerPicker, setShowCheerPicker] = useState(false);
  const lastReportedStepRef = useRef<StepId>(initialDraft?.step ?? 'clean');
  const [spinMode, setSpinMode] = useState(false);
  const [zoom, setZoom] = useState(1.0);
  const [focusArea, setFocusArea] = useState<FocusAreaId>('full');
  const [panMode, setPanMode] = useState(false);
  const [brushSize, setBrushSize] = useState(38);

  // Step progress state
  const [cleanPct, setCleanPct] = useState(initialDraft?.cleanPct ?? 0);
  const [zitsCleared, setZitsCleared] = useState(
    initialDraft ? initialDraft.zits.filter((z) => z.cleared).length : 0
  );
  const [zitsTotal, setZitsTotal] = useState(initialDraft ? initialDraft.zits.length : 1);
  const [maskPct, setMaskPct] = useState(initialDraft?.maskPct ?? 0);
  const [maskPhase, setMaskPhase] = useState<'apply' | 'soak' | 'done'>(
    initialDraft?.maskPhase === 'soak' ? 'done' : (initialDraft?.maskPhase ?? 'apply')
  );
  const [soakSecondsLeft, setSoakSecondsLeft] = useState(0);

  // Selected supplies
  const cleansers = useMemo(() => getItemsByCategory('cleanser'), []);
  const zitTools = useMemo(() => getItemsByCategory('zitCare'), []);
  const masks = useMemo(() => getItemsByCategory('mask'), []);
  const palettes = useMemo(() => getItemsByCategory('palette'), []);
  const blushes = useMemo(() => getItemsByCategory('blush'), []);
  const lipItems = useMemo(() => getItemsByCategory('lips'), []);
  const accessoryItems = useMemo(() => getItemsByCategory('accessory'), []);

  const [selectedCleanserId, setSelectedCleanserId] = useState(cleansers[0].id);
  const [selectedZitToolId, setSelectedZitToolId] = useState(zitTools[0].id);
  const [selectedMaskId, setSelectedMaskId] = useState(masks[0].id);

  // Step 4 state
  const [makeupTool, setMakeupTool] = useState<MakeupToolId>('eyeshadow');
  const [stayInLines, setStayInLines] = useState(initialDraft?.stayInLines ?? true);
  const [zoneIntensity, setZoneIntensity] = useState<
    Record<'eyeshadow' | 'eyeliner' | 'blush' | 'highlighter' | 'lips', number>
  >(
    initialDraft?.zoneIntensity
      ? { ...initialDraft.zoneIntensity }
      : {
          eyeshadow: 1.0,
          eyeliner: 1.0,
          blush: 1.0,
          highlighter: 1.0,
          lips: 1.0,
        }
  );
  const [selectedStyleId, setSelectedStyleId] = useState(
    initialDraft?.selectedStyleId ?? character.favoriteStyleId
  );
  const [showStyleCard, setShowStyleCard] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 780 : true
  );
  const [selectedColor, setSelectedColor] = useState('#ff85c0');
  const [selectedStamp, setSelectedStamp] = useState<StampId>('heartGem');
  const [activeAccessories, setActiveAccessories] = useState<Record<AccessoryId, boolean>>(
    initialDraft?.activeAccessories
      ? { ...initialDraft.activeAccessories }
      : {
          bow: false,
          tiara: false,
          flowerCrown: false,
          earrings: false,
          glasses: false,
        }
  );

  // Track metrics for scoring
  const [usedSupplyIds, setUsedSupplyIds] = useState<string[]>(
    initialDraft?.usedSupplyIds ? [...initialDraft.usedSupplyIds] : []
  );
  const [makeupToolsUsed, setMakeupToolsUsed] = useState<Set<string>>(
    () => new Set(initialDraft?.makeupToolsUsed ?? [])
  );
  const [makeupStrokes, setMakeupStrokes] = useState(initialDraft?.makeupStrokes ?? 0);
  const [bubble, setBubble] = useState<SpeechBubbleEvent | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Mirror latest React state into a ref so debounced/flush saves never read stale closures
  const latestSalonRef = useRef({
    step,
    cleanPct,
    zitsCleared,
    zitsTotal,
    maskPct,
    maskPhase,
    stayInLines,
    selectedStyleId,
    zoneIntensity,
    activeAccessories,
    makeupToolsUsed,
    usedSupplyIds,
    makeupStrokes,
    raceRoom,
    editingCreationId,
  });
  latestSalonRef.current = {
    step,
    cleanPct,
    zitsCleared,
    zitsTotal,
    maskPct,
    maskPhase,
    stayInLines,
    selectedStyleId,
    zoneIntensity,
    activeAccessories,
    makeupToolsUsed,
    usedSupplyIds,
    makeupStrokes,
    raceRoom,
    editingCreationId,
  };

  const buildRestorableState = useCallback(async (): Promise<RestorableSalonState | null> => {
    if (!stageRef.current) return null;
    const stageState = await stageRef.current.exportStageState();
    const cur = latestSalonRef.current;
    return {
      ...stageState,
      step: cur.step,
      maskPhase: cur.maskPhase === 'soak' ? 'done' : cur.maskPhase,
      stayInLines: cur.stayInLines,
      selectedStyleId: cur.selectedStyleId,
      zoneIntensity: { ...cur.zoneIntensity },
      activeAccessories: { ...cur.activeAccessories },
      makeupToolsUsed: Array.from(cur.makeupToolsUsed),
      usedSupplyIds: [...cur.usedSupplyIds],
    };
  }, []);

  const persistCurrentDraft = useCallback(async () => {
    const cur = latestSalonRef.current;
    if (cur.raceRoom || finishingRef.current || !hasUserChangeRef.current) return;
    const stage = stageRef.current;
    if (!stage) return;
    const metrics = stage.getMetrics();
    const hasAcc = Object.values(cur.activeAccessories).some(Boolean);
    const hasProgress =
      metrics.cleanPct > 0 ||
      metrics.zitsCleared > 0 ||
      metrics.maskPct > 0 ||
      cur.maskPhase !== 'apply' ||
      metrics.makeupStrokes > 0 ||
      hasAcc;
    if (!hasProgress) return;

    const state = await buildRestorableState();
    if (!state || finishingRef.current) return;
    const previewDataUrl = stage.captureSnapshot(260, 0.74, true);
    const draft: CharacterDraft = {
      characterId: character.id,
      updatedAt: Date.now(),
      previewDataUrl,
      state,
    };
    await saveDraft(draft);
    onDraftSaved?.(draft);
  }, [buildRestorableState, character.id, onDraftSaved]);

  const scheduleDraftSave = useCallback(() => {
    if (latestSalonRef.current.raceRoom || finishingRef.current) return;
    hasUserChangeRef.current = true;
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void persistCurrentDraft();
    }, 900);
  }, [persistCurrentDraft]);

  // Flush draft save when hiding/refreshing Safari so kids never lose progress!
  useEffect(() => {
    const flushNow = () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      void persistCurrentDraft();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushNow);
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [persistCurrentDraft]);

  // Schedule auto-save when step / accessories / sliders / style change AFTER first real edit
  const mountedControlsRef = useRef(false);
  useEffect(() => {
    if (!mountedControlsRef.current) {
      mountedControlsRef.current = true;
      return;
    }
    if (!hasUserChangeRef.current) return;
    scheduleDraftSave();
  }, [step, maskPhase, activeAccessories, zoneIntensity, stayInLines, selectedStyleId, scheduleDraftSave]);

  // Announce welcome quote on mount & clear mask soak timer on unmount
  useEffect(() => {
    const unsub = voiceEngine.subscribe((ev) => setBubble(ev));
    voiceEngine.react(character, 'welcome', 0);
    return () => {
      unsub();
      if (soakIntervalRef.current !== null) {
        window.clearInterval(soakIntervalRef.current);
        soakIntervalRef.current = null;
      }
      voiceEngine.stop();
    };
  }, [character]);

  // Race live timer
  useEffect(() => {
    if (!raceRoom || !raceStartMs) return;
    const t = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - raceStartMs) / 1000));
    }, 500);
    return () => window.clearInterval(t);
  }, [raceRoom, raceStartMs]);

  // Push live race progress to Firebase/local channel
  useEffect(() => {
    if (!onRaceProgress) return;
    const cleanPart = Math.min(25, cleanPct * 0.25);
    const zitPart = zitsTotal === 0 ? 20 : Math.min(20, (zitsCleared / zitsTotal) * 20);
    const maskPart = maskPhase === 'done' ? 25 : Math.min(22, maskPct * 0.22);
    const makeupPart = Math.min(28, makeupStrokes * 2.5 + makeupToolsUsed.size * 3);
    const total = Math.min(98, Math.round(cleanPart + zitPart + maskPart + makeupPart));
    const stepChanged = lastReportedStepRef.current !== step;
    lastReportedStepRef.current = step;
    onRaceProgress(step, total, stepChanged);
  }, [step, cleanPct, zitsCleared, zitsTotal, maskPct, maskPhase, makeupStrokes, makeupToolsUsed, onRaceProgress]);

  // Trigger celebratory instant-clear ONCE if client has 0 zits when visiting Step 2
  useEffect(() => {
    if (step === 'zits' && zitsTotal === 0 && !noZitAnnouncedRef.current) {
      noZitAnnouncedRef.current = true;
      soundEngine.playStepFanfare();
      voiceEngine.react(character, 'no_zits', 0);
    }
  }, [step, zitsTotal, character]);

  // Reset per-client announcement flag when switching character (unless resumed with 0 zits)
  useEffect(() => {
    if (!initialDraft) {
      noZitAnnouncedRef.current = false;
    }
  }, [character.id, initialDraft]);

  // Auto-fallback to another owned supply if the selected one runs out of uses
  useEffect(() => {
    if ((save.inventory[selectedCleanserId] ?? 0) <= 0) {
      const alt = cleansers.find((i) => (save.inventory[i.id] ?? 0) > 0);
      if (alt) setSelectedCleanserId(alt.id);
    }
    if ((save.inventory[selectedZitToolId] ?? 0) <= 0) {
      const alt = zitTools.find((i) => (save.inventory[i.id] ?? 0) > 0);
      if (alt) setSelectedZitToolId(alt.id);
    }
    if ((save.inventory[selectedMaskId] ?? 0) <= 0) {
      const alt = masks.find((i) => (save.inventory[i.id] ?? 0) > 0);
      if (alt) setSelectedMaskId(alt.id);
    }
  }, [save.inventory, cleansers, zitTools, masks, selectedCleanserId, selectedZitToolId, selectedMaskId]);

  // Auto-select swatches when switching Step 4 makeup tool (deduplicated so zero double selection rings!)
  const availableSwatches = useMemo(() => {
    let list: string[];
    if (makeupTool === 'lips') {
      list = lipItems.flatMap((i) =>
        (save.inventory[i.id] ?? 0) > 0 || i.id === 'berry_gloss' ? i.swatches || [] : []
      );
    } else if (makeupTool === 'blush' || makeupTool === 'highlighter') {
      list = blushes.flatMap((i) =>
        (save.inventory[i.id] ?? 0) > 0 || i.id === 'peachy_blush' ? i.swatches || [] : []
      );
    } else if (makeupTool === 'eyeliner') {
      list = ['#3b0764', '#1e293b', '#be185d', '#0284c7', '#059669', '#a855f7'];
    } else if (makeupTool === 'glitter') {
      list = ['#ffffff', '#ffe066', '#ff8cd9', '#9be7ff', '#c9a7ff', '#86efac'];
    } else {
      // eyeshadow
      list = palettes.flatMap((i) =>
        (save.inventory[i.id] ?? 0) > 0 || i.id === 'pastel_palette' ? i.swatches || [] : []
      );
    }
    return Array.from(new Set(list.map((h) => h.toLowerCase())));
  }, [makeupTool, lipItems, blushes, palettes, save.inventory]);

  // Auto-select a valid swatch when switching Step 4 makeup tool (prevents e.g. black eyeliner bleeding into blush!)
  useEffect(() => {
    if (step !== 'makeup') return;
    if (availableSwatches.length > 0 && !availableSwatches.includes(selectedColor)) {
      setSelectedColor(availableSwatches[0]);
    }
  }, [makeupTool, availableSwatches, selectedColor, step]);

  const activeCleanser = getShopItem(selectedCleanserId) || cleansers[0];
  const activeZitTool = getShopItem(selectedZitToolId) || zitTools[0];
  const activeMask = getShopItem(selectedMaskId) || masks[0];

  const hasSupplyForStep =
    step === 'clean'
      ? (save.inventory[activeCleanser.id] ?? 0) > 0
      : step === 'zits'
        ? zitsTotal === 0 || (save.inventory[activeZitTool.id] ?? 0) > 0
        : step === 'mask'
          ? (save.inventory[activeMask.id] ?? 0) > 0
          : true;

  const markSupplyUsed = (id: string) => {
    setUsedSupplyIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    onConsumeSupply(id);
  };

  const handleStartMaskSoak = () => {
    if (maskPhase !== 'apply') return;
    setMaskPhase('soak');
    setSoakSecondsLeft(3);
    soundEngine.playStepFanfare();
    voiceEngine.react(character, 'mask_soak', 0);

    let left = 3;
    if (soakIntervalRef.current !== null) window.clearInterval(soakIntervalRef.current);
    soakIntervalRef.current = window.setInterval(() => {
      left -= 1;
      setSoakSecondsLeft(left);
      if (left <= 0) {
        if (soakIntervalRef.current !== null) {
          window.clearInterval(soakIntervalRef.current);
          soakIntervalRef.current = null;
        }
        setMaskPhase('done');
        stageRef.current?.triggerMaskRinse();
        voiceEngine.react(character, 'mask_rinse', 0);
      }
    }, 1000);
  };

  useEffect(() => {
    if (!showBackMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowBackMenu(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showBackMenu]);

  const handleLeaveSalon = async (dest: 'clients' | 'lookbook' | 'menu') => {
    soundEngine.playPop(0.88);
    setShowBackMenu(false);
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!raceRoom) {
      await persistCurrentDraft();
    }
    if (dest === 'menu') onGoMenu();
    else if (dest === 'lookbook') onGoLookbook();
    else onBack();
  };

  const handleFinish = async () => {
    if (finishingRef.current) return;
    finishingRef.current = true;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    soundEngine.playStepFanfare();
    const metrics = stageRef.current?.getMetrics() || {
      cleanPct,
      zitsTotal,
      zitsCleared,
      maskPct,
      makeupStrokes,
    };
    const score = calculateMakeoverScore(character, {
      cleanPct: metrics.cleanPct,
      zitsTotal: metrics.zitsTotal,
      zitsCleared: metrics.zitsCleared,
      maskPct: metrics.maskPct,
      maskSoaked: maskPhase === 'done' || metrics.maskPct >= 70,
      makeupStrokes: metrics.makeupStrokes,
      toolsUsed: Array.from(makeupToolsUsed),
      accessoriesUsed: Object.entries(activeAccessories)
        .filter(([, on]) => on)
        .map(([k]) => k),
      usedSupplyIds,
      selectedStyleId,
    });
    const fullSnap = stageRef.current?.captureSnapshot(620, 0.85, true) || '';
    const thumbSnap = stageRef.current?.captureSnapshot(220, 0.62, true) || '';
    const restorableState = (await buildRestorableState()) || {
      layers: {},
      cleanPct: metrics.cleanPct,
      maskPct: metrics.maskPct,
      maskGlowBoost: maskPhase === 'done' ? 1 : 0,
      rinseAlpha: maskPhase === 'done' ? 0 : 1,
      zits: [],
      makeupStrokes: metrics.makeupStrokes,
      consumedSupplyForStep: { clean: false, zits: false, mask: false },
      step,
      maskPhase: maskPhase === 'soak' ? 'done' : maskPhase,
      stayInLines,
      selectedStyleId,
      zoneIntensity: { ...zoneIntensity },
      activeAccessories: { ...activeAccessories },
      makeupToolsUsed: Array.from(makeupToolsUsed),
      usedSupplyIds: [...usedSupplyIds],
    };
    voiceEngine.react(character, 'finish', 0);
    onFinishMakeover(score, fullSnap, thumbSnap, restorableState);
  };

  const activeStylePrompt =
    STYLE_PROMPTS.find((s) => s.id === selectedStyleId) || STYLE_PROMPTS[0];

  const isStampUnlocked = (stamp: StampId): boolean => {
    const packId = STAMP_META[stamp].packId;
    return (save.inventory[packId] ?? 0) > 0;
  };

  const stepDoneMap: Record<StepId, boolean> = {
    clean: cleanPct >= 82,
    zits: zitsTotal === 0 || zitsCleared >= zitsTotal,
    mask: maskPhase === 'done',
    makeup: makeupStrokes >= 4,
  };

  const currentStepIndex = STEP_META.findIndex((s) => s.id === step);
  const prevStepMeta = currentStepIndex > 0 ? STEP_META[currentStepIndex - 1] : null;

  return (
    <div className="salon-layout">
      {/* Live Multiplayer Race Bar */}
      {raceRoom && (() => {
        const liveRanked = [...racePlayers].sort((a, b) => {
          if (a.finished !== b.finished) return a.finished ? -1 : 1;
          if (a.finished && b.finished) return (b.totalScore ?? 0) - (a.totalScore ?? 0);
          return b.progress - a.progress;
        });
        const stepIcon = (st: string) =>
          st === 'done'
            ? '🏆'
            : st === 'makeup'
              ? '💄'
              : st === 'mask'
                ? '🍓'
                : st === 'zits'
                  ? '🩹'
                  : '🫧';
        const rankIcon = (idx: number) =>
          idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}`;
        const liveBonus = computeSpeedBonus(elapsedSec * 1000);
        return (
          <div className="race-hud-wrap">
            <div className="race-hud">
              <div className="race-stats-stack">
                <span className="race-timer">
                  ⏱️ {Math.floor(elapsedSec / 60)}:
                  {String(elapsedSec % 60).padStart(2, '0')}
                </span>
                <span className="race-speed-pill" title="Speed Bonus">
                  ⚡ +{liveBonus}
                </span>
              </div>
              <div className="race-chips-track">
                {liveRanked.map((rp, idx) => {
                  const { baseAvatar, cheer } = parseAvatarCheer(rp.avatar);
                  const isMe = rp.id === myPlayerId;
                  return (
                    <div
                      key={rp.id}
                      className={`race-racer-chip ${isMe ? 'is-me' : ''}`}
                    >
                      {cheer && <span className="cheer-pop-bubble race-cheer">{cheer}</span>}
                      <span className="race-rank">{rankIcon(idx)}</span>
                      <span className="race-av">{baseAvatar}</span>
                      <div className="race-chip-body">
                        <div className="race-chip-name">
                          {isMe ? 'You' : rp.name.split(' ')[0]}
                        </div>
                        <div className="race-mini-bar">
                          <div
                            className="race-mini-fill"
                            style={{ width: `${rp.progress}%` }}
                          />
                        </div>
                      </div>
                      <span className="race-chip-stat">
                        {stepIcon(rp.step)}
                      </span>
                    </div>
                  );
                })}
              </div>
              {onSendCheer && (
                <button
                  type="button"
                  className="race-cheer-toggle"
                  aria-label="Send cheer"
                  onClick={() => {
                    soundEngine.playPop(1.1);
                    setShowCheerPicker((v) => !v);
                  }}
                >
                  💖
                </button>
              )}
            </div>
            {showCheerPicker && onSendCheer && (
              <div className="race-cheer-pop">
                {['💖', '✨', '🔥', '👏'].map((em) => (
                  <button
                    key={em}
                    type="button"
                    className="cheer-btn"
                    onClick={() => {
                      soundEngine.playPop(1.16);
                      onSendCheer(em);
                      setShowCheerPicker(false);
                    }}
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* Top 4-Step Candy Stepper */}
      <div className="stepper-bar">
        <button
          className="candy-btn btn-soft btn-sm"
          onMouseEnter={() => soundEngine.playHover()}
          onClick={() => {
            soundEngine.playPop(0.95);
            setShowBackMenu(true);
          }}
        >
          ← Back
        </button>

        {STEP_META.map((s) => {
          const isActive = step === s.id;
          const isDone = stepDoneMap[s.id];
          return (
            <button
              key={s.id}
              type="button"
              className={`step-pill ${isActive ? 'active' : ''} ${!isActive && isDone ? 'done' : ''}`}
              onMouseEnter={() => soundEngine.playHover()}
              onClick={() => {
                soundEngine.playPop(1.05);
                setStep(s.id);
                setSpinMode(false);
              }}
            >
              <span>{isDone ? '✅' : s.icon}</span>
              <span className="step-label-full">{s.label}</span>
              <span className="step-label-short">{s.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Main Split: 3D Face Stage + Candyland Tool Tray */}
      <div className="salon-main">
        <div className="stage-column">
          {bubble && (
            <div key={bubble.id} className="speech-bubble">
              <span style={{ fontSize: '1.25rem' }}>{bubble.emoji}</span>
              <span>{bubble.text}</span>
            </div>
          )}

          <FaceStage3D
            ref={stageRef}
            character={character}
            step={step}
            spinMode={spinMode}
            zoom={zoom}
            focusArea={focusArea}
            panMode={panMode}
            onZoomChange={(z) => {
              setZoom(z);
              if (z <= 1.05 && panMode) setPanMode(false);
            }}
            brushSize={brushSize}
            selectedColor={selectedColor}
            activeMakeupTool={makeupTool}
            stayInLines={stayInLines}
            zoneIntensity={zoneIntensity}
            selectedStamp={selectedStamp}
            selectedStampUnlocked={isStampUnlocked(selectedStamp)}
            activeMaskColor={activeMask.maskColor || 'rgba(255, 145, 185, 0.78)'}
            activeMaskShimmer={activeMask.maskShimmer}
            cleanserPower={activeCleanser.power || 1}
            zitToolPower={activeZitTool.power || 1}
            maskPhase={maskPhase}
            initialDraft={initialDraft}
            onStateMutated={scheduleDraftSave}
            activeAccessories={activeAccessories}
            hasSupplyForStep={hasSupplyForStep}
            onSupplyNeeded={() => {
              const cat: ShopCategory =
                step === 'clean' ? 'cleanser' : step === 'zits' ? 'zitCare' : 'mask';
              voiceEngine.sayLine('Oops! We need more supplies from the Candy Shop!', '🛍️');
              onOpenShop(cat);
            }}
            onCleanProgress={(pct) => {
              setCleanPct(pct);
              if (pct >= 25 && pct < 85) voiceEngine.react(character, 'clean', 5500);
              if (pct >= 85 && cleanPct < 85) {
                soundEngine.playStepFanfare();
                voiceEngine.sayLine('Sparkling clean! Let us check for bumps next!', '🫧');
              }
            }}
            onZitProgress={(cleared, total) => {
              setZitsCleared(cleared);
              setZitsTotal(total);
              if (cleared > 0) {
                voiceEngine.react(character, 'zit_pop', 2600);
              }
              if (total > 0 && cleared >= total) {
                soundEngine.playStepFanfare();
              }
            }}
            onMaskProgress={(pct) => {
              setMaskPct(pct);
              if (pct >= 20 && pct < 70) voiceEngine.react(character, 'mask_apply', 6000);
            }}
            onMakeupAction={(tool) => {
              setMakeupStrokes((n) => n + 1);
              setMakeupToolsUsed((prev) => {
                const next = new Set(prev);
                next.add(tool);
                return next;
              });
              if (tool === 'eyeshadow' || tool === 'eyeliner') {
                voiceEngine.react(character, 'eyeshadow', 6500);
              } else if (tool === 'blush' || tool === 'highlighter') {
                voiceEngine.react(character, 'blush', 6500);
              } else if (tool === 'lips') {
                voiceEngine.react(character, 'lips', 6500);
              } else if (tool === 'glitter') {
                voiceEngine.react(character, 'glitter', 6500);
              } else if (tool === 'stamp') {
                voiceEngine.react(character, 'gem', 4500);
              }
            }}
            onSpinUsed={() => voiceEngine.react(character, 'spin_3d', 8000)}
            onConsumeActiveSupply={() => {
              if (step === 'clean') markSupplyUsed(activeCleanser.id);
              else if (step === 'zits') markSupplyUsed(activeZitTool.id);
              else if (step === 'mask') markSupplyUsed(activeMask.id);
            }}
          />

          {step === 'mask' && maskPhase === 'soak' && (
            <div className="mask-soak-banner">
              🥒✨ Fairy spa glow soaking in... {soakSecondsLeft}s ✨
            </div>
          )}

          {/* HD Vanity Mirror Controls Bar: Area Focus Zoom + Move + Undo */}
          <div className="stage-controls">
            <div className="focus-pills">
              {(
                [
                  { id: 'full', label: '😊 Full' },
                  { id: 'eyes', label: '👁️ Eyes' },
                  { id: 'cheeks', label: '🌸 Cheeks' },
                  { id: 'lips', label: '💋 Lips' },
                ] as Array<{ id: FocusAreaId; label: string }>
              ).map((fp) => {
                const isPillActive =
                  fp.id === 'full'
                    ? focusArea === 'full' && zoom <= 1.05
                    : focusArea === fp.id && zoom > 1.05;
                return (
                  <button
                    key={fp.id}
                    type="button"
                    className={`focus-pill ${isPillActive ? 'active' : ''}`}
                    onMouseEnter={() => soundEngine.playHover()}
                    onClick={() => {
                      soundEngine.playPop(1.08);
                      if (fp.id === 'full') {
                        stageRef.current?.resetView();
                        setZoom(1.0);
                        setPanMode(false);
                        setFocusArea('full');
                      } else {
                        setFocusArea(fp.id);
                      }
                    }}
                  >
                    {fp.label}
                  </button>
                );
              })}

              {zoom > 1.08 && (
                <button
                  type="button"
                  className={`focus-pill ${panMode ? 'active' : ''}`}
                  onMouseEnter={() => soundEngine.playHover()}
                  onClick={() => {
                    soundEngine.playPop(1.02);
                    setPanMode((m) => !m);
                  }}
                >
                  <span className="pill-text-full">✋ {panMode ? 'Paint' : 'Move'}</span>
                  <span className="pill-text-short">{panMode ? '🖌️' : '✋'}</span>
                </button>
              )}

              {step === 'makeup' && (
                <button
                  type="button"
                  className="focus-pill"
                  onMouseEnter={() => soundEngine.playHover()}
                  onClick={() => stageRef.current?.undoMakeup()}
                >
                  <span className="pill-text-full">↩ Undo</span>
                  <span className="pill-text-short">↩</span>
                </button>
              )}
            </div>

            <label className="zoom-control">
              <span>🔍</span>
              <input
                type="range"
                min={1.0}
                max={2.6}
                step={0.05}
                value={zoom}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  setZoom(v);
                  if (v <= 1.05) {
                    setFocusArea('full');
                    setPanMode(false);
                  }
                }}
              />
            </label>
          </div>
        </div>

        {/* Right / Bottom Tool Tray */}
        <aside className="tool-tray">
          {/* STEP 1: CLEAN */}
          {step === 'clean' && (
            <>
              <div className="tray-section-title">
                <span>🫧 Scrub {character.name}&apos;s Face Clean!</span>
                <span>{cleanPct}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${cleanPct}%` }} />
              </div>
              <div style={{ fontSize: '0.82rem', color: '#7c4d84', fontWeight: 700 }}>
                Rub over the cocoa smudges and frosting crumbs with your bubble puff!
              </div>

              <div className="supply-grid">
                {cleansers.map((item) => {
                  const qty = save.inventory[item.id] ?? 0;
                  const selected = selectedCleanserId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`supply-card ${selected ? 'selected' : ''}`}
                      onMouseEnter={() => soundEngine.playHover()}
                      onClick={() => {
                        soundEngine.playPop(1.05);
                        setSelectedCleanserId(item.id);
                      }}
                    >
                      <div className="supply-icon" style={{ background: `${item.accentColor}44` }}>
                        {item.icon}
                      </div>
                      <div className="supply-meta">
                        <div className="supply-name">{item.name}</div>
                        <div className="supply-sub">
                          {item.bonusCoins ? `+${item.bonusCoins} bonus coins!` : 'Starter puff'}
                        </div>
                      </div>
                      {qty > 0 ? (
                        <span className="uses-badge">{qty} left</span>
                      ) : (
                        <button
                          className="candy-btn btn-gold btn-sm"
                          style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onBuyQuick(item);
                          }}
                        >
                          🍬 {item.cost}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                className={`candy-btn btn-lg ${cleanPct >= 75 ? 'btn-mint' : 'btn-soft'}`}
                style={{ marginTop: 'auto' }}
                onMouseEnter={() => soundEngine.playHover()}
                onClick={() => {
                  soundEngine.playPop(1.1);
                  setStep('zits');
                }}
              >
                Next: Clear Zits →
              </button>
            </>
          )}

          {/* STEP 2: ZITS */}
          {step === 'zits' && (
            <>
              <div className="tray-section-title">
                <span>🩹 Clear Up Blemishes</span>
                <span>
                  {zitsTotal === 0 ? 'All Clear! ✨' : `${zitsCleared}/${zitsTotal}`}
                </span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${zitsTotal === 0 ? 100 : (zitsCleared / zitsTotal) * 100}%`,
                  }}
                />
              </div>

              {zitsTotal === 0 ? (
                <div
                  style={{
                    padding: 14,
                    borderRadius: 20,
                    background: 'linear-gradient(135deg, #fff8c4, #d8fff0)',
                    border: '2.5px solid #fff',
                    textAlign: 'center',
                    fontWeight: 800,
                  }}
                >
                  <div style={{ fontSize: '2.4rem' }}>🌟</div>
                  <div>Super clear skin! No bumps found today!</div>
                  <div style={{ color: '#0d8d6d', marginTop: 4 }}>+8 Bonus Candy Coins!</div>
                </div>
              ) : (
                <div style={{ fontSize: '0.82rem', color: '#7c4d84', fontWeight: 700 }}>
                  Tap every rosy bump gently to help her skin glow!
                </div>
              )}

              <div className="supply-grid">
                {zitTools.map((item) => {
                  const qty = save.inventory[item.id] ?? 0;
                  const selected = selectedZitToolId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`supply-card ${selected ? 'selected' : ''}`}
                      onMouseEnter={() => soundEngine.playHover()}
                      onClick={() => {
                        soundEngine.playPop(1.05);
                        setSelectedZitToolId(item.id);
                      }}
                    >
                      <div className="supply-icon" style={{ background: `${item.accentColor}44` }}>
                        {item.icon}
                      </div>
                      <div className="supply-meta">
                        <div className="supply-name">{item.name}</div>
                        <div className="supply-sub">
                          {item.bonusCoins ? `+${item.bonusCoins} bonus coins!` : 'Gentle care'}
                        </div>
                      </div>
                      {qty > 0 ? (
                        <span className="uses-badge">{qty} left</span>
                      ) : (
                        <button
                          className="candy-btn btn-gold btn-sm"
                          style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onBuyQuick(item);
                          }}
                        >
                          🍬 {item.cost}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                className={`candy-btn btn-lg ${zitsTotal === 0 || zitsCleared >= zitsTotal ? 'btn-mint' : 'btn-soft'}`}
                style={{ marginTop: 'auto' }}
                onMouseEnter={() => soundEngine.playHover()}
                onClick={() => {
                  soundEngine.playPop(1.1);
                  setStep('mask');
                }}
              >
                Next: Face Mask →
              </button>
            </>
          )}

          {/* STEP 3: FACE MASK */}
          {step === 'mask' && (
            <>
              <div className="tray-section-title">
                <span>🍓 Spa Face Mask</span>
                <span>{maskPhase === 'done' ? 'Glowing! ✨' : `${maskPct}%`}</span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${maskPhase === 'done' ? 100 : maskPct}%` }}
                />
              </div>

              <div style={{ fontSize: '0.82rem', color: '#7c4d84', fontWeight: 700 }}>
                {maskPhase === 'apply'
                  ? 'Brush yummy frosting mask over cheeks & forehead (eyes stay safe!)'
                  : maskPhase === 'soak'
                    ? 'Shhh! Spa magic is soaking in...'
                    : 'Fresh healthy glow unlocked! Time for makeup!'}
              </div>

              <div className="supply-grid">
                {masks.map((item) => {
                  const qty = save.inventory[item.id] ?? 0;
                  const selected = selectedMaskId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`supply-card ${selected ? 'selected' : ''}`}
                      onMouseEnter={() => soundEngine.playHover()}
                      onClick={() => {
                        soundEngine.playPop(1.05);
                        setSelectedMaskId(item.id);
                      }}
                    >
                      <div className="supply-icon" style={{ background: `${item.accentColor}44` }}>
                        {item.icon}
                      </div>
                      <div className="supply-meta">
                        <div className="supply-name">{item.name}</div>
                        <div className="supply-sub">
                          {item.bonusCoins ? `+${item.bonusCoins} bonus coins!` : 'Creamy pink'}
                        </div>
                      </div>
                      {qty > 0 ? (
                        <span className="uses-badge">{qty} left</span>
                      ) : (
                        <button
                          className="candy-btn btn-gold btn-sm"
                          style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onBuyQuick(item);
                          }}
                        >
                          🍬 {item.cost}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {maskPhase === 'apply' && (
                <button
                  className={`candy-btn btn-lg ${maskPct >= 45 ? 'btn-gold' : 'btn-soft'}`}
                  style={{ marginTop: 'auto' }}
                  onMouseEnter={() => soundEngine.playHover()}
                  onClick={handleStartMaskSoak}
                >
                  ✨ Soak &amp; Rinse Mask
                </button>
              )}

              {maskPhase === 'done' && (
                <button
                  className="candy-btn btn-mint btn-lg"
                  style={{ marginTop: 'auto' }}
                  onMouseEnter={() => soundEngine.playHover()}
                  onClick={() => {
                    soundEngine.playPop(1.1);
                    setStep('makeup');
                  }}
                >
                  Next: Makeup Magic! →
                </button>
              )}
            </>
          )}

          {/* STEP 4: MAKEUP STUDIO */}
          {step === 'makeup' && (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '0.92rem' }}>
                  Magic Guides
                </span>
                <button
                  type="button"
                  className={`style-chip-btn ${stayInLines ? 'active' : ''}`}
                  style={{
                    padding: '5px 11px',
                    fontSize: '0.78rem',
                    background: stayInLines ? 'linear-gradient(180deg, #6cf5cf 0%, #19c79b 100%)' : undefined,
                  }}
                  onMouseEnter={() => soundEngine.playHover()}
                  onClick={() => {
                    soundEngine.playPop(1.08);
                    setStayInLines((v) => !v);
                  }}
                >
                  {stayInLines ? '✨ Stay in Lines' : '🎨 Free Paint'}
                </button>
              </div>

              <div className="style-ribbon">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: showStyleCard ? 6 : 0,
                  }}
                >
                  <strong>✨ Style Idea</strong>
                  <button
                    type="button"
                    style={{
                      border: 'none',
                      background: 'none',
                      cursor: 'pointer',
                      fontWeight: 800,
                      color: '#b02875',
                    }}
                    onClick={() => setShowStyleCard((v) => !v)}
                  >
                    {showStyleCard ? 'Hide' : 'Show'}
                  </button>
                </div>
                {showStyleCard && (
                  <>
                    <div className="style-chips">
                      {STYLE_PROMPTS.map((sp) => (
                        <button
                          key={sp.id}
                          type="button"
                          className={`style-chip-btn ${selectedStyleId === sp.id ? 'active' : ''}`}
                          onClick={() => {
                            soundEngine.playPop(1.1);
                            setSelectedStyleId(sp.id);
                          }}
                        >
                          {sp.icon} {sp.name.split(' ')[0]}
                        </button>
                      ))}
                    </div>
                    <div style={{ color: '#7c4d84', fontWeight: 700, marginTop: 4 }}>
                      {activeStylePrompt.tip}
                      {selectedStyleId === character.favoriteStyleId && ' (+15 fav bonus!)'}
                    </div>
                  </>
                )}
              </div>

              {/* 8 Creative Makeup Tool Tabs */}
              <div className="tool-tab-grid">
                {MAKEUP_TOOLS.map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    className={`tool-tab-btn ${makeupTool === tool.id ? 'active' : ''}`}
                    onMouseEnter={() => soundEngine.playHover()}
                    onClick={() => {
                      soundEngine.playPop(1.08);
                      setMakeupTool(tool.id);
                      setSpinMode(false);
                    }}
                  >
                    <span>{tool.icon}</span>
                    <span>{tool.label}</span>
                  </button>
                ))}
              </div>

              {/* Swatch Picker OR Stamp/Gem Picker */}
              {makeupTool === 'stamp' ? (
                <div>
                  <div className="tray-section-title">
                    <span>💎 Gems &amp; Fantasy Stamps</span>
                    <button
                      type="button"
                      className="style-chip-btn"
                      onClick={() => onOpenShop('glitter')}
                    >
                      + Shop
                    </button>
                  </div>
                  <div className="stamp-grid">
                    {(Object.keys(STAMP_META) as StampId[]).map((sid) => {
                      const meta = STAMP_META[sid];
                      const unlocked = isStampUnlocked(sid);
                      return (
                        <button
                          key={sid}
                          type="button"
                          className={`stamp-btn ${selectedStamp === sid ? 'selected' : ''} ${!unlocked ? 'locked' : ''}`}
                          onMouseEnter={() => soundEngine.playHover()}
                          onClick={() => {
                            if (!unlocked) {
                              onOpenShop('glitter');
                              return;
                            }
                            soundEngine.playPop(1.12);
                            setSelectedStamp(sid);
                          }}
                        >
                          <span>{unlocked ? meta.icon : '🔒'}</span>
                          <span>{meta.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : makeupTool !== 'eraser' ? (
                <div>
                  <div className="tray-section-title">
                    <span>Color Swatches</span>
                    <button
                      type="button"
                      className="style-chip-btn"
                      onClick={() =>
                        onOpenShop(
                          makeupTool === 'lips'
                            ? 'lips'
                            : makeupTool === 'blush' || makeupTool === 'highlighter'
                              ? 'blush'
                              : makeupTool === 'glitter'
                                ? 'glitter'
                                : 'palette'
                        )
                      }
                    >
                      + More Colors
                    </button>
                  </div>
                  <div className="swatch-row">
                    {availableSwatches.map((hex, i) => (
                      <button
                        key={`${hex}-${i}`}
                        type="button"
                        className={`swatch-dot ${selectedColor === hex ? 'selected' : ''}`}
                        style={{ background: hex }}
                        onMouseEnter={() => soundEngine.playHover()}
                        onClick={() => {
                          soundEngine.playPop(1.12);
                          setSelectedColor(hex);
                        }}
                        aria-label={`Color ${hex}`}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: '0.82rem', color: '#7c4d84', fontWeight: 700 }}>
                  Gently wipe away any makeup spot to try something new!
                </div>
              )}

              {/* Brush Size Dots */}
              <div className="size-row">
                <span style={{ fontSize: '0.82rem', fontWeight: 800 }}>Size:</span>
                {[22, 38, 58].map((sz, i) => (
                  <button
                    key={sz}
                    type="button"
                    className={`size-dot-btn ${brushSize === sz ? 'selected' : ''}`}
                    onClick={() => {
                      soundEngine.playPop(1.0 + i * 0.08);
                      setBrushSize(sz);
                    }}
                  >
                    <span
                      style={{
                        width: 10 + i * 7,
                        height: 10 + i * 7,
                        borderRadius: '50%',
                        background: makeupTool === 'eraser' ? '#cbd5e1' : selectedColor,
                        display: 'block',
                      }}
                    />
                  </button>
                ))}
                <button
                  type="button"
                  className="candy-btn btn-soft btn-sm"
                  style={{ marginLeft: 'auto' }}
                  onClick={() => stageRef.current?.clearMakeup()}
                >
                  Clear All
                </button>
              </div>

              {/* Live Opacity / Strength Slider (Eyeshadow, Liner, Blush, Glow, Lips) */}
              {(makeupTool === 'eyeshadow' ||
                makeupTool === 'eyeliner' ||
                makeupTool === 'blush' ||
                makeupTool === 'highlighter' ||
                makeupTool === 'lips') && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 10px',
                    borderRadius: 14,
                    background: 'rgba(255, 240, 248, 0.9)',
                    border: '2px solid #fff',
                  }}
                >
                  <span style={{ fontSize: '0.8rem', fontWeight: 800, whiteSpace: 'nowrap' }}>
                    ✨ Strength
                  </span>
                  <input
                    type="range"
                    min={0.25}
                    max={2.0}
                    step={0.05}
                    value={zoneIntensity[makeupTool]}
                    style={{ flex: 1, accentColor: '#ff4fa3' }}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setZoneIntensity((prev) => ({ ...prev, [makeupTool]: val }));
                    }}
                  />
                  <span style={{ fontSize: '0.78rem', fontWeight: 800, minWidth: 36, textAlign: 'right' }}>
                    {Math.round(zoneIntensity[makeupTool] * 100)}%
                  </span>
                </div>
              )}

              {/* Accessories / Tiaras */}
              <div>
                <div className="tray-section-title">
                  <span>👑 Tiaras, Jewels &amp; Glasses</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  {accessoryItems.map((acc) => {
                    const owned = Boolean(save.unlockedPermanent[acc.id]);
                    const aid = acc.accessoryId!;
                    const on = Boolean(activeAccessories[aid]);
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        className={`style-chip-btn ${on ? 'active' : ''}`}
                        style={{ padding: '7px 8px', fontSize: '0.78rem' }}
                        onMouseEnter={() => soundEngine.playHover()}
                        onClick={() => {
                          if (!owned) {
                            onOpenShop('accessory');
                            return;
                          }
                          soundEngine.playGemPlace();
                          hasUserChangeRef.current = true;
                          setActiveAccessories((prev) => {
                            const next = { ...prev, [aid]: !prev[aid] };
                            if (next[aid]) {
                              voiceEngine.react(
                                character,
                                aid === 'tiara' || aid === 'flowerCrown' ? 'tiara' : 'gem',
                                2500
                              );
                              setUsedSupplyIds((ids) =>
                                ids.includes(acc.id) ? ids : [...ids, acc.id]
                              );
                            }
                            return next;
                          });
                        }}
                      >
                        {owned ? acc.icon : '🔒'} {ACCESSORY_SHORT_LABELS[aid]}{' '}
                        {!owned ? `(${acc.cost})` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                className="candy-btn btn-lg sticky-finish-btn"
                onMouseEnter={() => soundEngine.playHover()}
                onClick={handleFinish}
              >
                🎉 Finish Makeover!
              </button>
            </>
          )}
        </aside>
      </div>

      {/* Kid-friendly "Where to Go?" Back Option Menu */}
      {showBackMenu && (
        <div
          className="modal-backdrop"
          onClick={() => {
            soundEngine.playPop(0.9);
            setShowBackMenu(false);
          }}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 360, padding: 20, textAlign: 'center', gap: 10 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.45rem' }}>
              ⬅️ Where to Go?
            </h3>

            {prevStepMeta && (
              <button
                type="button"
                className="candy-btn"
                onMouseEnter={() => soundEngine.playHover()}
                onClick={() => {
                  soundEngine.playPop(1.05);
                  setStep(prevStepMeta.id);
                  setSpinMode(false);
                  setShowBackMenu(false);
                }}
              >
                ⬅️ Previous Step: {prevStepMeta.label}
              </button>
            )}

            {!raceRoom ? (
              <>
                <div style={{ fontSize: '0.82rem', color: '#7c4d84', fontWeight: 700 }}>
                  💾 Your makeover saves automatically!
                </div>
                <button
                  type="button"
                  className="candy-btn btn-mint btn-sm"
                  onMouseEnter={() => soundEngine.playHover()}
                  onClick={() => {
                    void handleLeaveSalon('clients');
                  }}
                >
                  👧 Choose Another Client
                </button>
                <button
                  type="button"
                  className="candy-btn btn-lavender btn-sm"
                  onMouseEnter={() => soundEngine.playHover()}
                  onClick={() => {
                    void handleLeaveSalon('lookbook');
                  }}
                >
                  🖼️ My Lookbook
                </button>
                <button
                  type="button"
                  className="candy-btn btn-gold btn-sm"
                  onMouseEnter={() => soundEngine.playHover()}
                  onClick={() => {
                    void handleLeaveSalon('menu');
                  }}
                >
                  🏠 Main Menu
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="candy-btn btn-lavender btn-sm"
                  onMouseEnter={() => soundEngine.playHover()}
                  onClick={() => {
                    void handleLeaveSalon('clients');
                  }}
                >
                  🏁 Leave Race to Lobby
                </button>
                <button
                  type="button"
                  className="candy-btn btn-gold btn-sm"
                  onMouseEnter={() => soundEngine.playHover()}
                  onClick={() => {
                    void handleLeaveSalon('menu');
                  }}
                >
                  🏠 Main Menu
                </button>
              </>
            )}

            <button
              type="button"
              className="candy-btn btn-soft btn-sm"
              onMouseEnter={() => soundEngine.playHover()}
              onClick={() => {
                soundEngine.playPop(1.0);
                setShowBackMenu(false);
              }}
            >
              ✨ Keep Playing
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
