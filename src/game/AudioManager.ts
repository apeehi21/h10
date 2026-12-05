import type { RoomMusicState } from '../../shared/protocol.ts';
import {
  MUSIC_TRACK_SLOTS,
  type GameSettings,
  type LocationId,
  type MusicPlayerState,
  type MusicTrackSlot,
} from '../types/game.ts';

// Gentle twilight pentatonic chord progressions per location (Hz)
const LOCATION_SCALES: Record<LocationId, number[]> = {
  courtyard: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25],
  romantic_house: [293.66, 329.63, 392.0, 440.0, 523.25, 587.33],
  coffee_shop: [220.0, 261.63, 329.63, 392.0, 493.88, 523.25],
  moonlight_beach: [196.0, 246.94, 293.66, 392.0, 440.0, 493.88],
  love_garden: [261.63, 329.63, 392.0, 493.88, 523.25, 659.25],
  fun_fair: [293.66, 369.99, 440.0, 523.25, 587.33, 659.25],
};

function resolveTrackAssetUrl(filePath: string): string {
  if (/^https?:\/\//i.test(filePath)) return filePath;
  const base =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  const cleanBase = base.endsWith('/') ? base : `${base}/`;
  const cleanFile = filePath.replace(/^\/+/, '');
  return `${cleanBase}${cleanFile}`;
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private currentLocation: LocationId = 'courtyard';
  private stepIndex = 0;
  private lastFootstepAt = 0;
  private settings: GameSettings;

  // 4-track music player (Slot 0 = uploaded MP3 static asset; Slots 1–3 reserved for upcoming uploads)
  private readonly tracks: ReadonlyArray<MusicTrackSlot> = MUSIC_TRACK_SLOTS;
  private currentTrackIndex = 0;
  private activeFilePath: string | null = null;
  private trackAudioEl: HTMLAudioElement | null = null;
  private trackPlaying = false;
  private autoplayBlocked = false;
  private updatedByName: string | null = null;
  private trackStatusMessage: string | null = null;
  private lastRoomMusic: RoomMusicState | null = null;
  private serverClockOffsetMs = 0;
  private onMusicStateChange: ((state: MusicPlayerState) => void) | null = null;

  constructor(settings: GameSettings) {
    this.settings = settings;
    this.currentTrackIndex = Math.max(
      0,
      Math.min(this.tracks.length - 1, settings.selectedTrackIndex ?? 0),
    );
  }

  setOnMusicStateChange(cb: ((state: MusicPlayerState) => void) | null): void {
    this.onMusicStateChange = cb;
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
      this.applyVolumes();
      this.startAmbientLoop();
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  updateSettings(settings: GameSettings): void {
    this.settings = settings;
    // Individual volume and mute settings always remain 100% local to each player
    this.applyVolumes();
  }

  setLocation(location: LocationId): void {
    this.currentLocation = location;
  }

  getMusicPlayerState(): MusicPlayerState {
    const active = this.tracks[this.currentTrackIndex];
    return {
      currentTrackIndex: this.currentTrackIndex,
      isPlaying: this.trackPlaying && Boolean(active?.filePath),
      tracks: this.tracks,
      statusMessage: this.trackStatusMessage,
      autoplayBlocked: this.autoplayBlocked,
      updatedByName: this.updatedByName,
    };
  }

  /**
   * Synchronize local static <audio> playback with the authoritative room-wide music state
   * broadcast over WebSocket. Audio files are loaded as normal static assets (never over WS),
   * and volume/mute controls stay completely local to this player.
   */
  applyRoomMusicState(roomMusic: RoomMusicState, serverTimeMs: number): MusicPlayerState {
    this.lastRoomMusic = { ...roomMusic };
    this.serverClockOffsetMs = Date.now() - serverTimeMs;
    this.updatedByName = roomMusic.updatedByName;

    const normalized =
      ((roomMusic.trackIndex % this.tracks.length) + this.tracks.length) % this.tracks.length;
    const trackChanged = normalized !== this.currentTrackIndex;
    this.currentTrackIndex = normalized;

    const slot = this.tracks[normalized];
    if (!slot || !slot.filePath) {
      this.stopTrackAudio();
      this.autoplayBlocked = false;
      this.trackStatusMessage = `${slot?.label ?? 'Selected track'} audio file has not been uploaded yet.`;
      return this.emitMusicState();
    }

    const targetSeconds = this.computeRoomTargetSeconds(roomMusic);

    if (!roomMusic.isPlaying) {
      this.autoplayBlocked = false;
      this.trackStatusMessage = null;
      if (trackChanged || this.activeFilePath !== slot.filePath) {
        this.stopTrackAudio();
      } else {
        this.pauseTrackAudio();
        if (this.trackAudioEl && Number.isFinite(targetSeconds)) {
          this.seekAudioSafely(this.trackAudioEl, targetSeconds);
        }
      }
      return this.emitMusicState();
    }

    // Room music is playing: ensure only this single track plays at the synchronized offset
    this.startTrackAudio(slot.filePath, targetSeconds);
    return this.emitMusicState();
  }

  /**
   * Called when the user clicks a Play button after browser autoplay restriction blocked start.
   */
  resumeBlockedPlayback(): MusicPlayerState {
    this.unlock();
    const slot = this.tracks[this.currentTrackIndex];
    if (!slot || !slot.filePath) {
      this.autoplayBlocked = false;
      this.trackStatusMessage = `${slot?.label ?? 'Track'} audio file has not been uploaded yet.`;
      return this.emitMusicState();
    }
    const targetSeconds = this.lastRoomMusic
      ? this.computeRoomTargetSeconds(this.lastRoomMusic)
      : undefined;
    this.autoplayBlocked = false;
    this.startTrackAudio(slot.filePath, targetSeconds);
    return this.emitMusicState();
  }

  resetRoomMusicOnLeave(): MusicPlayerState {
    this.lastRoomMusic = null;
    this.updatedByName = null;
    this.autoplayBlocked = false;
    this.trackStatusMessage = null;
    this.stopTrackAudio();
    return this.emitMusicState();
  }

  selectTrack(index: number): MusicPlayerState {
    const normalized = ((index % this.tracks.length) + this.tracks.length) % this.tracks.length;
    const wasPlaying = this.trackPlaying;
    this.stopTrackAudio();
    this.currentTrackIndex = normalized;
    this.autoplayBlocked = false;
    this.trackStatusMessage = null;

    const slot = this.tracks[this.currentTrackIndex];
    if (wasPlaying && slot?.filePath) {
      this.startTrackAudio(slot.filePath, 0);
    } else if (!slot?.filePath) {
      this.trackPlaying = false;
      this.trackStatusMessage = `${slot?.label ?? 'Selected track'} audio file has not been uploaded yet.`;
    }
    return this.emitMusicState();
  }

  nextTrack(): MusicPlayerState {
    return this.selectTrack(this.currentTrackIndex + 1);
  }

  prevTrack(): MusicPlayerState {
    return this.selectTrack(this.currentTrackIndex - 1);
  }

  toggleMusicPlayback(): MusicPlayerState {
    const slot = this.tracks[this.currentTrackIndex];
    if (!slot || !slot.filePath) {
      this.trackPlaying = false;
      this.autoplayBlocked = false;
      this.trackStatusMessage = `${slot?.label ?? 'Track'} audio file has not been uploaded yet.`;
      return this.emitMusicState();
    }

    if (this.trackPlaying) {
      this.pauseTrackAudio();
      this.autoplayBlocked = false;
      this.trackStatusMessage = null;
    } else {
      this.startTrackAudio(slot.filePath);
    }
    return this.emitMusicState();
  }

  playClick(): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.05);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playFootstep(running: boolean): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const nowMs = performance.now();
    const interval = running ? 240 : 380;
    if (nowMs - this.lastFootstepAt < interval) return;
    this.lastFootstepAt = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = this.currentLocation === 'moonlight_beach' ? 115 : 155;
    osc.frequency.setValueAtTime(baseFreq + Math.random() * 25, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.06);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playJump(): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playInteract(): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain).connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  playFirework(): void {
    if (!this.ctx || !this.sfxGain || this.settings.muted) return;
    const now = this.ctx.currentTime;

    // Sparkle chime burst
    const sparkleNotes = [784, 987.77, 1174.66, 1567.98];
    sparkleNotes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + 0.12 + idx * 0.05;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      osc.connect(gain).connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.46);
    });

    // Soft pop
    const popOsc = this.ctx.createOscillator();
    const popGain = this.ctx.createGain();
    popOsc.type = 'triangle';
    popOsc.frequency.setValueAtTime(190, now + 0.08);
    popOsc.frequency.exponentialRampToValueAtTime(42, now + 0.28);
    popGain.gain.setValueAtTime(0.24, now + 0.08);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    popOsc.connect(popGain).connect(this.sfxGain);
    popOsc.start(now + 0.08);
    popOsc.stop(now + 0.31);
  }

  dispose(): void {
    this.onMusicStateChange = null;
    this.stopTrackAudio();
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }

  private emitMusicState(): MusicPlayerState {
    const state = this.getMusicPlayerState();
    this.onMusicStateChange?.(state);
    return state;
  }

  private computeRoomTargetSeconds(roomMusic: RoomMusicState): number {
    if (!roomMusic.isPlaying) {
      return Math.max(0, roomMusic.offsetSeconds);
    }
    const estimatedServerNow = Date.now() - this.serverClockOffsetMs;
    const elapsedSec = Math.max(0, (estimatedServerNow - roomMusic.startedAtServerTime) / 1000);
    return Math.max(0, roomMusic.offsetSeconds + elapsedSec);
  }

  private seekAudioSafely(audioEl: HTMLAudioElement, targetSeconds: number): void {
    if (!Number.isFinite(targetSeconds) || targetSeconds < 0) return;
    const applySeek = () => {
      if (!Number.isFinite(audioEl.duration) || audioEl.duration <= 0) return;
      const wrapped = targetSeconds % audioEl.duration;
      if (Math.abs(audioEl.currentTime - wrapped) > 1.1) {
        try {
          audioEl.currentTime = wrapped;
        } catch {
          // ignore if media not seekable yet
        }
      }
    };

    if (audioEl.readyState >= 1 && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
      applySeek();
    } else {
      audioEl.addEventListener('loadedmetadata', applySeek, { once: true });
    }
  }

  private getEffectiveMusicVolume(): number {
    if (this.settings.muted) return 0;
    return Math.max(0, Math.min(1, this.settings.masterVolume * this.settings.musicVolume));
  }

  private getEffectiveSfxVolume(): number {
    if (this.settings.muted) return 0;
    return Math.max(0, Math.min(1, this.settings.masterVolume * this.settings.sfxVolume));
  }

  private startTrackAudio(filePath: string, targetSeconds?: number): void {
    if (typeof Audio === 'undefined') {
      this.trackPlaying = true;
      this.autoplayBlocked = false;
      this.trackStatusMessage = null;
      return;
    }

    const resolvedUrl = resolveTrackAssetUrl(filePath);
    if (!this.trackAudioEl || this.activeFilePath !== filePath) {
      this.stopTrackAudio();
      const audioEl = new Audio(resolvedUrl);
      audioEl.loop = true;
      audioEl.preload = 'auto';
      audioEl.addEventListener('error', () => {
        if (this.trackAudioEl !== audioEl) return;
        this.trackPlaying = false;
        this.autoplayBlocked = false;
        this.trackStatusMessage = 'Audio file is missing or could not be decoded.';
        this.emitMusicState();
      });
      this.trackAudioEl = audioEl;
      this.activeFilePath = filePath;
    }

    const audioEl = this.trackAudioEl;
    audioEl.volume = this.getEffectiveMusicVolume();
    if (typeof targetSeconds === 'number') {
      this.seekAudioSafely(audioEl, targetSeconds);
    }

    this.trackPlaying = true;
    this.autoplayBlocked = false;
    this.trackStatusMessage = null;

    const playPromise = audioEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      void playPromise.catch((err: unknown) => {
        if (this.trackAudioEl !== audioEl) return;
        const isNotAllowed =
          err instanceof DOMException && err.name === 'NotAllowedError';
        this.trackPlaying = false;
        this.autoplayBlocked = isNotAllowed;
        this.trackStatusMessage = isNotAllowed
          ? 'Browser blocked autoplay. Click Play to listen with your room.'
          : 'Audio file could not be played in this browser.';
        this.emitMusicState();
      });
    }
  }

  private pauseTrackAudio(): void {
    this.trackPlaying = false;
    if (this.trackAudioEl) {
      this.trackAudioEl.pause();
    }
  }

  private stopTrackAudio(): void {
    this.trackPlaying = false;
    this.activeFilePath = null;
    if (this.trackAudioEl) {
      this.trackAudioEl.pause();
      try {
        this.trackAudioEl.currentTime = 0;
      } catch {
        // ignore
      }
      this.trackAudioEl.removeAttribute('src');
      this.trackAudioEl = null;
    }
  }

  private applyVolumes(): void {
    const musicVol = this.getEffectiveMusicVolume();
    const sfxVol = this.getEffectiveSfxVolume();
    if (this.trackAudioEl) {
      this.trackAudioEl.volume = musicVol;
    }
    if (!this.ctx || !this.musicGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.musicGain.gain.setTargetAtTime(musicVol * 0.18, now, 0.08);
    this.sfxGain.gain.setTargetAtTime(sfxVol * 0.65, now, 0.05);
  }

  private startAmbientLoop(): void {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = setInterval(() => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running' || this.settings.muted) {
        return;
      }
      // Pause ambient chime bed when a user-provided music track is actively playing
      if (this.trackPlaying) return;
      if (this.getEffectiveMusicVolume() <= 0.01) return;

      const scale = LOCATION_SCALES[this.currentLocation] ?? LOCATION_SCALES.courtyard;
      const pattern = [0, 2, 4, 3, 1, 4, 5, 2];
      const freq = scale[pattern[this.stepIndex % pattern.length]];
      this.stepIndex++;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.45);

      osc.connect(gain).connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 1.5);
    }, 950);
  }
}
