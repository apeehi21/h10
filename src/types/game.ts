import {
  DEFAULT_INTERACT_RADIUS,
  SHARED_MUSIC_TRACK_SLOTS,
  type CharacterAppearance,
  type CharacterType,
  type ChatMessage,
  type MusicTrackSlotDef,
  type PlayerNetworkState,
} from '../../shared/protocol.ts';

export type AppScreen = 'menu' | 'world';

export type LocationId =
  | 'courtyard'
  | 'romantic_house'
  | 'coffee_shop'
  | 'moonlight_beach'
  | 'love_garden'
  | 'fun_fair';

export interface PlayerProfile {
  profileId: string;
  name: string;
  characterType: CharacterType;
  appearance: CharacterAppearance;
  updatedAt: number;
}

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type MusicTrackSlot = MusicTrackSlotDef;

export interface MusicPlayerState {
  currentTrackIndex: number;
  isPlaying: boolean;
  tracks: ReadonlyArray<MusicTrackSlot>;
  statusMessage: string | null;
  autoplayBlocked: boolean;
  updatedByName: string | null;
}

export const MUSIC_TRACK_SLOTS: ReadonlyArray<MusicTrackSlot> = SHARED_MUSIC_TRACK_SLOTS;

export interface GameSettings {
  masterVolume: number; // 0 - 1
  musicVolume: number; // 0 - 1
  sfxVolume: number; // 0 - 1
  muted: boolean;
  selectedTrackIndex: number; // 0 - 3
  cameraSensitivity: number; // 0.4 - 2.0
  graphicsQuality: GraphicsQuality;
  showDesktopJoystick: boolean;
  interactionRadius: number; // 2.5 - 7.0 world units
  showInteractionRing: boolean;
}

export interface NearbyInteraction {
  id: string;
  label: string;
  sublabel?: string;
  action:
    | 'sit'
    | 'stand'
    | 'sleep'
    | 'wake'
    | 'ride'
    | 'leave_ride'
    | 'order_coffee'
    | 'fireworks'
    | 'toggle_lights'
    | 'photo_pose';
  location: LocationId;
  occupiedByOther: boolean;
}

export interface NearbyPlayerInfo {
  id: string;
  publicId: string;
  name: string;
  characterType: CharacterType;
  distance: number;
  primaryColor: string;
  interactingWith: string | null;
}

export interface HudSnapshot {
  locationId: LocationId;
  locationName: string;
  nearbyInteraction: NearbyInteraction | null;
  nearbyPlayers: NearbyPlayerInfo[];
  isSitting: boolean;
  isSleeping: boolean;
  activeSeatId: string | null;
  isRiding: boolean;
  isPhotoMode: boolean;
  isWaving: boolean;
  holdingItem: string | null;
  localPos: { x: number; y: number; z: number };
}

export interface WorldNotice {
  id: string;
  text: string;
  tone: 'info' | 'warm' | 'error';
}

export interface RoomSessionInfo {
  roomCode: string;
  playerId: string;
  localPublicId: string;
  hostId: string;
  maxPlayers: number;
  players: PlayerNetworkState[];
  chatMessages: ChatMessage[];
  connectionState: 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
  latencyMs: number | null;
}

export const LOCATION_LABELS: Record<LocationId, string> = {
  courtyard: 'Starlight Courtyard',
  romantic_house: 'Romantic House',
  coffee_shop: 'Twilight Coffee Shop',
  moonlight_beach: 'Moonlight Beach',
  love_garden: 'Love Garden',
  fun_fair: 'Starlight Fun Fair',
};

export const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.85,
  musicVolume: 0.35,
  sfxVolume: 0.55,
  muted: false,
  selectedTrackIndex: 0,
  cameraSensitivity: 1.0,
  graphicsQuality: 'high',
  showDesktopJoystick: false,
  interactionRadius: DEFAULT_INTERACT_RADIUS,
  showInteractionRing: true,
};
