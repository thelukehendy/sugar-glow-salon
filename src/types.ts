export type StepId = 'clean' | 'zits' | 'mask' | 'makeup';

export type ScreenId =
  | 'menu'
  | 'clients'
  | 'salon'
  | 'reveal'
  | 'lookbook'
  | 'lobby'
  | 'podium';

export type ShopCategory =
  | 'cleanser'
  | 'zitCare'
  | 'mask'
  | 'palette'
  | 'blush'
  | 'lips'
  | 'glitter'
  | 'accessory';

export type AccessoryId = 'bow' | 'tiara' | 'flowerCrown' | 'earrings' | 'glasses';

export type ZoneIntensityMap = Record<
  'eyeshadow' | 'eyeliner' | 'blush' | 'highlighter' | 'lips',
  number
>;

export type StampId =
  | 'heartGem'
  | 'diamondGem'
  | 'starGem'
  | 'butterfly'
  | 'rainbow'
  | 'crown'
  | 'moon'
  | 'whiskers'
  | 'flower';

export type MakeupToolId =
  | 'eyeshadow'
  | 'eyeliner'
  | 'blush'
  | 'highlighter'
  | 'lips'
  | 'glitter'
  | 'stamp'
  | 'eraser';

export interface FaceLandmarks {
  eyesY: number;      // 0..1 from top of image
  eyeSpreadX: number; // horizontal offset from 0.5 center
  eyeRx: number;      // eye cutout horizontal radius
  eyeRy: number;      // eye cutout vertical radius
  noseY: number;
  cheekY: number;
  cheekX: number;     // offset from 0.5 center
  mouthY: number;
  mouthRx: number;
  mouthRy: number;
  faceCenterY: number;
  faceRx: number;
  faceRy: number;
  crownY: number;     // 3D tiara / bow anchor offset
  earY: number;       // 3D earrings anchor offset
  earX: number;
}

export interface CharacterReactions {
  welcome: string[];
  clean: string[];
  zit_pop: string[];
  no_zits: string[];
  mask_apply: string[];
  mask_soak: string[];
  mask_rinse: string[];
  eyeshadow: string[];
  blush: string[];
  lips: string[];
  glitter: string[];
  gem: string[];
  tiara: string[];
  spin_3d: string[];
  finish: string[];
  shop_buy: string[];
}

export type VoiceTrigger = keyof CharacterReactions;

export interface Character {
  id: string;
  name: string;
  age: number;
  ageGroup: 'Kid' | 'Tween' | 'Teen' | 'Young Adult' | 'Adult' | 'Wise & Fab';
  tagline: string;
  portraitUrl: string;
  favoriteStyle: string;
  favoriteStyleId: string;
  accentColor: string;
  landmarks: FaceLandmarks;
  zitCountRange: [number, number]; // inclusive, can include 0!
  reactions: CharacterReactions;
}

export interface ShopItem {
  id: string;
  name: string;
  category: ShopCategory;
  icon: string;
  description: string;
  cost: number;
  usesPerPack: number;     // 0 for permanent unlock
  permanent?: boolean;
  starterUses?: number;
  starterUnlocked?: boolean;
  power?: number;          // speed/effectiveness multiplier
  bonusCoins?: number;     // quality sparkle bonus
  accentColor: string;
  maskColor?: string;
  maskShimmer?: boolean;
  swatches?: string[];
  accessoryId?: AccessoryId;
  unlocksStamps?: StampId[];
  isStampBox?: boolean;
}

export interface StylePrompt {
  id: string;
  name: string;
  icon: string;
  badgeColor: string;
  description: string;
  suggestedColors: string[];
  suggestedAccessory: AccessoryId;
  suggestedStamps: StampId[];
  tip: string;
}

export interface ZitSpot {
  id: string;
  u: number;       // 0..1 canvas x
  v: number;       // 0..1 canvas y (top-down)
  radius: number;  // in 1024 canvas px
  cleared: boolean;
  healAnim: number;
}

export interface MakeoverScore {
  cleanPct: number;
  cleanStars: number;
  zitsTotal: number;
  zitsCleared: number;
  zitBonusNoBlemish: boolean;
  zitStars: number;
  maskPct: number;
  maskSoaked: boolean;
  maskStars: number;
  makeupStrokes: number;
  makeupVariety: number;
  accessoriesUsed: number;
  makeupStars: number;
  qualityScore: number;   // 0..100
  overallStars: number;   // 1..5
  basePayout: number;
  qualityBonus: number;
  supplyBonus: number;
  styleMatchBonus: number;
  clientTip: number;
  totalCoins: number;
  compliment: string;
}

export type FaceLayerKey =
  | 'dirt'
  | 'maskPaint'
  | 'shadowPaint'
  | 'linerPaint'
  | 'blushPaint'
  | 'highlightPaint'
  | 'lipsPaint'
  | 'artOverlay'
  | 'sparkle'
  | 'gloss';

export type SerializedFaceLayers = Partial<Record<FaceLayerKey, Blob | null>>;

export interface RestorableStageState {
  layers: SerializedFaceLayers;
  cleanPct: number;
  maskPct: number;
  maskGlowBoost: number;
  rinseAlpha: number;
  zits: ZitSpot[];
  makeupStrokes: number;
  consumedSupplyForStep: {
    clean: boolean;
    zits: boolean;
    mask: boolean;
  };
}

export interface RestorableSalonState extends RestorableStageState {
  step: StepId;
  maskPhase: 'apply' | 'soak' | 'done';
  stayInLines: boolean;
  selectedStyleId: string;
  zoneIntensity: ZoneIntensityMap;
  activeAccessories: Record<AccessoryId, boolean>;
  makeupToolsUsed: string[];
  usedSupplyIds: string[];
}

export interface CharacterDraft {
  characterId: string;
  updatedAt: number;
  previewDataUrl: string;
  state: RestorableSalonState;
}

export interface SavedCreation {
  id: string;
  characterId: string;
  characterName: string;
  createdAt: number;
  updatedAt: number;
  stars: number;
  qualityScore: number;
  styleId: string;
  styleName: string;
  snapshotDataUrl: string;
  state: RestorableSalonState;
}

export interface PlayerSave {
  coins: number;
  totalStars: number;
  completedCount: number;
  bestScores: Record<string, { stars: number; score: number }>;
  inventory: Record<string, number>;   // itemId -> remaining uses (or 1 if permanent owned)
  unlockedPermanent: Record<string, boolean>;
  settings: {
    musicEnabled: boolean;
    sfxEnabled: boolean;
    voiceEnabled: boolean;
  };
  playerName: string;
  playerAvatar: string;
}

export type RaceStatus = 'lobby' | 'countdown' | 'racing' | 'finished';

export type RaceStep = StepId | 'done';

export interface RaceRoom {
  code: string;
  hostId: string;
  characterId: string;
  status: RaceStatus;
  createdAt: number;
  startedAt: number | null;
  countdownEndsAt: number | null;
  expiresAt?: number;
}

export interface RacePlayer {
  id: string;
  name: string;
  avatar: string;
  isHost: boolean;
  isBot?: boolean;
  step: RaceStep;
  progress: number;          // 0..100
  finished: boolean;
  finishTimeMs: number | null;
  qualityScore: number | null;
  speedBonus: number | null;
  totalScore: number | null;
  snapshot: string | null;   // compact jpeg data URL
  updatedAt: number;
}
