# Our Little World

A browser-based 3D multiplayer social life simulation game built with **React**, **TypeScript**, **Three.js**, **Express + WebSocket (`ws`)**, and **Firebase Authentication / Firestore Profiles**.

Up to **4 players** can join an isolated temporary room using a single 6-digit room code, explore five handcrafted locations together, jump over small stones and obstacles, trigger emotes, and chat through proximity-based player interaction.

---

## Architecture Overview

| Directory / File | Responsibility |
| --- | --- |
| `src/` | React SPA, Three.js 3D world (`WorldEngine`, `WorldBuilder`, `WorldData`, `PlayerController`, `CharacterRig`), HUD, proximity UI, and `NetworkClient`. |
| `shared/protocol.ts` | Shared TypeScript message schemas, room/chat constants, and validation helpers used by both frontend and backend. |
| `server.ts` | Express HTTP API (`/api/rooms`, `/api/rooms/:code/validate`, `/api/health`) and WebSocket upgrade server (`/ws`) with origin checks. |
| `server/RoomManager.ts` | In-memory temporary room registry and unique 6-digit room code generation. |
| `server/WorldRoom.ts` | Authoritative room state (max 4 players, session-based host authorization, positions, emotes, proximity interaction sync, 6-message FIFO room chat, immediate room disposal when empty). |
| `src/services/firebase.ts` & `firebaseBackend.ts` | Firebase Google Authentication and persistent user profile storage (`/profiles/{userId}`). Rooms and chat are **not** stored in Firestore. |

---

## Core Gameplay Systems

- **Temporary In-Memory Rooms**: Rooms live exclusively in the Node.js server's memory. There are no automatic expiration timers. As long as at least 1 player remains in the room, the room stays active and disconnected players can rejoin with the same 6-digit code. The moment the final player leaves, the room and its chat history are immediately disposed and the room code stops working.
- **Session-Based Host Authorization**: The player who creates and enters a room automatically becomes its Host on the authoritative server session. Only the active Host session can perform Host-only actions (such as closing the room for everyone).
- **Proximity Interaction & Shared 6-Message Chat**: Walk within the configurable interaction radius (`2.5m–7.0m`, default `4.2m`, with line-of-sight wall checks) of another player, select them from the proximity prompt, and choose **Chat**, **Wave**, or **High-Five**. Chat never auto-opens, has no word limit (4,000-character server safety cap), and maintains a shared FIFO queue of the 6 newest messages (`Nickname: message`).
- **Controls**:
  - **Desktop**: `WASD` / Arrow keys to move, `Shift` to run, `Space` to jump, `E` to interact with world objects, `C` to cycle camera, drag to orbit camera.
  - **Mobile / Touch**: Virtual joystick (push outer ring past 78% deflection to run smoothly — no separate Run button), Jump, Emotes (`Wave`, `Dance`, `High-Five`), Camera, and contextual Interact controls with full multi-touch support.
- **Collision & Jumpable Stones**: Trees, walls, buildings, furniture, and large boulders are solid; small pathway stones and low campfire logs are classified as jumpable so players cannot walk through them on the ground, yet can jump cleanly over or stand atop them.

---

## Local Development

### Prerequisites
- **Node.js 22+** (supports running `server.ts` natively via `npm start`, or via `tsx` in `npm run dev`).
- `npm` 10+.

### Install & Run
```bash
npm install
npm run dev
```
This starts both the Express + WebSocket multiplayer server and Vite dev middleware on `http://localhost:3000`.

### Typecheck & Production Build
```bash
npm run lint
npm run build
NODE_ENV=production npm start
```

---

## Environment Variables

Copy `.env.example` to `.env` for local overrides (never commit `.env` or private keys).

### Server Environment Variables
| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | No (default `3000`) | Listening port for Express + WebSocket server. |
| `NODE_ENV` | Production only | Set to `production` to serve built `dist/` files when hosting full-stack together. |
| `ALLOWED_ORIGINS` | Cross-origin deploy | Comma-separated frontend origins allowed for `/api/*` CORS and `/ws` WebSocket upgrades (e.g. `https://username.github.io,https://your-domain.com`). |

### Frontend Build-Time Environment Variables (Vite)
| Variable | Required | Description |
| --- | --- | --- |
| `VITE_MULTIPLAYER_URL` | Split deploy | Public `https://` URL of your deployed Node.js multiplayer server (leave blank for same-origin hosting). |
| `VITE_WS_URL` | Optional | Explicit `wss://.../ws` endpoint. Automatically derived from `VITE_MULTIPLAYER_URL` if omitted. |
| `VITE_BASE_PATH` | GitHub Pages subpath | Vite `base` path (e.g. `/our-little-world/` for `https://<user>.github.io/our-little-world/`). Defaults to `/`. |

> **Security Note**: Never place private API keys or server secrets in `VITE_*` variables. `firebase-applet-config.json` contains only client-safe public Firebase web configuration.

---

## GitHub & Production Deployment Guide

> **Important**: **GitHub Pages** hosts static frontend files only and **cannot** run the Node.js WebSocket multiplayer server (`server.ts`). For real cross-device multiplayer, deploy the Node.js server separately and point the static frontend at it.

### Step 1 — Deploy the Node.js WebSocket Multiplayer Server
Host `server.ts` on a WebSocket-capable Node.js host such as **Render**, **Railway**, or **Fly.io**:
- **Build Command**: `npm install`
- **Start Command**: `npm start` (runs `node server.ts` on Node 22+, or use `npx tsx server.ts`)
- **Environment Variables**:
  - `NODE_ENV=production`
  - `PORT=3000` (or the platform's injected `PORT`)
  - `ALLOWED_ORIGINS=https://<your-github-username>.github.io` (exact frontend origin, no trailing slash)
- Verify health at `https://<your-server-domain>/api/health`.

### Step 2 — Deploy the Frontend (GitHub Pages / Vercel / Netlify)
Set build-time variables before running `npm run build`:
```bash
VITE_BASE_PATH="/our-little-world/" \
VITE_MULTIPLAYER_URL="https://<your-server-domain>" \
npm run build
```
Publish the generated `dist/` directory to GitHub Pages (or connect your repository to Vercel/Netlify with `VITE_BASE_PATH="/"` and `VITE_MULTIPLAYER_URL` configured in project settings).

### Step 3 — Configure Firebase Authorized Domains
If using Google Sign-In for cloud player profiles:
1. Open the [Firebase Console](https://console.firebase.google.com/) for your project.
2. Go to **Authentication → Settings → Authorized domains**.
3. Add your deployed frontend domain (e.g. `<your-github-username>.github.io` or your custom domain).

---

## Real Multi-Device Testing Checklist

Verify the following manually across **at least two separate physical devices** (e.g. a phone on mobile data/Wi-Fi and a desktop browser) once deployed:

- **Test A — Room Creation & Host Role**: Device 1 creates a world and receives a single 6-digit room code. Verify Device 1 automatically becomes Host and enters the world cleanly without bouncing back to the main menu, even on double-tap.
- **Test B — Capacity & Isolation**: Devices 2, 3, and 4 join with only the 6-digit room code. Verify ordinary players cannot trigger Host-only actions, a 5th player is rejected (`ROOM_FULL`), and a separate room created elsewhere cannot see players from Room 1.
- **Test C — Real-Time Movement, Jump & Emotes**: Move, run via outer joystick deflection, jump over and stand on small stones, trigger Wave/Dance/High-Five while moving, and confirm smooth sync on all peers.
- **Test D — Proximity Interaction & 6-Message Chat**: Walk within the range ring (not blocked by house walls), select the nearby player, open Chat, send 8+ messages (including a long multi-sentence message). Verify chat never auto-opens, shows `"Nickname: message"`, keeps only the 6 newest messages, and closes/deselects when walking out of range.
- **Test E — Temporary Room Lifecycle**: Have Device 2 disconnect and rejoin with the same 6-digit room code while Device 1 stays inside (room stays active). Then have all remaining players leave and verify the room code immediately stops working (`ROOM_NOT_FOUND`).
- **Test F — Mobile Multi-Touch & HUD**: On a phone browser, drag the virtual joystick while rotating the camera or jumping simultaneously, verify no separate Run/Wave/Chat clutter buttons exist, and confirm diagnostics/interaction radius sliders work inside Settings.
