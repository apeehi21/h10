export type CharacterType = 'male' | 'female';

export type AnimationState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'sit'
  | 'wave'
  | 'highfive'
  | 'dance';

export type UpperEmoteState = 'none' | 'wave';

export type FacialExpression = 'happy' | 'smile' | 'wink' | 'surprised' | 'blush';

export type HairStyle = 'parted' | 'braid' | 'bob' | 'buns';

export type OutfitStyle = 'festive_tunic' | 'polka_dress' | 'cozy_sweater' | 'coastal_shirt';

export interface CharacterAppearance {
  skinTone: string;
  hairStyle: HairStyle;
  hairColor: string;
  outfitStyle: OutfitStyle;
  primaryColor: string;
  accentColor: string;
  expression: FacialExpression;
}

/**
 * Two canonical, deterministic character models inspired by the reference chibi style.
 * Identical across every player's device — never randomized between clients.
 */
export const CHARACTER_MODELS: Record<CharacterType, CharacterAppearance> = {
  male: {
    skinTone: '#ebba92',
    hairStyle: 'parted',
    hairColor: '#1a1822',
    outfitStyle: 'festive_tunic',
    primaryColor: '#f2be35',
    accentColor: '#fbf7ef',
    expression: 'smile',
  },
  female: {
    skinTone: '#f0c39f',
    hairStyle: 'braid',
    hairColor: '#1b1723',
    outfitStyle: 'polka_dress',
    primaryColor: '#e46ba4',
    accentColor: '#fce7f3',
    expression: 'smile',
  },
};

export interface PlayerNetworkState {
  id: string;
  name: string;
  characterType: CharacterType;
  isHost: boolean;
  x: number;
  y: number;
  z: number;
  rotY: number;
  anim: AnimationState;
  upperEmote: UpperEmoteState;
  expression: FacialExpression;
  appearance: CharacterAppearance;
  sittingAt: string | null;
  activeRide: string | null;
  holdingItem: string | null;
  connected: boolean;
  lastEmoteAt: number;
}

export interface SharedWorldEvent {
  id: string;
  kind: 'fireworks' | 'coffee_served' | 'gazebo_lights' | 'highfive_spark' | 'photo_flash';
  x: number;
  y: number;
  z: number;
  triggeredBy: string;
  triggeredByName: string;
  timestamp: number;
  payload?: Record<string, string | number | boolean>;
}

export interface SharedObjectState {
  id: string;
  occupiedBy: string | null;
  active: boolean;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  text: string;
  timestamp: number;
}

export interface RoomSnapshot {
  roomCode: string;
  hostId: string;
  maxPlayers: number;
  players: PlayerNetworkState[];
  objects: Record<string, SharedObjectState>;
  gazeboLightsOn: boolean;
  serverTime: number;
}

export const MAX_PLAYERS_PER_ROOM = 4;
export const SERVER_TICK_MS = 50; // 20 Hz authoritative broadcast
export const WORLD_BOUND_LIMIT = 58;
export const MAX_CHAT_LENGTH = 200;
export const MIN_NICKNAME_LENGTH = 2;
export const MAX_NICKNAME_LENGTH = 16;

export const SPAWN_POINTS: ReadonlyArray<{ x: number; y: number; z: number; rotY: number }> = [
  { x: -1.8, y: 0, z: 3.5, rotY: Math.PI },
  { x: 1.8, y: 0, z: 3.5, rotY: Math.PI },
  { x: -3.2, y: 0, z: 6.2, rotY: Math.PI },
  { x: 3.2, y: 0, z: 6.2, rotY: Math.PI },
];

export const DEFAULT_APPEARANCE: CharacterAppearance = { ...CHARACTER_MODELS.male };

export const PRESET_APPEARANCES: Record<string, CharacterAppearance> = {
  male: { ...CHARACTER_MODELS.male },
  female: { ...CHARACTER_MODELS.female },
};

export const VALID_CHARACTER_TYPES: ReadonlySet<string> = new Set(['male', 'female']);
export const VALID_HAIR_STYLES: ReadonlySet<string> = new Set(['parted', 'braid', 'bob', 'buns']);
export const VALID_OUTFIT_STYLES: ReadonlySet<string> = new Set([
  'festive_tunic',
  'polka_dress',
  'cozy_sweater',
  'coastal_shirt',
]);
export const VALID_EXPRESSIONS: ReadonlySet<string> = new Set([
  'happy',
  'smile',
  'wink',
  'surprised',
  'blush',
]);
export const VALID_ANIMS: ReadonlySet<string> = new Set([
  'idle',
  'walk',
  'run',
  'jump',
  'sit',
  'wave',
  'highfive',
  'dance',
]);
export const VALID_UPPER_EMOTES: ReadonlySet<string> = new Set(['none', 'wave']);

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeCharacterType(input: unknown): CharacterType {
  return input === 'female' ? 'female' : 'male';
}

export function getCanonicalAppearance(characterType: CharacterType): CharacterAppearance {
  return { ...CHARACTER_MODELS[characterType] };
}

export function sanitizeHexColor(input: unknown, fallback: string): string {
  if (typeof input === 'string' && HEX_COLOR_RE.test(input)) {
    return input;
  }
  return fallback;
}

export function sanitizeAppearance(
  input: unknown,
  characterType?: CharacterType,
): CharacterAppearance {
  if (characterType) {
    return getCanonicalAppearance(characterType);
  }
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  return {
    skinTone: sanitizeHexColor(raw.skinTone, DEFAULT_APPEARANCE.skinTone),
    hairStyle:
      typeof raw.hairStyle === 'string' && VALID_HAIR_STYLES.has(raw.hairStyle)
        ? (raw.hairStyle as HairStyle)
        : DEFAULT_APPEARANCE.hairStyle,
    hairColor: sanitizeHexColor(raw.hairColor, DEFAULT_APPEARANCE.hairColor),
    outfitStyle:
      typeof raw.outfitStyle === 'string' && VALID_OUTFIT_STYLES.has(raw.outfitStyle)
        ? (raw.outfitStyle as OutfitStyle)
        : DEFAULT_APPEARANCE.outfitStyle,
    primaryColor: sanitizeHexColor(raw.primaryColor, DEFAULT_APPEARANCE.primaryColor),
    accentColor: sanitizeHexColor(raw.accentColor, DEFAULT_APPEARANCE.accentColor),
    expression:
      typeof raw.expression === 'string' && VALID_EXPRESSIONS.has(raw.expression)
        ? (raw.expression as FacialExpression)
        : DEFAULT_APPEARANCE.expression,
  };
}

export function sanitizePlayerName(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, MAX_NICKNAME_LENGTH);
}

export function validateNickname(input: unknown): {
  valid: boolean;
  cleaned: string;
  error?: string;
} {
  const cleaned = sanitizePlayerName(input);
  if (cleaned.length < MIN_NICKNAME_LENGTH) {
    return {
      valid: false,
      cleaned,
      error: `Enter a nickname (${MIN_NICKNAME_LENGTH}–${MAX_NICKNAME_LENGTH} characters).`,
    };
  }
  if (cleaned.length > MAX_NICKNAME_LENGTH) {
    return {
      valid: false,
      cleaned: cleaned.slice(0, MAX_NICKNAME_LENGTH),
      error: `Nickname must be at most ${MAX_NICKNAME_LENGTH} characters.`,
    };
  }
  return { valid: true, cleaned };
}

export function isValidRoomCode(code: unknown): code is string {
  return typeof code === 'string' && /^\d{6}$/.test(code);
}

export interface SeatTransform {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

// --- Client -> Server Messages ---
export type ClientMessage =
  | {
      type: 'join_room';
      roomCode: string;
      name: string;
      characterType: CharacterType;
      appearance?: CharacterAppearance;
      reconnectToken?: string;
    }
  | {
      type: 'move';
      x: number;
      y: number;
      z: number;
      rotY: number;
      anim: AnimationState;
      upperEmote?: UpperEmoteState;
    }
  | {
      type: 'update_profile';
      name: string;
      characterType: CharacterType;
      appearance?: CharacterAppearance;
    }
  | {
      type: 'emote';
      emote: 'wave' | 'highfive' | 'dance';
      expression?: FacialExpression;
    }
  | {
      type: 'interact';
      objectId: string;
      action:
        | 'sit'
        | 'stand'
        | 'ride'
        | 'leave_ride'
        | 'order_coffee'
        | 'fireworks'
        | 'toggle_lights'
        | 'photo_pose';
      seatPos?: SeatTransform;
      standPos?: SeatTransform;
    }
  | {
      type: 'chat';
      text: string;
    }
  | {
      type: 'close_room';
    }
  | {
      type: 'ping';
      t: number;
    };

// --- Server -> Client Messages ---
export type ServerMessage =
  | {
      type: 'joined';
      playerId: string;
      reconnectToken: string;
      snapshot: RoomSnapshot;
      chatHistory: ChatMessage[];
    }
  | {
      type: 'state';
      snapshot: RoomSnapshot;
    }
  | {
      type: 'player_joined';
      player: PlayerNetworkState;
    }
  | {
      type: 'player_left';
      playerId: string;
      playerName: string;
      permanent: boolean;
      newHostId?: string;
    }
  | {
      type: 'world_event';
      event: SharedWorldEvent;
    }
  | {
      type: 'chat_message';
      message: ChatMessage;
    }
  | {
      type: 'room_closed';
      reason: string;
    }
  | {
      type: 'error';
      code:
        | 'ROOM_NOT_FOUND'
        | 'ROOM_FULL'
        | 'INVALID_CODE'
        | 'INVALID_NICKNAME'
        | 'RATE_LIMITED'
        | 'OBJECT_OCCUPIED'
        | 'UNAUTHORIZED'
        | 'BAD_REQUEST';
      message: string;
    }
  | {
      type: 'pong';
      t: number;
      serverTime: number;
    };
