import { Character, VoiceTrigger } from '../types';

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

type BubbleListener = (event: SpeechBubbleEvent) => void;

class VoiceEngine {
  public voiceEnabled = true;
  private listeners = new Set<BubbleListener>();
  private lastSpokenAt: Record<string, number> = {};
  private eventSeq = 0;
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
        'Samantha',
        'Flo',
        'Shelley',
        'Sandy',
        'Grandma',
        'Karen',
        'Victoria',
        'Moira',
        'Google US English',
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

  public sayLine(text: string, emoji = '💬', cooldownKey = 'custom', cooldownMs = 0): void {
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

    if (!this.voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }

    try {
      // Cancel stale queued speech so kids never hear a 10-line backlog
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      if (this.cachedVoice) utter.voice = this.cachedVoice;
      utter.pitch = 1.55 + Math.random() * 0.16; // playful cheerful kid/fairy pitch
      utter.rate = 1.07 + Math.random() * 0.06;
      utter.volume = 0.85;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore synthesis errors on restricted devices
    }
  }

  public react(character: Character, trigger: VoiceTrigger, cooldownMs = 4500): void {
    const pool = character.reactions[trigger];
    if (!pool || !pool.length) return;
    const text = pool[Math.floor(Math.random() * pool.length)];
    this.sayLine(text, TRIGGER_EMOJI[trigger], `${character.id}:${trigger}`, cooldownMs);
  }

  public stop(): void {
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
