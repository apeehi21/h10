import {
  getCanonicalAppearance,
  type AnimationState,
  type CharacterType,
  type ChatMessage,
  type ClientMessage,
  type FacialExpression,
  type PlayerNetworkState,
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
  onChatMessage: (message: ChatMessage) => void;
  onRoomClosed: (reason: string) => void;
  onError: (code: string, message: string) => void;
  onConnectionChange: (state: 'connecting' | 'connected' | 'reconnecting' | 'disconnected') => void;
  onLatency: (ms: number) => void;
}

export async function createPrivateRoom(): Promise<CreateRoomResponse> {
  const res = await fetch('/api/rooms', { method: 'POST' });
  const data = (await res.json()) as Partial<CreateRoomResponse> & { error?: string };
  if (!res.ok || !data.roomCode) {
    throw new Error(data.error ?? 'Could not create private room.');
  }
  return {
    roomCode: data.roomCode,
    maxPlayers: data.maxPlayers ?? 4,
  };
}

export async function validateRoomCode(code: string): Promise<ValidateRoomResponse> {
  const cleaned = code.replace(/\D/g, '').slice(0, 6);
  const res = await fetch(`/api/rooms/${encodeURIComponent(cleaned)}/validate`);
  return (await res.json()) as ValidateRoomResponse;
}

export class NetworkClient {
  private ws: WebSocket | null = null;
  private callbacks: NetworkCallbacks;
  private roomCode: string | null = null;
  private playerName = '';
  private characterType: CharacterType = 'male';
  private reconnectToken: string | undefined; // Held strictly in memory
  private intentionalDisconnect = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  constructor(callbacks: NetworkCallbacks) {
    this.callbacks = callbacks;
  }

  connect(roomCode: string, name: string, characterType: CharacterType): void {
    this.disconnect();
    this.intentionalDisconnect = false;
    this.roomCode = roomCode;
    this.playerName = name;
    this.characterType = characterType;
    this.reconnectToken = undefined;
    this.reconnectAttempts = 0;
    this.openSocket(false);
  }

  disconnect(): void {
    this.intentionalDisconnect = true;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.close(1000, 'Player left room');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.roomCode = null;
    this.reconnectToken = undefined;
    this.callbacks.onConnectionChange('disconnected');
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

  sendChat(text: string): void {
    this.send({ type: 'chat', text });
  }

  sendCloseRoom(): void {
    this.send({ type: 'close_room' });
  }

  private openSocket(isReconnect: boolean): void {
    if (!this.roomCode) return;
    this.callbacks.onConnectionChange(isReconnect ? 'reconnecting' : 'connecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (this.ws !== ws || !this.roomCode) return;
      this.reconnectAttempts = 0;
      this.send({
        type: 'join_room',
        roomCode: this.roomCode,
        name: this.playerName,
        characterType: this.characterType,
        appearance: getCanonicalAppearance(this.characterType),
        reconnectToken: this.reconnectToken,
      });

      this.startPingLoop();
    });

    ws.addEventListener('message', (event) => {
      if (this.ws !== ws) return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }

      switch (msg.type) {
        case 'joined':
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
          this.callbacks.onChatMessage(msg.message);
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
      if (this.ws !== ws) return;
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
          if (!this.intentionalDisconnect && this.roomCode) {
            this.openSocket(true);
          }
        }, delayMs);
      } else {
        this.callbacks.onConnectionChange('disconnected');
        this.callbacks.onError('DISCONNECTED', 'Connection lost. Please rejoin the room.');
      }
    });

    ws.addEventListener('error', () => {
      // Close event handles reconnect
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
