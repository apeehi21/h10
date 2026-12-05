import {
  getCanonicalAppearance,
  type AnimationState,
  type CharacterType,
  type ChatMessage,
  type ClientMessage,
  type FacialExpression,
  type PlayerNetworkState,
  type RoomMusicState,
  type RoomSnapshot,
  type SeatTransform,
  type ServerMessage,
  type SharedWorldEvent,
  type UpperEmoteState,
} from '../../shared/protocol.ts';

export interface CreateRoomResponse {
  roomCode: string;
  maxPlayers: number;
}

export interface ValidateRoomResponse {
  valid: boolean;
  code?: 'INVALID_CODE' | 'ROOM_NOT_FOUND' | 'ROOM_FULL';
  message?: string;
  playerCount?: number;
  maxPlayers?: number;
}

export interface NetworkCallbacks {
  onJoined: (payload: {
    playerId: string;
    snapshot: RoomSnapshot;
    chatHistory: ChatMessage[];
  }) => void;
  onState: (snapshot: RoomSnapshot) => void;
  onPlayerJoined: (player: PlayerNetworkState) => void;
  onPlayerLeft: (payload: {
    playerId: string;
    playerName: string;
    permanent: boolean;
    newHostId?: string;
  }) => void;
  onWorldEvent: (event: SharedWorldEvent) => void;
  onChatMessage: (payload: { message: ChatMessage; chatHistory: ChatMessage[] }) => void;
  onMusicState: (music: RoomMusicState, serverTime: number) => void;
  onRoomClosed: (reason: string) => void;
  onError: (code: string, message: string) => void;
  onConnectionChange: (state: 'connecting' | 'connected' | 'reconnecting' | 'disconnected') => void;
  onLatency: (ms: number) => void;
}

function isLocalhostHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

function getApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_MULTIPLAYER_URL as string | undefined)?.trim();
  if (!configured || configured === '/') {
    return '';
  }
  try {
    const parsed = new URL(configured);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    // Enforce HTTPS for non-localhost endpoints when served over HTTPS (e.g., Vercel production)
    const isSecurePage = typeof window !== 'undefined' && window.location.protocol === 'https:';
    if (isSecurePage && parsed.protocol === 'http:' && !isLocalhostHost(parsed.hostname)) {
      parsed.protocol = 'https:';
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (
      typeof window !== 'undefined' &&
      parsed.origin === window.location.origin &&
      cleanPath === ''
    ) {
      return '';
    }
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

export function getWebSocketUrl(): string {
  const isSecurePage = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const configuredWs = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  if (configuredWs) {
    try {
      const parsedWs = new URL(configuredWs);
      if (parsedWs.protocol === 'ws:' || parsedWs.protocol === 'wss:') {
        if (isSecurePage && parsedWs.protocol === 'ws:' && !isLocalhostHost(parsedWs.hostname)) {
          parsedWs.protocol = 'wss:';
        }
        return parsedWs.toString();
      }
    } catch {
      // Ignore invalid/placeholder WS URL and fall back cleanly
    }
  }

  const configuredHttp = getApiBaseUrl();
  if (configuredHttp) {
    try {
      const parsed = new URL(configuredHttp);
      const wsProtocol = parsed.protocol === 'https:' || isSecurePage ? 'wss:' : 'ws:';
      const basePath = parsed.pathname.replace(/\/+$/, '');
      return `${wsProtocol}//${parsed.host}${basePath}/ws`;
    } catch {
      // fall through to same-origin
    }
  }

  const protocol = isSecurePage ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

async function parseJsonApiResponse<T>(res: Response, endpoint: string): Promise<T> {
  const contentType = res.headers.get('content-type') ?? '';
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (trimmed.length === 0) {
    if (res.status === 405 || (res.status === 404 && endpoint.startsWith('/api/'))) {
      throw new Error(
        `Multiplayer backend is not configured for ${endpoint} (HTTP ${res.status}). Deploy server.ts on a persistent Node.js host (Render/Railway/Fly.io) and set VITE_MULTIPLAYER_URL & VITE_WS_URL in Vercel, then redeploy.`,
      );
    }
    throw new Error(`Multiplayer server returned an empty response (${res.status}) for ${endpoint}.`);
  }

  if (contentType.includes('application/json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed) as T;
    } catch {
      throw new Error(`Multiplayer server returned malformed JSON (${res.status}) for ${endpoint}.`);
    }
  }

  throw new Error(
    `Multiplayer backend is unreachable at ${endpoint} (received HTML, HTTP ${res.status}). On Vercel, configure VITE_MULTIPLAYER_URL and VITE_WS_URL to point to your live persistent Node.js WebSocket server.`,
  );
}

function extractApiErrorMessage(
  data: unknown,
  status: number,
  endpoint: string,
  fallback: string,
): string {
  // Detect Vercel / static-host 404 or 405 when VITE_MULTIPLAYER_URL is not configured
  if ((status === 404 || status === 405) && endpoint.startsWith('/api/')) {
    const isOurServerJson =
      data &&
      typeof data === 'object' &&
      ('valid' in data || typeof (data as Record<string, unknown>).error === 'string');
    if (!isOurServerJson) {
      return `Multiplayer backend is not connected yet (HTTP ${status} at ${endpoint}). Deploy server.ts on Render/Railway/Fly.io, add VITE_MULTIPLAYER_URL & VITE_WS_URL in Vercel Environment Variables, and redeploy.`;
    }
  }

  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (typeof obj.error === 'string' && obj.error.trim()) {
      return obj.error.trim();
    }
    if (
      obj.error &&
      typeof obj.error === 'object' &&
      typeof (obj.error as Record<string, unknown>).message === 'string'
    ) {
      const nested = String((obj.error as Record<string, unknown>).message).trim();
      if (nested) return nested;
    }
    if (typeof obj.message === 'string' && obj.message.trim()) {
      return obj.message.trim();
    }
  }

  return fallback;
}

export async function createPrivateRoom(signal?: AbortSignal): Promise<CreateRoomResponse> {
  const apiBase = getApiBaseUrl();
  const endpoint = `${apiBase}/api/rooms`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    credentials: apiBase ? 'omit' : 'same-origin',
    body: JSON.stringify({}),
    signal,
  });
  const data = await parseJsonApiResponse<Partial<CreateRoomResponse> & Record<string, unknown>>(
    res,
    endpoint,
  );
  if (!res.ok || !data.roomCode) {
    throw new Error(extractApiErrorMessage(data, res.status, endpoint, 'Could not create private room.'));
  }
  return {
    roomCode: data.roomCode,
    maxPlayers: data.maxPlayers ?? 4,
  };
}

export async function validateRoomCode(
  code: string,
  signal?: AbortSignal,
): Promise<ValidateRoomResponse> {
  const apiBase = getApiBaseUrl();
  const cleanedCode = code.replace(/\D/g, '').slice(0, 6);
  const endpoint = `${apiBase}/api/rooms/${encodeURIComponent(cleanedCode)}/validate`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    credentials: apiBase ? 'omit' : 'same-origin',
    body: JSON.stringify({}),
    signal,
  });
  const data = await parseJsonApiResponse<ValidateRoomResponse & Record<string, unknown>>(
    res,
    endpoint,
  );
  if (typeof data.valid !== 'boolean') {
    throw new Error(
      extractApiErrorMessage(data, res.status, endpoint, 'Could not validate room code.'),
    );
  }
  return data;
}

function getOrCreateTabClientId(): string {
  const key = 'olw_tab_client_id_v1';
  try {
    const existing = window.sessionStorage.getItem(key);
    if (existing && existing.length >= 8) return existing;
    const bytes = new Uint8Array(12);
    window.crypto.getRandomValues(bytes);
    const created =
      'c_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    window.sessionStorage.setItem(key, created);
    return created;
  } catch {
    return `c_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
  }
}

export class NetworkClient {
  private ws: WebSocket | null = null;
  private callbacks: NetworkCallbacks;
  private roomCode: string | null = null;
  private playerName = '';
  private characterType: CharacterType = 'male';
  private clientId = getOrCreateTabClientId();
  private reconnectToken: string | undefined; // Held strictly in memory
  private intentionalDisconnect = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private attemptSeq = 0;

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
  }

  connect(roomCode: string, name: string, characterType: CharacterType): void {
    // Advance attempt sequence before tearing down prior socket so stale events are ignored
    this.attemptSeq += 1;
    const currentAttempt = this.attemptSeq;

    this.teardownSocket(false);

    this.intentionalDisconnect = false;
    this.roomCode = roomCode;
    this.playerName = name;
    this.characterType = characterType;
    this.reconnectToken = undefined;
    this.reconnectAttempts = 0;

    this.openSocket(false, currentAttempt);
  }

  leaveRoom(): void {
    this.attemptSeq += 1;
    this.intentionalDisconnect = true;
    this.clearTimers();

    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      try {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'leave_room' } satisfies ClientMessage));
        }
        socket.close(1000, 'Player left room');
      } catch {
        // ignore
      }
    }

    this.roomCode = null;
    this.reconnectToken = undefined;
    this.callbacks.onConnectionChange('disconnected');
  }

  disconnect(): void {
    this.attemptSeq += 1;
    this.teardownSocket(true);
  }

  sendMove(
    x: number,
    y: number,
    z: number,
    rotY: number,
    anim: AnimationState,
    upperEmote: UpperEmoteState = 'none',
  ): void {
    this.send({ type: 'move', x, y, z, rotY, anim, upperEmote });
  }

  sendProfileUpdate(name: string, characterType: CharacterType): void {
    this.playerName = name;
    this.characterType = characterType;
    this.send({
      type: 'update_profile',
      name,
      characterType,
      appearance: getCanonicalAppearance(characterType),
    });
  }

  sendEmote(emote: 'wave' | 'highfive' | 'dance', expression?: FacialExpression): void {
    this.send({ type: 'emote', emote, expression });
  }

  sendInteract(
    objectId: string,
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
      | 'photo_pose',
    seatPos?: SeatTransform,
    standPos?: SeatTransform,
  ): void {
    this.send({ type: 'interact', objectId, action, seatPos, standPos });
  }

  sendPlayerInteractState(
    targetPlayerId: string | null,
    mode: 'none' | 'targeted' | 'chatting',
  ): void {
    this.send({ type: 'player_interact_state', targetPlayerId, mode });
  }

  sendChat(text: string): void {
    this.send({ type: 'chat', text });
  }

  sendMusicControl(
    action: 'select' | 'play' | 'pause' | 'next' | 'prev',
    trackIndex?: number,
  ): void {
    this.send({ type: 'music_control', action, trackIndex });
  }

  sendCloseRoom(): void {
    this.send({ type: 'close_room' });
  }

  private teardownSocket(notifyDisconnected: boolean): void {
    this.intentionalDisconnect = true;
    this.clearTimers();
    if (this.ws) {
      const socket = this.ws;
      this.ws = null;
      try {
        socket.close(1000, 'Connection reset');
      } catch {
        // ignore
      }
    }
    this.roomCode = null;
    this.reconnectToken = undefined;
    if (notifyDisconnected) {
      this.callbacks.onConnectionChange('disconnected');
    }
  }

  private openSocket(isReconnect: boolean, attemptId: number): void {
    if (!this.roomCode || attemptId !== this.attemptSeq) return;
    this.callbacks.onConnectionChange(isReconnect ? 'reconnecting' : 'connecting');

    if (this.connectTimeoutTimer) {
      clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }

    const wsUrl = getWebSocketUrl();
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    // Prevent stuck Create/Join screens if initial handshake hangs
    if (!isReconnect) {
      this.connectTimeoutTimer = setTimeout(() => {
        if (this.ws === ws && attemptId === this.attemptSeq && !this.reconnectToken) {
          this.teardownSocket(true);
          this.callbacks.onError(
            'DISCONNECTED',
            'Connection timed out while joining the room. Please try again.',
          );
        }
      }, 10_000);
    }

    ws.addEventListener('open', () => {
      if (this.ws !== ws || attemptId !== this.attemptSeq || !this.roomCode) return;
      this.reconnectAttempts = 0;
      this.send({
        type: 'join_room',
        roomCode: this.roomCode,
        name: this.playerName,
        characterType: this.characterType,
        appearance: getCanonicalAppearance(this.characterType),
        reconnectToken: this.reconnectToken,
        clientId: this.clientId,
      });

      this.startPingLoop();
    });

    ws.addEventListener('message', (event) => {
      if (this.ws !== ws || attemptId !== this.attemptSeq) return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'joined':
          if (this.connectTimeoutTimer) {
            clearTimeout(this.connectTimeoutTimer);
            this.connectTimeoutTimer = null;
          }
          this.reconnectToken = msg.reconnectToken;
          this.callbacks.onConnectionChange('connected');
          this.callbacks.onJoined({
            playerId: msg.playerId,
            snapshot: msg.snapshot,
            chatHistory: msg.chatHistory,
          });
          break;
        case 'state':
          this.callbacks.onState(msg.snapshot);
          break;
        case 'player_joined':
          this.callbacks.onPlayerJoined(msg.player);
          break;
        case 'player_left':
          this.callbacks.onPlayerLeft(msg);
          break;
        case 'world_event':
          this.callbacks.onWorldEvent(msg.event);
          break;
        case 'chat_message':
          this.callbacks.onChatMessage({
            message: msg.message,
            chatHistory: msg.chatHistory,
          });
          break;
        case 'music_state':
          this.callbacks.onMusicState(msg.music, msg.serverTime);
          break;
        case 'room_closed':
          this.intentionalDisconnect = true;
          this.clearTimers();
          this.callbacks.onConnectionChange('disconnected');
          this.callbacks.onRoomClosed(msg.reason);
          break;
        case 'error':
          if (
            msg.code === 'ROOM_FULL' ||
            msg.code === 'ROOM_NOT_FOUND' ||
            msg.code === 'INVALID_CODE' ||
            msg.code === 'INVALID_NICKNAME'
          ) {
            this.intentionalDisconnect = true;
            this.clearTimers();
            this.callbacks.onConnectionChange('disconnected');
          }
          this.callbacks.onError(msg.code, msg.message);
          break;
        case 'pong':
          this.callbacks.onLatency(Math.max(1, Math.round((Date.now() - msg.t) / 2)));
          break;
        default:
          break;
      }
    });

    ws.addEventListener('close', () => {
      if (this.ws !== ws || attemptId !== this.attemptSeq) return;
      this.ws = null;
      this.clearTimers();

      if (this.intentionalDisconnect || !this.roomCode) {
        this.callbacks.onConnectionChange('disconnected');
        return;
      }

      if (this.reconnectAttempts < 6) {
        this.reconnectAttempts++;
        const delayMs = Math.min(4000, 600 * this.reconnectAttempts);
        this.callbacks.onConnectionChange('reconnecting');
        this.reconnectTimer = setTimeout(() => {
          if (!this.intentionalDisconnect && this.roomCode && attemptId === this.attemptSeq) {
            this.openSocket(true, attemptId);
          }
        }, delayMs);
      } else {
        this.callbacks.onConnectionChange('disconnected');
        this.callbacks.onError('DISCONNECTED', 'Connection lost. Please rejoin the room.');
      }
    });

    ws.addEventListener('error', () => {
      // Close event handles reconnect cleanly
    });
  }

  private startPingLoop(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      this.send({ type: 'ping', t: Date.now() });
    }, 5000);
  }

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.connectTimeoutTimer) {
      clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private send(payload: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }
}
