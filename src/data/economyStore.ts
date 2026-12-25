import { PlayerSave } from '../types';
import { SHOP_ITEMS } from './shopItems';

const SAVE_KEY = 'sugar_glow_save_v1';

export const STARTING_COINS = 200;

export function createDefaultSave(): PlayerSave {
  const inventory: Record<string, number> = {};
  const unlockedPermanent: Record<string, boolean> = {};

  for (const item of SHOP_ITEMS) {
    if (item.permanent) {
      unlockedPermanent[item.id] = Boolean(item.starterUnlocked);
    } else {
      inventory[item.id] = item.starterUses ?? 0;
    }
  }

  return {
    coins: STARTING_COINS,
    totalStars: 0,
    completedCount: 0,
    bestScores: {},
    inventory,
    unlockedPermanent,
    settings: {
      musicEnabled: true,
      sfxEnabled: true,
      voiceEnabled: true,
    },
    playerName: '',
    playerAvatar: '🧁',
  };
}

export function loadSave(): PlayerSave {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<PlayerSave>;
    const defaults = createDefaultSave();

    // Generously merge newly unlocked starter items into existing saves without losing coins/stars!
    const mergedInventory: Record<string, number> = { ...defaults.inventory };
    for (const item of SHOP_ITEMS) {
      if (item.permanent) continue;
      const savedQty = parsed.inventory?.[item.id];
      if (typeof savedQty === 'number') {
        mergedInventory[item.id] =
          item.starterUses && item.starterUses > 0 ? Math.max(savedQty, item.starterUses) : savedQty;
      }
    }

    const mergedPermanent: Record<string, boolean> = { ...defaults.unlockedPermanent };
    for (const item of SHOP_ITEMS) {
      if (!item.permanent) continue;
      mergedPermanent[item.id] = Boolean(
        item.starterUnlocked || parsed.unlockedPermanent?.[item.id]
      );
    }

    return {
      ...defaults,
      ...parsed,
      inventory: mergedInventory,
      unlockedPermanent: mergedPermanent,
      bestScores: {
        ...(parsed.bestScores || {}),
      },
      settings: {
        ...defaults.settings,
        ...(parsed.settings || {}),
      },
    };
  } catch {
    return createDefaultSave();
  }
}

export function persistSave(save: PlayerSave): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // ignore storage errors
  }
}

export function resetSave(): PlayerSave {
  const fresh = createDefaultSave();
  persistSave(fresh);
  return fresh;
}

export function hasAnyUsableInCategory(
  save: PlayerSave,
  category: 'cleanser' | 'zitCare' | 'mask'
): boolean {
  return SHOP_ITEMS.some(
    (item) => item.category === category && (save.inventory[item.id] ?? 0) > 0
  );
}

export function needsCandyJobRescue(save: PlayerSave): boolean {
  const missingEssential =
    !hasAnyUsableInCategory(save, 'cleanser') ||
    !hasAnyUsableInCategory(save, 'zitCare') ||
    !hasAnyUsableInCategory(save, 'mask');
  return save.coins < 16 && missingEssential;
}
