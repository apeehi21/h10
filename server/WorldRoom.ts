import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  getCanonicalAppearance,
  MAX_CHAT_LENGTH,
  MAX_INTERACT_RADIUS,
  MAX_PLAYERS_PER_ROOM,
  MAX_ROOM_CHAT_MESSAGES,
  sanitizeCharacterType,
  SERVER_TICK_MS,
  SHARED_MUSIC_TRACK_SLOTS,
  SPAWN_POINTS,
  VALID_ANIMS,
  VALID_EXPRESSIONS,
  VALID_INTERACTIVE_OBJECT_IDS,
  VALID_UPPER_EMOTES,
  validateNickname,
  WORLD_BOUND_LIMIT,
  type AnimationState,
  type ChatMessage,
  type ClientMessage,
  type FacialExpression,
  type PlayerNetworkState,
  type RoomMusicState,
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
  clientId: string | null;
  disconnectedAt: number | null;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
  waveClearTimer: ReturnType<typeof setTimeout> | null;
  chatTimestamps: number[];
  emoteTimestamps: number[];
  profileUpdateTimestamps: number[];
  musicTimestamps: number[];
  lastMoveAt: number;
}

const RECONNECT_GRACE_MS = 15_000;
const UNCLAIMED_ROOM_TIMEOUT_MS = 60_000;
const CHAT_WINDOW_MS = 5_000;
const CHAT_MAX_PER_WINDOW = 12;
const EMOTE_WINDOW_MS = 2_000;
const EMOTE_MAX_PER_WINDOW = 6;
const PROFILE_UPDATE_WINDOW_MS = 5_000;
const PROFILE_UPDATE_MAX_PER_WINDOW = 6;
const MUSIC_WINDOW_MS = 3_000;
const MUSIC_MAX_PER_WINDOW = 10;
const FIREWORKS_COOLDOWN_MS = 3_500;
const WAVE_DURATION_MS = 2_400;
const MAX_INTERACT_TELEPORT_DIST = 10;

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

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
  private usedPublicIds = new Set<string>();
  private objects = new Map<string, SharedObjectState>();
  private chatHistory: ChatMessage[] = [];
  private musicState: RoomMusicState;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private unclaimedTimer: ReturnType<typeof setTimeout> | null = null;
  private lastFireworksAt = 0;
  private closed = false;
  private hasHadPlayer = false;
  private readonly onDisposed: (roomCode: string) => void;

  constructor(roomCode: string, onDisposed: (roomCode: string) => void) {
    this.roomCode = roomCode;
    this.createdAt = Date.now();
    this.onDisposed = onDisposed;
    this.musicState = {
      trackIndex: 0,
      isPlaying: false,
      startedAtServerTime: this.createdAt,
      offsetSeconds: 0,
      updatedBy: null,
      updatedByName: null,
    };

    // Guard against abandoned POST /api/rooms creations where nobody ever connects.
    // Once at least one player joins, this timer is cleared permanently (zero room expiration).
    this.unclaimedTimer = setTimeout(() => {
      if (!this.hasHadPlayer && this.players.size === 0 && !this.closed) {
        this.closeRoom('Unclaimed room cleaned up.');
      }
    }, UNCLAIMED_ROOM_TIMEOUT_MS);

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

  canJoin(
    reconnectToken?: string,
    clientId?: string,
  ): { ok: boolean; code?: 'ROOM_FULL' | 'ROOM_NOT_FOUND'; reason?: string } {
    if (this.closed) {
      return { ok: false, code: 'ROOM_NOT_FOUND', reason: 'This room has been closed.' };
    }
    const cleanClientId =
      typeof clientId === 'string' && clientId.trim().length > 0 ? clientId.trim().slice(0, 64) : null;
    if (reconnectToken || cleanClientId) {
      for (const session of this.players.values()) {
        const tokenMatch = Boolean(
          typeof reconnectToken === 'string' &&
            reconnectToken.length > 0 &&
            timingSafeEqualStr(session.reconnectToken, reconnectToken),
        );
        const clientMatch = Boolean(
          cleanClientId && session.clientId && timingSafeEqualStr(session.clientId, cleanClientId),
        );
        if (tokenMatch || clientMatch) {
          return { ok: true };
        }
      }
    }
    if (this.connectedCount >= MAX_PLAYERS_PER_ROOM) {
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
    rawClientId?: unknown,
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
    const clientId =
      typeof rawClientId === 'string' && rawClientId.trim().length > 0
        ? rawClientId.trim().slice(0, 64)
        : null;

    // 1. Seamless reconnection by reconnectToken or same-tab clientId (constant-time check)
    if (reconnectToken || clientId) {
      for (const session of this.players.values()) {
        const tokenMatch = Boolean(
          typeof reconnectToken === 'string' &&
            reconnectToken.length > 0 &&
            timingSafeEqualStr(session.reconnectToken, reconnectToken),
        );
        const clientMatch = Boolean(
          clientId && session.clientId && timingSafeEqualStr(session.clientId, clientId),
        );
        if (tokenMatch || clientMatch) {
          if (this.unclaimedTimer) {
            clearTimeout(this.unclaimedTimer);
            this.unclaimedTimer = null;
          }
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
          session.clientId = clientId ?? session.clientId;
          session.disconnectedAt = null;
          session.state.connected = true;
          session.state.name = nickCheck.cleaned;
          session.state.characterType = characterType;
          session.state.appearance = appearance;
          session.state.expression = appearance.expression;
          this.hasHadPlayer = true;

          this.sendToSocket(socket, {
            type: 'joined',
            playerId: session.state.id,
            reconnectToken: session.reconnectToken,
            snapshot: this.buildSnapshot(),
            chatHistory: [...this.chatHistory],
          });
          this.broadcast({ type: 'player_joined', player: session.state }, session.state.id);
          return session;
        }
      }
    }

    // 2. Evict any disconnected ghost session with the same nickname so a refreshed client never duplicates
    const lowerNick = nickCheck.cleaned.toLowerCase();
    for (const [existingId, existingSession] of Array.from(this.players.entries())) {
      if (!existingSession.state.connected && existingSession.state.name.toLowerCase() === lowerNick) {
        this.removeDisconnectedGhost(existingId);
      }
    }

    // 3. Reject if room already has 4 actively connected players
    if (this.connectedCount >= MAX_PLAYERS_PER_ROOM) {
      this.sendToSocket(socket, {
        type: 'error',
        code: 'ROOM_FULL',
        message: `Room ${this.roomCode} is full (maximum ${MAX_PLAYERS_PER_ROOM} players).`,
      });
      return null;
    }

    // 4. If capacity is occupied only by a disconnected ghost slot, evict the oldest disconnected ghost
    while (this.players.size >= MAX_PLAYERS_PER_ROOM) {
      let oldestGhostId: string | null = null;
      let oldestTs = Infinity;
      for (const [id, sess] of this.players.entries()) {
        if (!sess.state.connected) {
          const ts = sess.disconnectedAt ?? 0;
          if (ts < oldestTs) {
            oldestTs = ts;
            oldestGhostId = id;
          }
        }
      }
      if (!oldestGhostId) break;
      this.removeDisconnectedGhost(oldestGhostId);
    }

    const playerId = `p_${crypto.randomBytes(6).toString('hex')}`;
    const publicId = this.generateUniquePublicId();
    const newToken = crypto.randomBytes(16).toString('hex');

    const isHost = this.hostId === null || this.players.size === 0;
    if (isHost) {
      this.hostId = playerId;
    }

    const spawnIdx = this.findAvailableSpawnIndex();
    const spawn = SPAWN_POINTS[spawnIdx % SPAWN_POINTS.length];

    const state: PlayerNetworkState = {
      id: playerId,
      publicId,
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
      interactingWith: null,
      interactionMode: 'none',
      connected: true,
      lastEmoteAt: 0,
    };

    const session: PlayerSession = {
      state,
      socket,
      reconnectToken: newToken,
      clientId,
      disconnectedAt: null,
      disconnectTimer: null,
      waveClearTimer: null,
      chatTimestamps: [],
      emoteTimestamps: [],
      profileUpdateTimestamps: [],
      musicTimestamps: [],
      lastMoveAt: Date.now(),
    };

    this.players.set(playerId, session);
    this.hasHadPlayer = true;
    if (this.unclaimedTimer) {
      clearTimeout(this.unclaimedTimer);
      this.unclaimedTimer = null;
    }

    this.sendToSocket(socket, {
      type: 'joined',
      playerId,
      reconnectToken: newToken,
      snapshot: this.buildSnapshot(),
      chatHistory: [...this.chatHistory],
    });

    this.broadcast({ type: 'player_joined', player: state }, playerId);
    return session;
  }

  handleMessage(playerId: string, msg: ClientMessage): void {
    if (this.closed) return;
    const session = this.players.get(playerId);
    if (!session) return;

    switch (msg.type) {
      case 'leave_room':
        this.handleDisconnect(playerId, true);
        break;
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
      case 'player_interact_state':
        this.handlePlayerInteractState(session, msg.targetPlayerId, msg.mode);
        break;
      case 'chat':
        this.handleChat(session, msg.text);
        break;
      case 'music_control':
        this.handleMusicControl(session, msg.action, msg.trackIndex);
        break;
      case 'close_room':
        if (session.state.id === this.hostId && session.state.isHost) {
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

  handleDisconnect(playerId: string, immediate = false, expectedSocket?: WebSocket): void {
    const session = this.players.get(playerId);
    if (!session) return;
    if (expectedSocket && session.socket && session.socket !== expectedSocket) {
      return;
    }

    session.socket = null;
    session.state.connected = false;
    session.disconnectedAt = Date.now();
    session.state.anim = 'idle';
    session.state.upperEmote = 'none';
    session.state.interactingWith = null;
    session.state.interactionMode = 'none';

    // Clear anyone targeting this disconnected player
    for (const other of this.players.values()) {
      if (other.state.interactingWith === playerId) {
        other.state.interactingWith = null;
        other.state.interactionMode = 'none';
      }
    }

    // When the final connected player disconnects or leaves, immediately destroy the room
    if (this.hasHadPlayer && this.connectedCount === 0) {
      this.closeRoom('All players left the room.');
      return;
    }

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

    // Other connected players remain: preserve room & short reconnect grace for abrupt drops
    session.disconnectTimer = setTimeout(() => {
      this.finalizePlayerRemoval(playerId);
    }, RECONNECT_GRACE_MS);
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
    this.usedPublicIds.clear();
    this.objects.clear();
    this.chatHistory = [];
    this.musicState = {
      trackIndex: 0,
      isPlaying: false,
      startedAtServerTime: Date.now(),
      offsetSeconds: 0,
      updatedBy: null,
      updatedByName: null,
    };
    this.hostId = null;

    if (this.unclaimedTimer) {
      clearTimeout(this.unclaimedTimer);
      this.unclaimedTimer = null;
    }
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.onDisposed(this.roomCode);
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

    for (const other of this.players.values()) {
      if (other.state.interactingWith === playerId) {
        other.state.interactingWith = null;
        other.state.interactionMode = 'none';
      }
    }

    // Immediate room disposal when no connected players remain
    if (this.hasHadPlayer && (this.players.size === 0 || this.connectedCount === 0)) {
      this.closeRoom('All players left the room.');
      return;
    }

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
  }

  private removeDisconnectedGhost(playerId: string): void {
    const session = this.players.get(playerId);
    if (!session || session.state.connected) return;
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
    if (this.hostId === playerId) {
      const next = Array.from(this.players.values()).find((p) => p.state.connected);
      if (next) {
        this.hostId = next.state.id;
        next.state.isHost = true;
      } else {
        this.hostId = null;
      }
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

    if (typeof msg.upperEmote === 'string' && VALID_UPPER_EMOTES.has(msg.upperEmote)) {
      session.state.upperEmote = msg.upperEmote;
    }

    if (session.state.sittingAt !== null || session.state.activeRide !== null) {
      if (session.state.anim !== 'sleep') {
        session.state.anim = 'sit';
      }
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

    // Clear stale server-side player interaction targets if players move out of interaction range
    const maxInteractDist = MAX_INTERACT_RADIUS + 2.0;
    if (session.state.interactingWith) {
      const target = this.players.get(session.state.interactingWith);
      if (
        !target ||
        !target.state.connected ||
        Math.hypot(target.state.x - clampedX, target.state.z - clampedZ) > maxInteractDist
      ) {
        session.state.interactingWith = null;
        session.state.interactionMode = 'none';
      }
    }
    for (const other of this.players.values()) {
      if (other.state.interactingWith === session.state.id) {
        if (Math.hypot(other.state.x - clampedX, other.state.z - clampedZ) > maxInteractDist) {
          other.state.interactingWith = null;
          other.state.interactionMode = 'none';
        }
      }
    }
  }

  private handlePlayerInteractState(
    session: PlayerSession,
    targetPlayerId: unknown,
    mode: unknown,
  ): void {
    if (
      targetPlayerId === null ||
      mode === 'none' ||
      typeof targetPlayerId !== 'string' ||
      (mode !== 'targeted' && mode !== 'chatting')
    ) {
      session.state.interactingWith = null;
      session.state.interactionMode = 'none';
      this.broadcastSnapshot();
      return;
    }

    const target = this.players.get(targetPlayerId);
    if (!target || !target.state.connected || target.state.id === session.state.id) {
      session.state.interactingWith = null;
      session.state.interactionMode = 'none';
      this.broadcastSnapshot();
      return;
    }

    // Server-side range validation (allow small latency margin above MAX_INTERACT_RADIUS)
    const dist = Math.hypot(
      target.state.x - session.state.x,
      target.state.z - session.state.z,
    );
    if (dist > MAX_INTERACT_RADIUS + 1.5) {
      session.state.interactingWith = null;
      session.state.interactionMode = 'none';
      this.broadcastSnapshot();
      return;
    }

    session.state.interactingWith = targetPlayerId;
    session.state.interactionMode = mode;
    this.broadcastSnapshot();
  }

  private handleUpdateProfile(
    session: PlayerSession,
    rawName: unknown,
    rawCharacterType: unknown,
  ): void {
    const now = Date.now();
    session.profileUpdateTimestamps = session.profileUpdateTimestamps.filter(
      (ts) => now - ts < PROFILE_UPDATE_WINDOW_MS,
    );
    if (session.profileUpdateTimestamps.length >= PROFILE_UPDATE_MAX_PER_WINDOW) {
      return;
    }
    session.profileUpdateTimestamps.push(now);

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

    const now = Date.now();
    session.emoteTimestamps = session.emoteTimestamps.filter((ts) => now - ts < EMOTE_WINDOW_MS);
    if (session.emoteTimestamps.length >= EMOTE_MAX_PER_WINDOW) {
      return;
    }
    session.emoteTimestamps.push(now);
    session.state.lastEmoteAt = now;

    if (emote === 'wave') {
      session.state.upperEmote = 'wave';
      session.state.expression =
        expression && VALID_EXPRESSIONS.has(expression) ? expression : 'happy';
      if (session.waveClearTimer) clearTimeout(session.waveClearTimer);
      session.waveClearTimer = setTimeout(() => {
        session.state.upperEmote = 'none';
        session.state.expression = session.state.appearance.expression;
      }, WAVE_DURATION_MS);
      this.broadcastSnapshot();
      return;
    }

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
        if (dx * dx + dz * dz <= 16.0) {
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
    if (typeof objectId !== 'string' || !VALID_INTERACTIVE_OBJECT_IDS.has(objectId)) {
      this.sendToSession(session, {
        type: 'error',
        code: 'BAD_REQUEST',
        message: 'Unknown interactive object.',
      });
      return;
    }

    const playerId = session.state.id;

    if (action === 'sit' || action === 'sleep') {
      const existing = this.objects.get(objectId);
      if (existing && existing.occupiedBy && existing.occupiedBy !== playerId) {
        this.sendToSession(session, {
          type: 'error',
          code: 'OBJECT_OCCUPIED',
          message:
            action === 'sleep'
              ? 'Someone else is already sleeping in this bed.'
              : 'Someone else is already sitting here.',
        });
        return;
      }
      this.releasePlayerObjects(playerId);
      this.objects.set(objectId, { id: objectId, occupiedBy: playerId, active: true });
      session.state.sittingAt = objectId;
      session.state.activeRide = null;
      session.state.anim = action === 'sleep' ? 'sleep' : 'sit';
      if (isValidTransform(seatPos)) {
        const clampedX = Math.max(-WORLD_BOUND_LIMIT, Math.min(WORLD_BOUND_LIMIT, seatPos.x));
        const clampedY = Math.max(-0.5, Math.min(6, seatPos.y));
        const clampedZ = Math.max(-WORLD_BOUND_LIMIT, Math.min(WORLD_BOUND_LIMIT, seatPos.z));
        // Prevent forged teleportation via interact payload when player is already near the world object
        const dist = Math.hypot(clampedX - session.state.x, clampedZ - session.state.z);
        if (dist <= MAX_INTERACT_TELEPORT_DIST) {
          session.state.x = clampedX;
          session.state.y = clampedY;
          session.state.z = clampedZ;
          session.state.rotY = seatPos.rotY;
        }
      }
      this.broadcastSnapshot();
      return;
    }

    if (action === 'stand' || action === 'wake' || action === 'leave_ride') {
      const wasLocked = session.state.sittingAt !== null || session.state.activeRide !== null;
      this.releasePlayerObjects(playerId);
      session.state.sittingAt = null;
      session.state.activeRide = null;
      session.state.anim = 'idle';
      if (wasLocked && isValidTransform(standPos)) {
        const clampedX = Math.max(-WORLD_BOUND_LIMIT, Math.min(WORLD_BOUND_LIMIT, standPos.x));
        const clampedY = Math.max(-0.5, Math.min(6, standPos.y));
        const clampedZ = Math.max(-WORLD_BOUND_LIMIT, Math.min(WORLD_BOUND_LIMIT, standPos.z));
        const dist = Math.hypot(clampedX - session.state.x, clampedZ - session.state.z);
        if (dist <= MAX_INTERACT_TELEPORT_DIST) {
          session.state.x = clampedX;
          session.state.y = clampedY;
          session.state.z = clampedZ;
          session.state.rotY = standPos.rotY;
        }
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
    // Strip control chars only; no word limit, only server payload safety cap
    const text = rawText.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
    if (text.length === 0 || text.length > MAX_CHAT_LENGTH) {
      this.sendToSession(session, {
        type: 'error',
        code: 'BAD_REQUEST',
        message: 'Message cannot be empty or exceed server safety limits.',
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

    // Strict FIFO queue capped at MAX_ROOM_CHAT_MESSAGES (6) shared across all players in room
    this.chatHistory.push(message);
    while (this.chatHistory.length > MAX_ROOM_CHAT_MESSAGES) {
      this.chatHistory.shift();
    }

    this.broadcast({
      type: 'chat_message',
      message,
      chatHistory: [...this.chatHistory],
    });
  }

  private handleMusicControl(
    session: PlayerSession,
    action: unknown,
    rawTrackIndex?: unknown,
  ): void {
    if (
      action !== 'select' &&
      action !== 'play' &&
      action !== 'pause' &&
      action !== 'next' &&
      action !== 'prev'
    ) {
      return;
    }

    const now = Date.now();
    session.musicTimestamps = session.musicTimestamps.filter((ts) => now - ts < MUSIC_WINDOW_MS);
    if (session.musicTimestamps.length >= MUSIC_MAX_PER_WINDOW) {
      this.sendToSession(session, {
        type: 'error',
        code: 'RATE_LIMITED',
        message: 'Slow down a moment before changing music again.',
      });
      return;
    }
    session.musicTimestamps.push(now);

    const trackCount = SHARED_MUSIC_TRACK_SLOTS.length;
    const currentOffset = this.musicState.isPlaying
      ? this.musicState.offsetSeconds +
        Math.max(0, (now - this.musicState.startedAtServerTime) / 1000)
      : this.musicState.offsetSeconds;

    let nextIndex = this.musicState.trackIndex;
    let nextPlaying = this.musicState.isPlaying;
    let nextOffset = currentOffset;

    if (action === 'select') {
      if (typeof rawTrackIndex !== 'number' || !Number.isInteger(rawTrackIndex)) return;
      nextIndex = ((rawTrackIndex % trackCount) + trackCount) % trackCount;
      nextOffset = 0;
      const slot = SHARED_MUSIC_TRACK_SLOTS[nextIndex];
      if (!slot || !slot.filePath) {
        nextPlaying = false;
      }
    } else if (action === 'next') {
      nextIndex = (this.musicState.trackIndex + 1) % trackCount;
      nextOffset = 0;
      const slot = SHARED_MUSIC_TRACK_SLOTS[nextIndex];
      if (!slot || !slot.filePath) {
        nextPlaying = false;
      }
    } else if (action === 'prev') {
      nextIndex = (this.musicState.trackIndex - 1 + trackCount) % trackCount;
      nextOffset = 0;
      const slot = SHARED_MUSIC_TRACK_SLOTS[nextIndex];
      if (!slot || !slot.filePath) {
        nextPlaying = false;
      }
    } else if (action === 'play') {
      const slot = SHARED_MUSIC_TRACK_SLOTS[this.musicState.trackIndex];
      if (!slot || !slot.filePath) {
        this.musicState = {
          ...this.musicState,
          isPlaying: false,
          startedAtServerTime: now,
          offsetSeconds: 0,
          updatedBy: session.state.id,
          updatedByName: session.state.name,
        };
        this.sendToSession(session, {
          type: 'error',
          code: 'BAD_REQUEST',
          message: `${slot?.label ?? 'Selected track'} audio file has not been uploaded yet.`,
        });
        this.broadcast({ type: 'music_state', music: this.musicState, serverTime: now });
        return;
      }
      nextPlaying = true;
    } else if (action === 'pause') {
      nextPlaying = false;
    }

    this.musicState = {
      trackIndex: nextIndex,
      isPlaying: nextPlaying,
      startedAtServerTime: now,
      offsetSeconds: Math.max(0, Number.isFinite(nextOffset) ? nextOffset : 0),
      updatedBy: session.state.id,
      updatedByName: session.state.name,
    };

    // Broadcast ONLY minimal music sync metadata (never audio bytes), strictly isolated to this room
    this.broadcast({
      type: 'music_state',
      music: this.musicState,
      serverTime: now,
    });
  }

  private releasePlayerObjects(playerId: string): void {
    for (const [objId, state] of this.objects.entries()) {
      if (state.occupiedBy === playerId) {
        this.objects.set(objId, { id: objId, occupiedBy: null, active: false });
      }
    }
  }

  private generateUniquePublicId(): string {
    for (let attempt = 0; attempt < 200; attempt++) {
      const candidate = `P-${crypto.randomInt(1000, 10000)}`;
      if (!this.usedPublicIds.has(candidate)) {
        this.usedPublicIds.add(candidate);
        return candidate;
      }
    }
    const fallback = `P-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    this.usedPublicIds.add(fallback);
    return fallback;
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
      music: { ...this.musicState },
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
