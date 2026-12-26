import { Character, VoiceTrigger } from '../types';
import { VOICE_MANIFEST } from './voiceManifest';

export interface SpeechBubbleEvent {
  text: string;
  id: number;
  emoji: string;
}

const TRIGGER_EMOJI: Record<VoiceTrigger, string> = {
  welcome: '💕',
  clean: '🫧',
  zit_pop: '✨',
  no_zits: '🌟',
  mask_apply: '🍓',
  mask_soak: '😌',
  mask_rinse: '💦',
  eyeshadow: '🎨',
  blush: '🌸',
  lips: '💋',
  glitter: '✨',
  gem: '💎',
  tiara: '👑',
  spin_3d: '🔄',
  finish: '🎉',
  shop_buy: '🛍️',
};

type VoiceGroup = 'kid' | 'young' | 'adult';

function voiceGroupForCharacter(char?: Character): VoiceGroup {
  if (!char) return 'kid';
  if (char.ageGroup === 'Adult') return 'adult';
  if (char.ageGroup === 'Teen' || char.ageGroup === 'Young Adult') return 'young';
  return 'kid';
}

type BubbleListener = (event: SpeechBubbleEvent) => void;

class VoiceEngine {
  public voiceEnabled = true;
  private listeners = new Set<BubbleListener>();
  private lastSpokenAt: Record<string, number> = {};
  private eventSeq = 0;
  private currentAudio: HTMLAudioElement | null = null;
  private cachedVoice: SpeechSynthesisVoice | null = null;

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.pickVoice();
      window.speechSynthesis.addEventListener?.('voiceschanged', () => {
        this.pickVoice();
      });
    }
  }

  private pickVoice(): void {
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices.length) return;
      const preferredNames = [
        'Ava',
        'Zoe',
        'Samantha',
        'Allison',
        'Google US English',
        'Karen',
        'Moira',
      ];
      for (const pref of preferredNames) {
        const hit = voices.find((v) => v.lang.startsWith('en') && v.name.includes(pref));
        if (hit) {
          this.cachedVoice = hit;
          return;
        }
      }
      this.cachedVoice = voices.find((v) => v.lang.startsWith('en')) || voices[0];
    } catch {
      // ignore
    }
  }

  public subscribe(listener: BubbleListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private playFallbackSpeech(text: string): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      if (this.cachedVoice) utter.voice = this.cachedVoice;
      // Keep fallback natural instead of robotic chipmunk pitch!
      utter.pitch = 1.05;
      utter.rate = 1.0;
      utter.volume = 0.85;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore synthesis errors on restricted devices
    }
  }

  public sayLine(
    text: string,
    emoji = '💬',
    cooldownKey = 'custom',
    cooldownMs = 0,
    voiceGroup: VoiceGroup = 'kid'
  ): void {
    const now = Date.now();
    if (cooldownMs > 0 && now - (this.lastSpokenAt[cooldownKey] || 0) < cooldownMs) {
      return;
    }
    this.lastSpokenAt[cooldownKey] = now;

    const event: SpeechBubbleEvent = {
      text,
      emoji,
      id: ++this.eventSeq,
    };
    this.listeners.forEach((l) => l(event));

    if (!this.voiceEnabled || typeof window === 'undefined') {
      return;
    }

    this.stop();

    const clipUrl =
      VOICE_MANIFEST[`${voiceGroup}:${text}`] ||
      VOICE_MANIFEST[`shared:${text}`] ||
      VOICE_MANIFEST[`kid:${text}`] ||
      VOICE_MANIFEST[`young:${text}`] ||
      VOICE_MANIFEST[`adult:${text}`];

    if (clipUrl) {
      const audio = new Audio(clipUrl);
      audio.volume = 0.9;
      this.currentAudio = audio;
      audio.play().catch(() => {
        // Ignore autoplay block on first un-interacted load
      });
      return;
    }

    this.playFallbackSpeech(text);
  }

  public react(character: Character, trigger: VoiceTrigger, cooldownMs = 4500): void {
    const pool = character.reactions[trigger];
    if (!pool || !pool.length) return;
    const text = pool[Math.floor(Math.random() * pool.length)];
    this.sayLine(
      text,
      TRIGGER_EMOJI[trigger],
      `${character.id}:${trigger}`,
      cooldownMs,
      voiceGroupForCharacter(character)
    );
  }

  public stop(): void {
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch {
        // ignore
      }
      this.currentAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }
}

export const voiceEngine = new VoiceEngine();
