import { Character, MakeoverScore } from '../types';
import { getShopItem } from '../data/shopItems';

export interface MakeoverMetrics {
  cleanPct: number;
  zitsTotal: number;
  zitsCleared: number;
  maskPct: number;
  maskSoaked: boolean;
  makeupStrokes: number;
  toolsUsed: string[]; // distinct tool categories used in Step 4
  accessoriesUsed: string[];
  usedSupplyIds: string[];
  selectedStyleId: string;
}

const COMPLIMENTS_5 = [
  'Royal Candyland Masterpiece! Pure Magic!',
  'OMG, Fairytale Perfection — Five Sparkling Stars!',
  'Crown-Worthy Superstar Glam!',
];
const COMPLIMENTS_4 = [
  'So Sweet & Shimmery! Your Client Is Beaming!',
  'Gorgeous Glow-Up! Almost Ready for the Castle Ball!',
];
const COMPLIMENTS_3 = [
  'Cute & Playful Makeover! Try Adding Extra Sparkles Next!',
  'Pretty Glow! Don’t Forget Every Step for Big Tips!',
];

export function calculateMakeoverScore(
  character: Character,
  m: MakeoverMetrics
): MakeoverScore {
  const cleanPct = Math.min(100, Math.round(m.cleanPct));
  const cleanStars =
    cleanPct >= 88 ? 5 : cleanPct >= 70 ? 4 : cleanPct >= 45 ? 3 : cleanPct >= 20 ? 2 : 1;

  const zitBonusNoBlemish = m.zitsTotal === 0;
  const zitRatio = zitBonusNoBlemish ? 1 : m.zitsCleared / Math.max(1, m.zitsTotal);
  const zitStars = zitRatio >= 1 ? 5 : zitRatio >= 0.7 ? 4 : zitRatio >= 0.4 ? 3 : 2;

  const maskPct = Math.min(100, Math.round(m.maskPct));
  const maskStars =
    maskPct >= 72 && m.maskSoaked
      ? 5
      : maskPct >= 55
        ? 4
        : maskPct >= 30
          ? 3
          : maskPct >= 10
            ? 2
            : 1;

  const varietyCount = m.toolsUsed.length;
  const makeupStars =
    varietyCount >= 4 && m.makeupStrokes >= 10
      ? 5
      : varietyCount >= 3 && m.makeupStrokes >= 6
        ? 4
        : varietyCount >= 2 || m.makeupStrokes >= 4
          ? 3
          : m.makeupStrokes >= 1
            ? 2
            : 1;

  const avgStars = (cleanStars + zitStars + maskStars + makeupStars) / 4;
  const overallStars = Math.max(1, Math.min(5, Math.round(avgStars)));

  const qualityScore = Math.min(
    100,
    Math.round(
      cleanPct * 0.25 +
        zitRatio * 25 +
        Math.min(1, maskPct / 80) * (m.maskSoaked ? 25 : 16) +
        Math.min(1, varietyCount / 4) * 15 +
        Math.min(1, m.makeupStrokes / 12) * 10
    )
  );

  let supplyBonus = 0;
  const seen = new Set<string>();
  for (const id of m.usedSupplyIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const item = getShopItem(id);
    if (item?.bonusCoins) supplyBonus += item.bonusCoins;
  }

  const basePayout = 35;
  const qualityBonus = Math.round(qualityScore * 0.45);
  const styleMatchBonus =
    m.selectedStyleId === character.favoriteStyleId ? 15 : 0;
  const clientTip =
    overallStars >= 5
      ? 22
      : overallStars === 4
        ? 14
        : overallStars === 3
          ? 8
          : 4;

  const totalCoins =
    basePayout +
    qualityBonus +
    supplyBonus +
    styleMatchBonus +
    clientTip +
    (zitBonusNoBlemish ? 8 : 0);

  const pool =
    overallStars >= 5 ? COMPLIMENTS_5 : overallStars >= 4 ? COMPLIMENTS_4 : COMPLIMENTS_3;
  const compliment = pool[Math.floor(Math.random() * pool.length)];

  return {
    cleanPct,
    cleanStars,
    zitsTotal: m.zitsTotal,
    zitsCleared: m.zitsCleared,
    zitBonusNoBlemish,
    zitStars,
    maskPct,
    maskSoaked: m.maskSoaked,
    maskStars,
    makeupStrokes: m.makeupStrokes,
    makeupVariety: varietyCount,
    accessoriesUsed: m.accessoriesUsed.length,
    makeupStars,
    qualityScore,
    overallStars,
    basePayout,
    qualityBonus,
    supplyBonus,
    styleMatchBonus,
    clientTip,
    totalCoins,
    compliment,
  };
}
