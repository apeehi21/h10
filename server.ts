import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  isValidRoomCode,
  MAX_PLAYERS_PER_ROOM,
  type ClientMessage,
  type ServerMessage,
} from './shared/protocol.ts';
import { RoomManager } from './server/RoomManager.ts';
import type { WorldRoom } from './server/WorldRoom.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_WS_PAYLOAD_BYTES = 8 * 1024;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  const roomManager = new RoomManager();

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      maxPlayersPerRoom: MAX_PLAYERS_PER_ROOM,
      timestamp: Date.now(),
    });
  });

  // Create a new private 6-digit room
  app.post('/api/rooms', (_req, res) => {
    try {
      const room = roomManager.createRoom();
      res.status(201).json({
        roomCode: room.roomCode,
        maxPlayers: MAX_PLAYERS_PER_ROOM,
      });
    } catch {
      res.status(503).json({
        error: 'Unable to create a room right now. Please try again.',
      });
    }
  });

  // Validate a specific 6-digit private room code (never lists rooms)
  app.get('/api/rooms/:code/validate', (req, res) => {
    const code = String(req.params.code ?? '').trim();
    const result = roomManager.validateRoom(code);
    if (!result.valid) {
      const status =
        result.code === 'INVALID_CODE'
          ? 400
          : result.code === 'ROOM_FULL'
            ? 409
            : 404;
      res.status(status).json(result);
      return;
    }
    res.json(result);
  });

  const server = http.createServer(app);

  // Authoritative WebSocket multiplayer endpoint at /ws
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    if (url.pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      // Allow other upgrades (if any) only in dev, else destroy unknown WS paths
      if (IS_PROD) {
        socket.destroy();
      }
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    let joinedRoom: WorldRoom | null = null;
    let joinedPlayerId: string | null = null;

    const sendError = (code: Extract<ServerMessage, { type: 'error' }>['code'], message: string) => {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'error', code, message } satisfies ServerMessage));
      }
    };

    ws.on('message', (raw) => {
      let msg: ClientMessage;
      try {
        const text = typeof raw === 'string' ? raw : raw.toString('utf8');
        msg = JSON.parse(text) as ClientMessage;
      } catch {
        sendError('BAD_REQUEST', 'Malformed message payload.');
        return;
      }

      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
        sendError('BAD_REQUEST', 'Invalid message type.');
        return;
      }

      if (msg.type === 'join_room') {
        if (joinedRoom && joinedPlayerId) {
          joinedRoom.handleDisconnect(joinedPlayerId, true);
          joinedRoom = null;
          joinedPlayerId = null;
        }

        const roomCode = String(msg.roomCode ?? '').trim();
        if (!isValidRoomCode(roomCode)) {
          sendError('INVALID_CODE', 'Please enter a valid 6-digit room code.');
          return;
        }

        const room = roomManager.getRoom(roomCode);
        if (!room) {
          sendError('ROOM_NOT_FOUND', `Room ${roomCode} does not exist or has expired.`);
          return;
        }

        const check = room.canJoin(msg.reconnectToken);
        if (!check.ok) {
          sendError(
            check.code ?? 'ROOM_FULL',
            check.reason ?? `Room ${roomCode} is full (maximum ${MAX_PLAYERS_PER_ROOM} players).`,
          );
          return;
        }

        const session = room.addOrReconnectPlayer(
          ws,
          msg.name,
          msg.characterType,
          msg.reconnectToken,
        );

        if (session) {
          joinedRoom = room;
          joinedPlayerId = session.state.id;
        }
        return;
      }

      if (!joinedRoom || !joinedPlayerId) {
        sendError('UNAUTHORIZED', 'You must join a private room first.');
        return;
      }

      joinedRoom.handleMessage(joinedPlayerId, msg);
    });

    ws.on('close', () => {
      if (joinedRoom && joinedPlayerId) {
        joinedRoom.handleDisconnect(joinedPlayerId, false);
        joinedRoom = null;
        joinedPlayerId = null;
      }
    });

    ws.on('error', () => {
      if (joinedRoom && joinedPlayerId) {
        joinedRoom.handleDisconnect(joinedPlayerId, false);
        joinedRoom = null;
        joinedPlayerId = null;
      }
    });
  });

  // Frontend serving: Vite middleware in development, built dist/ in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Our Little World] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
