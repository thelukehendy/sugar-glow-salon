// Sugar Glow Salon audio engine:
// - Real studio royalty-free chill happy music playlist ("Carefree" & "Whimsy Groove"
//   by Kevin MacLeod, incompetech.com, CC BY 4.0) via HTML5 Audio with gentle fades
// - Soft, pleasant Web Audio pop/chime/sparkle sound effects (no harsh 8-bit buzz!)

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  url: string;
}

export const MUSIC_PLAYLIST: MusicTrack[] = [
  {
    id: 'carefree',
    title: 'Carefree',
    artist: 'Kevin MacLeod',
    url: './audio/carefree.mp3',
  },
  {
    id: 'whimsy-groove',
    title: 'Whimsy Groove',
    artist: 'Kevin MacLeod',
    url: './audio/whimsy-groove.mp3',
  },
];

const TARGET_MUSIC_VOLUME = 0.22;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private audioEl: HTMLAudioElement | null = null;
  private trackIndex = 0;
  private fadeTimer: number | null = null;
  private lastHoverAt = 0;
  private lastBrushAt = 0;
  private lastBubbleAt = 0;

  public musicEnabled = true;
  public sfxEnabled = true;
  private musicStarted = false;

  public getCurrentTrack(): MusicTrack {
    return MUSIC_PLAYLIST[this.trackIndex % MUSIC_PLAYLIST.length];
  }

  public init(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxEnabled ? 0.34 : 0;
        this.sfxGain.connect(this.ctx.destination);
      }
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.audioEl && typeof Audio !== 'undefined') {
      const el = new Audio(this.getCurrentTrack().url);
      el.preload = 'auto';
      el.volume = 0;
      el.addEventListener('ended', () => {
        this.nextTrack(false);
      });
      this.audioEl = el;
    }

    if (this.musicEnabled && !this.musicStarted) {
      this.startMusic();
    }
  }

  private fadeTo(targetVol: number, durationMs = 550): void {
    const el = this.audioEl;
    if (!el) return;
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    const startVol = el.volume;
    const steps = 14;
    const stepMs = Math.max(20, Math.round(durationMs / steps));
    let n = 0;
    this.fadeTimer = window.setInterval(() => {
      n += 1;
      const t = Math.min(1, n / steps);
      el.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * t));
      if (t >= 1) {
        if (this.fadeTimer !== null) {
          window.clearInterval(this.fadeTimer);
          this.fadeTimer = null;
        }
        if (targetVol === 0 && !this.musicEnabled) {
          el.pause();
        }
      }
    }, stepMs);
  }

  public startMusic(): void {
    if (!this.musicEnabled || !this.audioEl) return;
    this.musicStarted = true;
    const p = this.audioEl.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        this.fadeTo(TARGET_MUSIC_VOLUME, 700);
      }).catch(() => {
        // Wait for next user gesture if autoplay was blocked
        this.musicStarted = false;
      });
    } else {
      this.fadeTo(TARGET_MUSIC_VOLUME, 700);
    }
  }

  public stopMusic(): void {
    this.musicStarted = false;
    this.fadeTo(0, 320);
  }

  public nextTrack(playClick = true): MusicTrack {
    this.trackIndex = (this.trackIndex + 1) % MUSIC_PLAYLIST.length;
    const track = this.getCurrentTrack();
    if (this.audioEl) {
      this.audioEl.src = track.url;
      this.audioEl.currentTime = 0;
      this.audioEl.volume = 0;
      if (this.musicEnabled) {
        this.musicStarted = true;
        this.audioEl
          .play()
          .then(() => this.fadeTo(TARGET_MUSIC_VOLUME, 550))
          .catch(() => {
            this.musicStarted = false;
          });
      }
    }
    if (playClick) this.playPop(1.06);
    return track;
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (enabled) {
      this.init();
      this.startMusic();
    } else {
      this.stopMusic();
    }
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(enabled ? 0.34 : 0, this.ctx.currentTime, 0.04);
    }
  }

  private freq(midi: number): number {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  public playHover(): void {
    if (!this.sfxEnabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastHoverAt < 75) return;
    this.lastHoverAt = nowMs;

    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = [81, 84, 86, 88, 91];
    const midi = notes[Math.floor(Math.random() * notes.length)];

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.freq(midi), now);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  // Soft juicy candy bubble POP on button clicks!
  public playPop(pitchBoost = 1): void {
    this.init();
    if (!this.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(290 * pitchBoost, now);
    osc.frequency.exponentialRampToValueAtTime(680 * pitchBoost, now + 0.05);
    osc.frequency.exponentialRampToValueAtTime(410 * pitchBoost, now + 0.095);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.28, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playBubble(): void {
    if (!this.sfxEnabled || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const nowMs = performance.now();
    if (nowMs - this.lastBubbleAt < 120) return;
    this.lastBubbleAt = nowMs;

    const now = this.ctx.currentTime;
    const base = 360 + Math.random() * 240;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.9, now + 0.07);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.12, now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public playZitPop(): void {
    this.init();
    if (!this.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.08);
    env.gain.setValueAtTime(0.001, now);
    env.gain.exponentialRampToValueAtTime(0.32, now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.13);

    [88, 93, 96].forEach((m, i) => {
      const t = now + 0.06 + i * 0.04;
      const o = this.ctx!.createOscillator();
      const e = this.ctx!.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(this.freq(m), t);
      e.gain.setValueAtTime(0.0001, t);
      e.gain.exponentialRampToValueAtTime(0.14, t + 0.01);
      e.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(e);
      e.connect(this.sfxGain!);
      o.start(t);
      o.stop(t + 0.2);
    });
  }

  public playBrush(): void {
    if (!this.sfxEnabled || !this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const nowMs = performance.now();
    if (nowMs - this.lastBrushAt < 105) return;
    this.lastBrushAt = nowMs;

    const now = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.065);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400 + Math.random() * 1100;
    filter.Q.value = 1.4;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.06, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    noise.connect(filter);
    filter.connect(env);
    env.connect(this.sfxGain);
    noise.start(now);
  }

  public playGemPlace(): void {
    this.init();
    if (!this.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [88, 93, 98].forEach((m, i) => {
      const t = now + i * 0.035;
      const o = this.ctx!.createOscillator();
      const e = this.ctx!.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(this.freq(m), t);
      e.gain.setValueAtTime(0.0001, t);
      e.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
      e.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(e);
      e.connect(this.sfxGain!);
      o.start(t);
      o.stop(t + 0.27);
    });
  }

  public playStepFanfare(): void {
    this.init();
    if (!this.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = [65, 69, 72, 77, 81, 84];
    notes.forEach((m, i) => {
      const t = now + i * 0.065;
      const o = this.ctx!.createOscillator();
      const e = this.ctx!.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(this.freq(m), t);
      e.gain.setValueAtTime(0.0001, t);
      e.gain.exponentialRampToValueAtTime(0.2, t + 0.015);
      e.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      o.connect(e);
      e.connect(this.sfxGain!);
      o.start(t);
      o.stop(t + 0.44);
    });
  }

  public playCoinClink(count = 5): void {
    this.init();
    if (!this.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < count; i++) {
      const t = now + i * 0.08;
      const o = this.ctx.createOscillator();
      const e = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(1040 + (i % 3) * 200, t);
      e.gain.setValueAtTime(0.0001, t);
      e.gain.exponentialRampToValueAtTime(0.16, t + 0.008);
      e.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(e);
      e.connect(this.sfxGain);
      o.start(t);
      o.stop(t + 0.24);
    }
  }

  public playCountdownBeep(go = false): void {
    this.init();
    if (!this.sfxEnabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const e = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(go ? 784 : 523.25, now);
    e.gain.setValueAtTime(0.001, now);
    e.gain.exponentialRampToValueAtTime(0.24, now + 0.015);
    e.gain.exponentialRampToValueAtTime(0.0001, now + (go ? 0.35 : 0.18));
    o.connect(e);
    e.connect(this.sfxGain);
    o.start(now);
    o.stop(now + 0.38);
  }
}

export const soundEngine = new SoundEngine();
