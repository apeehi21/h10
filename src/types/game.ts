import type {
  CharacterAppearance,
  CharacterType,
  ChatMessage,
  PlayerNetworkState,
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

export interface GameSettings {
  musicVolume: number; // 0 - 1
  sfxVolume: number; // 0 - 1
  muted: boolean;
  cameraSensitivity: number; // 0.4 - 2.0
  graphicsQuality: 'high' | 'balanced';
  showDesktopJoystick: boolean;
}

export interface NearbyInteraction {
  id: string;
  label: string;
  sublabel?: string;
  action:
    | 'sit'
    | 'stand'
    | 'ride'
    | 'leave_ride'
    | 'order_coffee'
    | 'fireworks'
    | 'toggle_lights'
    | 'photo_pose';
  location: LocationId;
  occupiedByOther: boolean;
}

export interface HudSnapshot {
  locationId: LocationId;
  locationName: string;
  nearbyInteraction: NearbyInteraction | null;
  isSitting: boolean;
  activeSeatId: string | null;
  isRiding: boolean;
  isPhotoMode: boolean;
  isWaving: boolean;
  holdingItem: string | null;
}

export interface WorldNotice {
  id: string;
  text: string;
  tone: 'info' | 'warm' | 'error';
}

export interface RoomSessionInfo {
  roomCode: string;
  playerId: string;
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
  musicVolume: 0.35,
  sfxVolume: 0.55,
  muted: false,
  cameraSensitivity: 1.0,
  graphicsQuality: 'high',
  showDesktopJoystick: false,
};
