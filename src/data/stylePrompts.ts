import { StampId, StylePrompt } from '../types';

export const STAMP_META: Record<
  StampId,
  { label: string; icon: string; packId: string }
> = {
  heartGem: { label: 'Heart Gem', icon: '💖', packId: 'gem_box' },
  diamondGem: { label: 'Diamond', icon: '💎', packId: 'gem_box' },
  starGem: { label: 'Star Gem', icon: '⭐', packId: 'gem_box' },
  butterfly: { label: 'Butterfly', icon: '🦋', packId: 'fairy_stamps' },
  rainbow: { label: 'Rainbow', icon: '🌈', packId: 'fairy_stamps' },
  crown: { label: 'Mini Crown', icon: '👑', packId: 'fairy_stamps' },
  moon: { label: 'Moon', icon: '🌙', packId: 'fairy_stamps' },
  flower: { label: 'Blossom', icon: '🌸', packId: 'fairy_stamps' },
  whiskers: { label: 'Cat Whiskers', icon: '🐱', packId: 'fairy_stamps' },
};

export const STYLE_PROMPTS: StylePrompt[] = [
  {
    id: 'princess',
    name: 'Royal Rose Princess',
    icon: '👑',
    badgeColor: '#ff7ec3',
    description: 'Rosy cheeks, shimmery rose eyes, glossy berry lips & a tiara!',
    suggestedColors: ['#ff85c0', '#fbbf24', '#f43f5e'],
    suggestedAccessory: 'tiara',
    suggestedStamps: ['heartGem', 'diamondGem'],
    tip: 'Add a golden crown & heart gem near the eye!',
  },
  {
    id: 'fairy',
    name: 'Pastel Sugar Fairy',
    icon: '🧚',
    badgeColor: '#c4b5fd',
    description: 'Lavender & mint eyelids, fairy dust, flower crown & soft pink lips!',
    suggestedColors: ['#c8a8ff', '#9cf2c8', '#ff9ecf'],
    suggestedAccessory: 'flowerCrown',
    suggestedStamps: ['starGem', 'flower'],
    tip: 'Scatter lots of Sugar Star Dust across cheeks!',
  },
  {
    id: 'unicorn',
    name: 'Starry Unicorn Glow',
    icon: '🦄',
    badgeColor: '#67e8f9',
    description: 'Aqua shimmer, moonbeam highlighter, sparkles & magical stars!',
    suggestedColors: ['#38bdf8', '#e879f9', '#ffe066'],
    suggestedAccessory: 'earrings',
    suggestedStamps: ['starGem', 'moon'],
    tip: 'Use the Strength slider to dial in the starlight glow!',
  },
  {
    id: 'butterfly',
    name: 'Rainbow Butterfly',
    icon: '🦋',
    badgeColor: '#fb923c',
    description: 'Colorful rainbow lids, playful cheek stamps & bold glossy lips!',
    suggestedColors: ['#ff4d8d', '#38e882', '#33c3ff'],
    suggestedAccessory: 'bow',
    suggestedStamps: ['butterfly', 'rainbow'],
    tip: 'Try mixing two bright eyeshadow colors!',
  },
  {
    id: 'freestyle',
    name: 'Free Style Magic!',
    icon: '✨',
    badgeColor: '#facc15',
    description: 'Follow your imagination — any color, gem, or look goes!',
    suggestedColors: ['#ff9ecf', '#ffe066', '#8be3ff'],
    suggestedAccessory: 'bow',
    suggestedStamps: ['heartGem', 'starGem'],
    tip: 'Every creative masterpiece earns big tips!',
  },
];
