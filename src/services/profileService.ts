import {
  getCanonicalAppearance,
  sanitizeCharacterType,
  sanitizePlayerName,
  type CharacterType,
} from '../../shared/protocol.ts';
import type { GameSettings, PlayerProfile } from '../types/game.ts';
import { DEFAULT_SETTINGS } from '../types/game.ts';

const PROFILE_STORAGE_KEY = 'olw_player_profile_v2';
const LEGACY_PROFILE_STORAGE_KEY = 'olw_player_profile_v1';
const SETTINGS_STORAGE_KEY = 'olw_game_settings_v1';

function generateLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `prof_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

export function createDefaultProfile(characterType: CharacterType = 'male'): PlayerProfile {
  return {
    profileId: generateLocalId(),
    name: '',
    characterType,
    appearance: getCanonicalAppearance(characterType),
    updatedAt: Date.now(),
  };
}

export function loadLocalProfile(): PlayerProfile {
  try {
    const raw =
      window.localStorage.getItem(PROFILE_STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_PROFILE_STORAGE_KEY);
    if (!raw) {
      const created = createDefaultProfile('male');
      saveLocalProfile(created);
      return created;
    }
    const parsed = JSON.parse(raw) as Partial<PlayerProfile> & {
      appearance?: { outfitStyle?: string; hairStyle?: string };
    };
    const inferredType: CharacterType =
      parsed.characterType === 'male' || parsed.characterType === 'female'
        ? parsed.characterType
        : parsed.appearance?.outfitStyle === 'polka_dress' ||
            parsed.appearance?.hairStyle === 'braid'
          ? 'female'
          : 'male';
    const characterType = sanitizeCharacterType(inferredType);

    return {
      profileId:
        typeof parsed.profileId === 'string' && parsed.profileId.length > 4
          ? parsed.profileId
          : generateLocalId(),
      name: sanitizePlayerName(parsed.name),
      characterType,
      appearance: getCanonicalAppearance(characterType),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return createDefaultProfile('male');
  }
}

export function saveLocalProfile(profile: PlayerProfile): void {
  try {
    const characterType = sanitizeCharacterType(profile.characterType);
    const clean: PlayerProfile = {
      ...profile,
      name: sanitizePlayerName(profile.name),
      characterType,
      appearance: getCanonicalAppearance(characterType),
    };
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors in restricted iframe environments
  }
}

export interface SaveSettingsResult {
  ok: boolean;
  error?: string;
}

function sanitizeGraphicsQuality(input: unknown): GameSettings['graphicsQuality'] {
  if (input === 'low' || input === 'medium' || input === 'high') {
    return input;
  }
  // Migrate legacy 'balanced' preference cleanly to 'medium'
  if (input === 'balanced') {
    return 'medium';
  }
  return DEFAULT_SETTINGS.graphicsQuality;
}

export function loadSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings> & { graphicsQuality?: unknown };
    return {
      masterVolume:
        typeof parsed.masterVolume === 'number' && Number.isFinite(parsed.masterVolume)
          ? Math.max(0, Math.min(1, parsed.masterVolume))
          : DEFAULT_SETTINGS.masterVolume,
      musicVolume:
        typeof parsed.musicVolume === 'number' && Number.isFinite(parsed.musicVolume)
          ? Math.max(0, Math.min(1, parsed.musicVolume))
          : DEFAULT_SETTINGS.musicVolume,
      sfxVolume:
        typeof parsed.sfxVolume === 'number' && Number.isFinite(parsed.sfxVolume)
          ? Math.max(0, Math.min(1, parsed.sfxVolume))
          : DEFAULT_SETTINGS.sfxVolume,
      muted: Boolean(parsed.muted),
      selectedTrackIndex:
        typeof parsed.selectedTrackIndex === 'number' && Number.isInteger(parsed.selectedTrackIndex)
          ? Math.max(0, Math.min(3, parsed.selectedTrackIndex))
          : DEFAULT_SETTINGS.selectedTrackIndex,
      cameraSensitivity:
        typeof parsed.cameraSensitivity === 'number' && Number.isFinite(parsed.cameraSensitivity)
          ? Math.max(0.4, Math.min(2.0, parsed.cameraSensitivity))
          : DEFAULT_SETTINGS.cameraSensitivity,
      graphicsQuality: sanitizeGraphicsQuality(parsed.graphicsQuality),
      showDesktopJoystick: Boolean(parsed.showDesktopJoystick),
      interactionRadius:
        typeof parsed.interactionRadius === 'number' && Number.isFinite(parsed.interactionRadius)
          ? Math.max(2.5, Math.min(7.0, parsed.interactionRadius))
          : DEFAULT_SETTINGS.interactionRadius,
      showInteractionRing:
        typeof parsed.showInteractionRing === 'boolean'
          ? parsed.showInteractionRing
          : DEFAULT_SETTINGS.showInteractionRing,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): SaveSettingsResult {
  try {
    const serialized = JSON.stringify(settings);
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, serialized);
    const verified = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (verified !== serialized) {
      return {
        ok: false,
        error: 'Settings could not be verified in browser storage.',
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Unable to save settings in this browser storage context.',
    };
  }
}
