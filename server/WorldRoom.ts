import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  getCanonicalAppearance,
  MAX_CHAT_LENGTH,
  MAX_PLAYERS_PER_ROOM,
  sanitizeCharacterType,
  SERVER_TICK_MS,
  SPAWN_POINTS,
  VALID_ANIMS,
  VALID_EXPRESSIONS,
  VALID_UPPER_EMOTES,
  validateNickname,
  WORLD_BOUND_LIMIT,
  type AnimationState,
  type ChatMessage,
  type ClientMessage,
  type FacialExpression,
  type PlayerNetworkState,
  type RoomSnapshot,
  type SeatTransform,
  type ServerMessage,
  type SharedObjectState,
  type SharedWorldEvent,
  type UpperEmoteState,
} from '../shared/protocol.ts';

interface PlayerSession {
  state: PlayerNetworkState;
  socket: WebSocket | null;
  reconnectToken: string;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
  waveClearTimer: ReturnType<typeof setTimeout> | null;
  chatTimestamps: number[];
  lastMoveAt: number;
}

const RECONNECT_GRACE_MS = 25_000;
const CHAT_WINDOW_MS = 5_000;
const CHAT_MAX_PER_WINDOW = 5;
const MAX_CHAT_HISTORY = 50;
const FIREWORKS_COOLDOWN_MS = 3_500;
const WAVE_DURATION_MS = 2_400;

function isValidTransform(t: unknown): t is SeatTransform {
  if (!t || typeof t !== 'object') return false;
  const o = t as Record<string, unknown>;
  return (
    typeof o.x === 'number' &&
    typeof o.y === 'number' &&
    typeof o.z === 'number' &&
    typeof o.rotY === 'number' &&
    Number.isFinite(o.x) &&
    Number.isFinite(o.y) &&
    Number.isFinite(o.z) &&
    Number.isFinite(o.rotY)
  );
}

export class WorldRoom {
  readonly roomCode: string;
  readonly createdAt: number;
  hostId: string | null = null;
  gazeboLightsOn = true;

  private players = new Map<string, PlayerSession>();
  private objects = new Map<string, SharedObjectState>();
  private chatHistory: ChatMessage[] = [];
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private emptyTimer: ReturnType<typeof setTimeout> | null = null;
  private lastFireworksAt = 0;
  private closed = false;
  private readonly emptyExpiryMs: number;
  private readonly onExpired: (roomCode: string) => void;

  constructor(
    roomCode: string,
    emptyExpiryMs: number,
    onExpired: (roomCode: string) => void,
  ) {
    this.roomCode = roomCode;
    this.createdAt = Date.now();
    this.emptyExpiryMs = emptyExpiryMs;
    this.onExpired = onExpired;

    this.scheduleEmptyCleanup(Math.min(emptyExpiryMs, 180_000));
    this.startTickLoop();
  }

  get playerCount(): number {
    return this.players.size;
  }

  get connectedCount(): number {
    let count = 0;
    for (const session of this.players.values()) {
      if (session.state.connected) count++;
    }
    return count;
  }

  get isClosed(): boolean {
    return this.closed;
  }

  canJoin(reconnectToken?: string): { ok: boolean; code?: 'ROOM_FULL' | 'ROOM_NOT_FOUND'; reason?: string } {
    if (this.closed) {
      return { ok: false, code: 'ROOM_NOT_FOUND', reason: 'This room has been closed.' };
    }
    if (reconnectToken) {
      for (const session of this.players.values()) {
        if (session.reconnectToken === reconnectToken) {
          return { ok: true };
        }
      }
    }
    if (this.players.size >= MAX_PLAYERS_PER_ROOM) {
      return {
        ok: false,
        code: 'ROOM_FULL',
        reason: `This room is full (maximum ${MAX_PLAYERS_PER_ROOM} players).`,
      };
    }
    return { ok: true };
  }

  addOrReconnectPlayer(
    socket: WebSocket,
    rawName: unknown,
    rawCharacterType: unknown,
    reconnectToken?: string,
  ): PlayerSession | null {
    if (this.closed) return null;

    const nickCheck = validateNickname(rawName);
    if (!nickCheck.valid) {
      this.sendToSocket(socket, {
        type: 'error',
        code: 'INVALID_NICKNAME',
        message: nickCheck.error ?? 'Please enter a valid nickname.',
      });
      return null;
    }

    const characterType = sanitizeCharacterType(rawCharacterType);
    const appearance = getCanonicalAppearance(characterType);

    this.cancelEmptyCleanup();

    // Attempt temporary reconnection if token matches
    if (reconnectToken) {
      for (const session of this.players.values()) {
        if (session.reconnectToken === reconnectToken) {
          if (session.disconnectTimer) {
            clearTimeout(session.disconnectTimer);
            session.disconnectTimer = null;
          }
          if (session.socket && session.socket !== socket && session.socket.readyState === 1) {
            try {
              session.socket.close(4001, 'Reconnected from another session');
            } catch {
              // ignore
            }
          }
          session.socket = socket;
          session.state.connected = true;
          session.state.name = nickCheck.cleaned;
          session.state.characterType = characterType;
          session.state.appearance = appearance;
          session.state.expression = appearance.expression;

          this.sendToSocket(socket, {
            type: 'joined',
            playerId: session.state.id,
            reconnectToken: session.reconnectToken,
            snapshot: this.buildSnapshot(),
            chatHistory: this.chatHistory,
          });
          this.broadcast({ type: 'player_joined', player: session.state }, session.state.id);
          return session;
        }
      }
    }

    if (this.players.size >= MAX_PLAYERS_PER_ROOM) {
      this.sendToSocket(socket, {
        type: 'error',
        code: 'ROOM_FULL',
        message: `Room ${this.roomCode} is full (maximum ${MAX_PLAYERS_PER_ROOM} players).`,
      });
      return null;
    }

    const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;
    const newToken = crypto.randomBytes(16).toString('hex');

    const isHost = this.hostId === null || this.players.size === 0;
    if (isHost) {
      this.hostId = playerId;
    }

    const spawnIdx = this.findAvailableSpawnIndex();
    const spawn = SPAWN_POINTS[spawnIdx % SPAWN_POINTS.length];

    const state: PlayerNetworkState = {
      id: playerId,
      name: nickCheck.cleaned,
      characterType,
      isHost,
      x: spawn.x,
      y: spawn.y,
      z: spawn.z,
      rotY: spawn.rotY,
      anim: 'idle',
      upperEmote: 'none',
      expression: appearance.expression,
      appearance,
      sittingAt: null,
      activeRide: null,
      holdingItem: null,
      connected: true,
      lastEmoteAt: 0,
    };

    const session: PlayerSession = {
      state,
      socket,
      reconnectToken: newToken,
      disconnectTimer: null,
      waveClearTimer: null,
      chatTimestamps: [],
      lastMoveAt: Date.now(),
    };

    this.players.set(playerId, session);

    this.sendToSocket(socket, {
      type: 'joined',
      playerId,
      reconnectToken: newToken,
      snapshot: this.buildSnapshot(),
      chatHistory: this.chatHistory,
    });

    this.broadcast({ type: 'player_joined', player: state }, playerId);
    return session;
  }

  handleMessage(playerId: string, msg: ClientMessage): void {
    if (this.closed) return;
    const session = this.players.get(playerId);
    if (!session) return;

    switch (msg.type) {
      case 'move':
        this.handleMove(session, msg);
        break;
      case 'update_profile':
        this.handleUpdateProfile(session, msg.name, msg.characterType);
        break;
      case 'emote':
        this.handleEmote(session, msg.emote, msg.expression);
        break;
      case 'interact':
        this.handleInteract(session, msg.objectId, msg.action, msg.seatPos, msg.standPos);
        break;
      case 'chat':
        this.handleChat(session, msg.text);
        break;
      case 'close_room':
        if (session.state.id === this.hostId) {
          this.closeRoom('The host closed this room.');
        } else {
          this.sendToSession(session, {
            type: 'error',
            code: 'UNAUTHORIZED',
            message: 'Only the room host can close this room.',
          });
        }
        break;
      case 'ping':
        if (typeof msg.t === 'number' && Number.isFinite(msg.t)) {
          this.sendToSession(session, { type: 'pong', t: msg.t, serverTime: Date.now() });
        }
        break;
      default:
        break;
    }
  }

  handleDisconnect(playerId: string, immediate = false): void {
    const session = this.players.get(playerId);
    if (!session) return;

    session.socket = null;
    session.state.connected = false;
    session.state.anim = 'idle';
    session.state.upperEmote = 'none';

    if (immediate) {
      this.finalizePlayerRemoval(playerId);
      return;
    }

    this.broadcast(
      {
        type: 'player_left',
        playerId,
        playerName: session.state.name,
        permanent: false,
      },
      playerId,
    );

    if (session.disconnectTimer) {
      clearTimeout(session.disconnectTimer);
    }
    session.disconnectTimer = setTimeout(() => {
      this.finalizePlayerRemoval(playerId);
    }, RECONNECT_GRACE_MS);

    if (this.connectedCount === 0) {
      this.scheduleEmptyCleanup(this.emptyExpiryMs);
    }
  }

  closeRoom(reason: string): void {
    if (this.closed) return;
    this.closed = true;

    this.broadcast({ type: 'room_closed', reason });

    for (const session of this.players.values()) {
      if (session.disconnectTimer) clearTimeout(session.disconnectTimer);
      if (session.waveClearTimer) clearTimeout(session.waveClearTimer);
      if (session.socket && session.socket.readyState === 1) {
        try {
          session.socket.close(4000, reason);
        } catch {
          // ignore
        }
      }
    }

    this.players.clear();
    this.objects.clear();
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.cancelEmptyCleanup();
    this.onExpired(this.roomCode);
  }

  private finalizePlayerRemoval(playerId: string): void {
    const session = this.players.get(playerId);
    if (!session) return;

    if (session.disconnectTimer) {
      clearTimeout(session.disconnectTimer);
      session.disconnectTimer = null;
    }
    if (session.waveClearTimer) {
      clearTimeout(session.waveClearTimer);
      session.waveClearTimer = null;
    }

    this.releasePlayerObjects(playerId);
    this.players.delete(playerId);

    let newHostId: string | undefined;
    if (this.hostId === playerId) {
      const next =
        Array.from(this.players.values()).find((p) => p.state.connected) ??
        Array.from(this.players.values())[0];
      if (next) {
        this.hostId = next.state.id;
        next.state.isHost = true;
        newHostId = next.state.id;
      } else {
        this.hostId = null;
      }
    }

    this.broadcast({
      type: 'player_left',
      playerId,
      playerName: session.state.name,
      permanent: true,
      newHostId,
    });

    if (this.players.size === 0) {
      this.scheduleEmptyCleanup(this.emptyExpiryMs);
    }
  }

  private handleMove(
    session: PlayerSession,
    msg: {
      x: number;
      y: number;
      z: number;
      rotY: number;
      anim: AnimationState;
      upperEmote?: UpperEmoteState;
    },
  ): void {
    if (
      typeof msg.x !== 'number' ||
      typeof msg.y !== 'number' ||
      typeof msg.z !== 'number' ||
      typeof msg.rotY !== 'number' ||
      !Number.isFinite(msg.x) ||
      !Number.isFinite(msg.y) ||
      !Number.isFinite(msg.z) ||
      !Number.isFinite(msg.rotY)
    ) {
      return;
    }

    // Upper-body wave emote can update even while seated or moving
    if (typeof msg.upperEmote === 'string' && VALID_UPPER_EMOTES.has(msg.upperEmote)) {
      session.state.upperEmote = msg.upperEmote;
    }

    // CRITICAL FIX: Never let a stale movement packet overwrite a seated/riding player's position or 'sit' animation!
    if (session.state.sittingAt !== null || session.state.activeRide !== null) {
      session.state.anim = 'sit';
      return;
    }

    const now = Date.now();
    const dt = Math.max(0.016, Math.min(1.5, (now - session.lastMoveAt) / 1000));
    session.lastMoveAt = now;

    const clampedX = Math.max(-WORLD_BOUND_LIMIT, Math.min(WORLD_BOUND_LIMIT, msg.x));
    const clampedY = Math.max(-0.5, Math.min(26, msg.y));
    const clampedZ = Math.max(-WORLD_BOUND_LIMIT, Math.min(WORLD_BOUND_LIMIT, msg.z));

    const dx = clampedX - session.state.x;
    const dz = clampedZ - session.state.z;
    const distSq = dx * dx + dz * dz;
    const maxStep = Math.max(12, dt * 22);
    if (distSq > maxStep * maxStep) {
      return;
    }

    session.state.x = clampedX;
    session.state.y = clampedY;
    session.state.z = clampedZ;
    session.state.rotY = msg.rotY;

    if (typeof msg.anim === 'string' && VALID_ANIMS.has(msg.anim)) {
      session.state.anim = msg.anim;
    }
  }

  private handleUpdateProfile(
    session: PlayerSession,
    rawName: unknown,
    rawCharacterType: unknown,
  ): void {
    const nickCheck = validateNickname(rawName);
    if (nickCheck.valid) {
      session.state.name = nickCheck.cleaned;
    }
    const characterType = sanitizeCharacterType(rawCharacterType);
    const appearance = getCanonicalAppearance(characterType);
    session.state.characterType = characterType;
    session.state.appearance = appearance;
    session.state.expression = appearance.expression;
    this.broadcastSnapshot();
  }

  private handleEmote(
    session: PlayerSession,
    emote: unknown,
    expression?: FacialExpression,
  ): void {
    if (emote !== 'wave' && emote !== 'highfive' && emote !== 'dance') return;

    session.state.lastEmoteAt = Date.now();

    if (emote === 'wave') {
      // Hand wave plays on upper-body layer so walking/running/sitting continue seamlessly
      session.state.upperEmote = 'wave';
      session.state.expression = expression && VALID_EXPRESSIONS.has(expression) ? expression : 'happy';
      if (session.waveClearTimer) clearTimeout(session.waveClearTimer);
      session.waveClearTimer = setTimeout(() => {
        session.state.upperEmote = 'none';
        session.state.expression = session.state.appearance.expression;
      }, WAVE_DURATION_MS);
      this.broadcastSnapshot();
      return;
    }

    // Full-body emotes (dance, highfive) only play when not seated/riding
    if (session.state.sittingAt || session.state.activeRide) return;

    session.state.anim = emote;
    if (expression && VALID_EXPRESSIONS.has(expression)) {
      session.state.expression = expression;
    } else if (emote === 'highfive') {
      session.state.expression = 'happy';
    } else if (emote === 'dance') {
      session.state.expression = 'wink';
    }

    if (emote === 'highfive') {
      for (const other of this.players.values()) {
        if (other.state.id === session.state.id || !other.state.connected) continue;
        const dx = other.state.x - session.state.x;
        const dz = other.state.z - session.state.z;
        if (dx * dx + dz * dz <= 9.0) {
          this.emitWorldEvent({
            id: `ev_${crypto.randomBytes(4).toString('hex')}`,
            kind: 'highfive_spark',
            x: (session.state.x + other.state.x) / 2,
            y: Math.max(session.state.y, other.state.y) + 1.35,
            z: (session.state.z + other.state.z) / 2,
            triggeredBy: session.state.id,
            triggeredByName: session.state.name,
            timestamp: Date.now(),
          });
          break;
        }
      }
    }
    this.broadcastSnapshot();
  }

  private handleInteract(
    session: PlayerSession,
    objectId: unknown,
    action: string,
    seatPos?: SeatTransform,
    standPos?: SeatTransform,
  ): void {
    if (typeof objectId !== 'string' || objectId.length === 0 || objectId.length > 64) {
      return;
    }

    const playerId = session.state.id;

    if (action === 'sit') {
      const existing = this.objects.get(objectId);
      if (existing && existing.occupiedBy && existing.occupiedBy !== playerId) {
        this.sendToSession(session, {
          type: 'error',
          code: 'OBJECT_OCCUPIED',
          message: 'Someone else is already sitting here.',
        });
        return;
      }
      this.releasePlayerObjects(playerId);
      this.objects.set(objectId, { id: objectId, occupiedBy: playerId, active: true });
      session.state.sittingAt = objectId;
      session.state.activeRide = null;
      session.state.anim = 'sit';
      if (isValidTransform(seatPos)) {
        session.state.x = Math.max(-WORLD_BOUND_LIMIT, Math.min(WORLD_BOUND_LIMIT, seatPos.x));
        session.state.y = Math.max(-0.5, Math.min(6, seatPos.y));
        session.state.z = Math.max(-WORLD_BOUND_LIMIT, Math.min(WORLD_BOUND_LIMIT, seatPos.z));
        session.state.rotY = seatPos.rotY;
      }
      this.broadcastSnapshot();
      return;
    }

    if (action === 'stand' || action === 'leave_ride') {
      this.releasePlayerObjects(playerId);
      session.state.sittingAt = null;
      session.state.activeRide = null;
      session.state.anim = 'idle';
      if (isValidTransform(standPos)) {
        session.state.x = Math.max(-WORLD_BOUND_LIMIT, Math.min(WORLD_BOUND_LIMIT, standPos.x));
        session.state.y = Math.max(-0.5, Math.min(6, standPos.y));
        session.state.z = Math.max(-WORLD_BOUND_LIMIT, Math.min(WORLD_BOUND_LIMIT, standPos.z));
        session.state.rotY = standPos.rotY;
      }
      this.broadcastSnapshot();
      return;
    }

    if (action === 'ride') {
      const existing = this.objects.get(objectId);
      if (existing && existing.occupiedBy && existing.occupiedBy !== playerId) {
        this.sendToSession(session, {
          type: 'error',
          code: 'OBJECT_OCCUPIED',
          message: 'This Ferris wheel cabin is currently occupied.',
        });
        return;
      }
      this.releasePlayerObjects(playerId);
      this.objects.set(objectId, { id: objectId, occupiedBy: playerId, active: true });
      session.state.activeRide = objectId;
      session.state.sittingAt = null;
      session.state.anim = 'sit';
      this.broadcastSnapshot();
      return;
    }

    if (action === 'order_coffee') {
      session.state.holdingItem = session.state.holdingItem === 'coffee' ? null : 'coffee';
      session.state.expression = 'happy';
      this.emitWorldEvent({
        id: `ev_${crypto.randomBytes(4).toString('hex')}`,
        kind: 'coffee_served',
        x: session.state.x,
        y: session.state.y + 1.4,
        z: session.state.z,
        triggeredBy: playerId,
        triggeredByName: session.state.name,
        timestamp: Date.now(),
        payload: { holding: session.state.holdingItem === 'coffee' },
      });
      this.broadcastSnapshot();
      return;
    }

    if (action === 'fireworks') {
      const now = Date.now();
      if (now - this.lastFireworksAt < FIREWORKS_COOLDOWN_MS) {
        this.sendToSession(session, {
          type: 'error',
          code: 'RATE_LIMITED',
          message: 'Fireworks are reloading — try again in a moment!',
        });
        return;
      }
      this.lastFireworksAt = now;
      this.emitWorldEvent({
        id: `ev_${crypto.randomBytes(4).toString('hex')}`,
        kind: 'fireworks',
        x: session.state.x,
        y: 16,
        z: session.state.z - 6,
        triggeredBy: playerId,
        triggeredByName: session.state.name,
        timestamp: now,
      });
      return;
    }

    if (action === 'toggle_lights') {
      this.gazeboLightsOn = !this.gazeboLightsOn;
      this.emitWorldEvent({
        id: `ev_${crypto.randomBytes(4).toString('hex')}`,
        kind: 'gazebo_lights',
        x: session.state.x,
        y: session.state.y + 2,
        z: session.state.z,
        triggeredBy: playerId,
        triggeredByName: session.state.name,
        timestamp: Date.now(),
        payload: { lightsOn: this.gazeboLightsOn },
      });
      this.broadcastSnapshot();
      return;
    }

    if (action === 'photo_pose') {
      session.state.upperEmote = 'wave';
      session.state.expression = 'happy';
      if (session.waveClearTimer) clearTimeout(session.waveClearTimer);
      session.waveClearTimer = setTimeout(() => {
        session.state.upperEmote = 'none';
      }, WAVE_DURATION_MS);
      this.emitWorldEvent({
        id: `ev_${crypto.randomBytes(4).toString('hex')}`,
        kind: 'photo_flash',
        x: session.state.x,
        y: session.state.y + 1.5,
        z: session.state.z,
        triggeredBy: playerId,
        triggeredByName: session.state.name,
        timestamp: Date.now(),
      });
      this.broadcastSnapshot();
    }
  }

  private handleChat(session: PlayerSession, rawText: unknown): void {
    if (typeof rawText !== 'string') return;
    const text = rawText.replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (text.length === 0 || text.length > MAX_CHAT_LENGTH) {
      this.sendToSession(session, {
        type: 'error',
        code: 'BAD_REQUEST',
        message: `Chat messages must be 1–${MAX_CHAT_LENGTH} characters.`,
      });
      return;
    }

    const now = Date.now();
    session.chatTimestamps = session.chatTimestamps.filter((ts) => now - ts < CHAT_WINDOW_MS);
    if (session.chatTimestamps.length >= CHAT_MAX_PER_WINDOW) {
      this.sendToSession(session, {
        type: 'error',
        code: 'RATE_LIMITED',
        message: 'Slow down a little before sending more messages.',
      });
      return;
    }
    session.chatTimestamps.push(now);

    const message: ChatMessage = {
      id: `m_${crypto.randomBytes(5).toString('hex')}`,
      playerId: session.state.id,
      playerName: session.state.name,
      text,
      timestamp: now,
    };

    this.chatHistory.push(message);
    if (this.chatHistory.length > MAX_CHAT_HISTORY) {
      this.chatHistory.shift();
    }

    this.broadcast({ type: 'chat_message', message });
  }

  private releasePlayerObjects(playerId: string): void {
    for (const [objId, state] of this.objects.entries()) {
      if (state.occupiedBy === playerId) {
        this.objects.set(objId, { id: objId, occupiedBy: null, active: false });
      }
    }
  }

  private findAvailableSpawnIndex(): number {
    const used = Array.from(this.players.values()).map((p) => p.state);
    for (let i = 0; i < SPAWN_POINTS.length; i++) {
      const sp = SPAWN_POINTS[i];
      const occupied = used.some((p) => Math.hypot(p.x - sp.x, p.z - sp.z) < 1.2);
      if (!occupied) return i;
    }
    return this.players.size;
  }

  private emitWorldEvent(event: SharedWorldEvent): void {
    this.broadcast({ type: 'world_event', event });
  }

  private buildSnapshot(): RoomSnapshot {
    const objectsRecord: Record<string, SharedObjectState> = {};
    for (const [id, st] of this.objects.entries()) {
      objectsRecord[id] = st;
    }
    return {
      roomCode: this.roomCode,
      hostId: this.hostId ?? '',
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      players: Array.from(this.players.values()).map((s) => s.state),
      objects: objectsRecord,
      gazeboLightsOn: this.gazeboLightsOn,
      serverTime: Date.now(),
    };
  }

  private broadcastSnapshot(): void {
    if (this.closed || this.connectedCount === 0) return;
    this.broadcast({
      type: 'state',
      snapshot: this.buildSnapshot(),
    });
  }

  private startTickLoop(): void {
    this.tickTimer = setInterval(() => {
      this.broadcastSnapshot();
    }, SERVER_TICK_MS);
  }

  private scheduleEmptyCleanup(delayMs: number): void {
    this.cancelEmptyCleanup();
    this.emptyTimer = setTimeout(() => {
      if (this.connectedCount === 0 && !this.closed) {
        this.closeRoom('Room expired after inactivity.');
      }
    }, delayMs);
  }

  private cancelEmptyCleanup(): void {
    if (this.emptyTimer) {
      clearTimeout(this.emptyTimer);
      this.emptyTimer = null;
    }
  }

  private sendToSession(session: PlayerSession, payload: ServerMessage): void {
    if (session.socket) {
      this.sendToSocket(session.socket, payload);
    }
  }

  private sendToSocket(socket: WebSocket, payload: ServerMessage): void {
    if (socket.readyState === 1) {
      socket.send(JSON.stringify(payload));
    }
  }

  private broadcast(payload: ServerMessage, excludePlayerId?: string): void {
    const serialized = JSON.stringify(payload);
    for (const session of this.players.values()) {
      if (excludePlayerId && session.state.id === excludePlayerId) continue;
      if (session.socket && session.socket.readyState === 1) {
        session.socket.send(serialized);
      }
    }
  }
}
