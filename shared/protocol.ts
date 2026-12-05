export type CharacterType = 'male' | 'female';

export type AnimationState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'sit'
  | 'sleep'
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
  publicId: string;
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
  interactingWith: string | null;
  interactionMode: 'none' | 'targeted' | 'chatting';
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

export interface MusicTrackSlotDef {
  index: number;
  label: string;
  filePath: string | null;
}

/**
 * Shared 4-track music slot manifest.
 * Slot 0 uses the user-provided MP3 static asset; Slots 1–3 remain cleanly reserved
 * until the remaining tracks are uploaded. Audio bytes are never sent over WebSocket.
 */
export const SHARED_MUSIC_TRACK_SLOTS: ReadonlyArray<MusicTrackSlotDef> = [
  {
    index: 0,
    label: 'Track 1 — ReelAudio-81828',
    filePath: 'assets/aistudio/ReelAudio-81828_291fa337.mp3',
  },
  { index: 1, label: 'Track 2', filePath: null },
  { index: 2, label: 'Track 3', filePath: null },
  { index: 3, label: 'Track 4', filePath: null },
];

export interface RoomMusicState {
  trackIndex: number;
  isPlaying: boolean;
  startedAtServerTime: number;
  offsetSeconds: number;
  updatedBy: string | null;
  updatedByName: string | null;
}

export interface RoomSnapshot {
  roomCode: string;
  hostId: string;
  maxPlayers: number;
  players: PlayerNetworkState[];
  objects: Record<string, SharedObjectState>;
  gazeboLightsOn: boolean;
  music: RoomMusicState;
  serverTime: number;
}

export const MAX_PLAYERS_PER_ROOM = 4;
export const SERVER_TICK_MS = 50; // 20 Hz authoritative broadcast
export const WORLD_BOUND_LIMIT = 58;
export const MAX_CHAT_LENGTH = 4000; // Server safety limit only; no word limit
export const MAX_ROOM_CHAT_MESSAGES = 6; // Shared room-wide FIFO message queue
export const MIN_NICKNAME_LENGTH = 2;
export const MAX_NICKNAME_LENGTH = 16;
export const DEFAULT_INTERACT_RADIUS = 4.2;
export const MIN_INTERACT_RADIUS = 2.5;
export const MAX_INTERACT_RADIUS = 7.0;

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
  'sleep',
  'wave',
  'highfive',
  'dance',
]);
export const VALID_UPPER_EMOTES: ReadonlySet<string> = new Set(['none', 'wave']);
export const VALID_INTERACTIVE_OBJECT_IDS: ReadonlySet<string> = new Set([
  'house_swing_left',
  'house_swing_right',
  'house_chair_1',
  'house_chair_2',
  'house_sofa',
  'house_bed',
  'cafe_counter',
  'cafe_chair_1',
  'cafe_chair_2',
  'cafe_chair_3',
  'beach_lounger_1',
  'beach_lounger_2',
  'beach_campfire_log',
  'garden_gazebo_lights',
  'garden_bench_1',
  'garden_photo_arch',
  'ferris_wheel_board',
  'fair_fireworks',
  'courtyard_fireworks',
]);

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
      clientId?: string;
    }
  | {
      type: 'leave_room';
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
        | 'sleep'
        | 'wake'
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
      type: 'player_interact_state';
      targetPlayerId: string | null;
      mode: 'none' | 'targeted' | 'chatting';
    }
  | {
      type: 'chat';
      text: string;
    }
  | {
      type: 'music_control';
      action: 'select' | 'play' | 'pause' | 'next' | 'prev';
      trackIndex?: number;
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
      chatHistory: ChatMessage[];
    }
  | {
      type: 'music_state';
      music: RoomMusicState;
      serverTime: number;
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
