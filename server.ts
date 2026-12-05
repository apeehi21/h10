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
const MAX_WS_PAYLOAD_BYTES = 16 * 1024;
const WS_MSG_WINDOW_MS = 1_000;
const WS_MAX_MSGS_PER_WINDOW = 60;

class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxHits: number;
  private readonly windowMs: number;
  private lastCleanup = Date.now();

  constructor(maxHits: number, windowMs: number) {
    this.maxHits = maxHits;
    this.windowMs = windowMs;
  }

  allow(key: string): boolean {
    const now = Date.now();
    if (now - this.lastCleanup > 60_000) {
      this.lastCleanup = now;
      for (const [k, list] of this.buckets.entries()) {
        const fresh = list.filter((ts) => now - ts < this.windowMs);
        if (fresh.length === 0) this.buckets.delete(k);
        else this.buckets.set(k, fresh);
      }
    }
    const existing = this.buckets.get(key) ?? [];
    const fresh = existing.filter((ts) => now - ts < this.windowMs);
    if (fresh.length >= this.maxHits) {
      this.buckets.set(key, fresh);
      return false;
    }
    fresh.push(now);
    this.buckets.set(key, fresh);
    return true;
  }
}

// Parse explicit CORS / WebSocket origin allowlist for cross-origin deployments
// (e.g., Vercel frontend connecting to a separate persistent Node.js server)
const ALLOWED_ORIGINS: Set<string> = new Set(
  (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean),
);

const APP_ORIGIN: string | null = (() => {
  const raw = process.env.APP_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
})();

function normalizeForwardedHost(header: string | string[] | undefined): string | null {
  if (!header) return null;
  const raw = Array.isArray(header) ? header[0] : header;
  const first = raw.split(',')[0]?.trim();
  return first || null;
}

function isOriginAllowed(
  origin: string | undefined,
  hostHeader: string | undefined,
  forwardedHostHeader?: string | string[] | undefined,
): boolean {
  if (!origin) return true; // Non-browser clients / same-origin requests without Origin header
  const normalized = origin.replace(/\/+$/, '');

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(normalized);
  } catch {
    return false;
  }

  // Always allow same-host origin (direct host or reverse-proxy X-Forwarded-Host)
  if (hostHeader && parsedOrigin.host === hostHeader) {
    return true;
  }
  const forwardedHost = normalizeForwardedHost(forwardedHostHeader);
  if (forwardedHost && parsedOrigin.host === forwardedHost) {
    return true;
  }

  // Allow configured APP_URL origin (e.g. AI Studio / Cloud Run preview origin)
  if (APP_ORIGIN && parsedOrigin.origin === APP_ORIGIN) {
    return true;
  }

  if (ALLOWED_ORIGINS.size > 0 && ALLOWED_ORIGINS.has(parsedOrigin.origin)) {
    return true;
  }

  // In local dev without ALLOWED_ORIGINS set, permit localhost / 127.0.0.1 origins only
  if (!IS_PROD && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(parsedOrigin.origin)) {
    return true;
  }

  return false;
}

function getClientIp(req: express.Request): string {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return ip.slice(0, 64);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  const createRoomLimiter = new SlidingWindowRateLimiter(15, 60_000);
  const validateRoomLimiter = new SlidingWindowRateLimiter(30, 60_000);

  // Baseline security headers compatible with Three.js/WebGL, Firebase Auth popups, Audio, and iframe preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (IS_PROD) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self' https://apis.google.com https://accounts.google.com",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' https://fonts.gstatic.com data:",
          "img-src 'self' data: blob: https://*.googleusercontent.com",
          "media-src 'self' blob:",
          "connect-src 'self' ws: wss: https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://accounts.google.com",
          "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; '),
      );
    }
    next();
  });

  // Origin-restricted CORS middleware for /api/* (never wildcard '*' on room endpoints)
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    const host = req.headers.host;
    const forwardedHost = req.headers['x-forwarded-host'];

    if (origin) {
      if (!isOriginAllowed(origin, host, forwardedHost)) {
        res.status(403).json({ error: 'Origin not allowed.' });
        return;
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const roomManager = new RoomManager();

  // Minimal health check (no internal metrics or secrets)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      maxPlayersPerRoom: MAX_PLAYERS_PER_ROOM,
      timestamp: Date.now(),
    });
  });

  // Create a new temporary private 6-digit room (rate-limited per IP)
  app.post('/api/rooms', (req, res) => {
    if (!createRoomLimiter.allow(getClientIp(req))) {
      res.status(429).json({
        error: 'Too many room creation attempts. Please wait a moment and try again.',
      });
      return;
    }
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

  // Validate 6-digit room code availability before WebSocket join (rate-limited per IP)
  app.post('/api/rooms/:code/validate', (req, res) => {
    if (!validateRoomLimiter.allow(getClientIp(req))) {
      res.status(429).json({
        valid: false,
        code: 'RATE_LIMITED',
        message: 'Too many room lookup attempts. Please wait a moment.',
      });
      return;
    }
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

  // Guarantee unmatched /api/* routes always return clean JSON without reflecting raw URLs
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: 'API endpoint not found.',
    });
  });

  // Guarantee Express / body-parser errors on /api/* always return JSON instead of HTML
  app.use(
    '/api',
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 400;
      const message =
        status === 400
          ? 'Invalid JSON request body.'
          : 'Multiplayer server encountered an unexpected error.';
      res.status(status).json({ error: message });
    },
  );

  const server = http.createServer(app);

  // Authoritative WebSocket multiplayer endpoint at /ws
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    if (url.pathname === '/ws') {
      if (
        !isOriginAllowed(
          request.headers.origin,
          request.headers.host,
          request.headers['x-forwarded-host'],
        )
      ) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (IS_PROD) {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    let joinedRoom: WorldRoom | null = null;
    let joinedPlayerId: string | null = null;
    let msgTimestamps: number[] = [];

    const sendError = (
      code: Extract<ServerMessage, { type: 'error' }>['code'],
      message: string,
    ) => {
      if (ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'error', code, message } satisfies ServerMessage));
      }
    };

    ws.on('message', (raw) => {
      const now = Date.now();
      msgTimestamps = msgTimestamps.filter((ts) => now - ts < WS_MSG_WINDOW_MS);
      if (msgTimestamps.length >= WS_MAX_MSGS_PER_WINDOW) {
        sendError('RATE_LIMITED', 'Message rate limit exceeded.');
        try {
          ws.close(1008, 'Rate limit exceeded');
        } catch {
          // ignore
        }
        return;
      }
      msgTimestamps.push(now);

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
          joinedRoom.handleDisconnect(joinedPlayerId, true, ws);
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
          sendError('ROOM_NOT_FOUND', `Room ${roomCode} does not exist or has already ended.`);
          return;
        }

        const check = room.canJoin(msg.reconnectToken, msg.clientId);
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
          msg.clientId,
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

      if (msg.type === 'leave_room') {
        const roomToLeave = joinedRoom;
        const idToLeave = joinedPlayerId;
        joinedRoom = null;
        joinedPlayerId = null;
        roomToLeave.handleDisconnect(idToLeave, true, ws);
        return;
      }

      joinedRoom.handleMessage(joinedPlayerId, msg);
    });

    ws.on('close', (code) => {
      if (joinedRoom && joinedPlayerId) {
        // Explicit Leave (1000), tab close/refresh (1001), or clean close without code (1005)
        // removes player immediately; abrupt network drops (1006) allow reconnect grace while peers remain.
        const immediate = code === 1000 || code === 1001 || code === 1005;
        joinedRoom.handleDisconnect(joinedPlayerId, immediate, ws);
        joinedRoom = null;
        joinedPlayerId = null;
      }
    });

    ws.on('error', () => {
      if (joinedRoom && joinedPlayerId) {
        joinedRoom.handleDisconnect(joinedPlayerId, false, ws);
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
