import crypto from 'node:crypto';
import { isValidRoomCode, MAX_PLAYERS_PER_ROOM } from '../shared/protocol.ts';
import { WorldRoom } from './WorldRoom.ts';

const DEFAULT_EMPTY_EXPIRY_MS = 300_000; // 5 minutes

export class RoomManager {
  private rooms = new Map<string, WorldRoom>();
  private readonly emptyExpiryMs: number;

  constructor(emptyExpiryMs?: number) {
    const envMs = Number(process.env.ROOM_EMPTY_EXPIRY_MS);
    this.emptyExpiryMs =
      emptyExpiryMs ??
      (Number.isFinite(envMs) && envMs >= 10_000 ? envMs : DEFAULT_EMPTY_EXPIRY_MS);
  }

  createRoom(): WorldRoom {
    const code = this.generateUniqueCode();
    const room = new WorldRoom(code, this.emptyExpiryMs, (expiredCode) => {
      this.rooms.delete(expiredCode);
    });
    this.rooms.set(code, room);
    return room;
  }

  getRoom(code: string): WorldRoom | undefined {
    if (!isValidRoomCode(code)) return undefined;
    const room = this.rooms.get(code);
    if (!room || room.isClosed) {
      if (room) this.rooms.delete(code);
      return undefined;
    }
    return room;
  }

  validateRoom(code: string): {
    valid: boolean;
    code?: 'INVALID_CODE' | 'ROOM_NOT_FOUND' | 'ROOM_FULL';
    message?: string;
    playerCount?: number;
    maxPlayers?: number;
  } {
    if (!isValidRoomCode(code)) {
      return {
        valid: false,
        code: 'INVALID_CODE',
        message: 'Room code must be exactly 6 digits.',
      };
    }

    const room = this.getRoom(code);
    if (!room) {
      return {
        valid: false,
        code: 'ROOM_NOT_FOUND',
        message: 'No active room found with that 6-digit code.',
      };
    }

    const check = room.canJoin();
    if (!check.ok) {
      return {
        valid: false,
        code: check.code ?? 'ROOM_FULL',
        message: check.reason ?? `Room is full (max ${MAX_PLAYERS_PER_ROOM} players).`,
        playerCount: room.playerCount,
        maxPlayers: MAX_PLAYERS_PER_ROOM,
      };
    }

    return {
      valid: true,
      playerCount: room.playerCount,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
    };
  }

  getActiveRoomCount(): number {
    return this.rooms.size;
  }

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 100; attempt++) {
      const code = String(crypto.randomInt(100_000, 1_000_000));
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('Unable to generate a unique 6-digit room code.');
  }
}
