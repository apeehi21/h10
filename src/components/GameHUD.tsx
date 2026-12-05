import { useEffect, useState } from 'react';
import {
  Camera,
  Hand,
  LogOut,
  MessageSquare,
  Music,
  Play,
  Power,
  RotateCcw,
  Settings,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CharacterType } from '../../shared/protocol.ts';
import type {
  GameSettings,
  HudSnapshot,
  RoomSessionInfo,
  WorldNotice,
} from '../types/game.ts';
import { ChatPanel } from './ChatPanel.tsx';
import { VirtualJoystick } from './VirtualJoystick.tsx';

interface GameHUDProps {
  session: RoomSessionInfo;
  hud: HudSnapshot;
  settings: GameSettings;
  characterType: CharacterType;
  notices: WorldNotice[];
  selectedPlayerId: string | null;
  chatOpen: boolean;
  onSelectNearbyPlayer: (playerId: string | null) => void;
  onOpenProximityChat: () => void;
  onCloseChat: () => void;
  onSendChat: (text: string) => void;
  onJoystickMove: (x: number, y: number) => void;
  onJump: () => void;
  onInteract: () => void;
  onEmote: (emote: 'wave' | 'highfive' | 'dance') => void;
  onSwitchCharacter: (characterType: CharacterType) => void;
  onTogglePhotoMode: () => void;
  onResetCamera: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onLeaveRoom: () => void;
  onCloseRoom: () => void;
  musicAutoplayBlocked: boolean;
  onResumeBlockedMusic: () => void;
}

export function GameHUD({
  session,
  hud,
  settings,
  characterType,
  notices,
  selectedPlayerId,
  chatOpen,
  onSelectNearbyPlayer,
  onOpenProximityChat,
  onCloseChat,
  onSendChat,
  onJoystickMove,
  onJump,
  onInteract,
  onEmote,
  onSwitchCharacter,
  onTogglePhotoMode,
  onResetCamera,
  onToggleMute,
  onOpenSettings,
  onLeaveRoom,
  onCloseRoom,
  musicAutoplayBlocked,
  onResumeBlockedMusic,
}: GameHUDProps) {
  const [rosterOpen, setRosterOpen] = useState(false);
  const [emoteMenuOpen, setEmoteMenuOpen] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    const touch =
      'ontouchstart' in window ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
    setIsTouchDevice(touch);
  }, []);

  const isHost = session.hostId === session.playerId;
  const showJoystick = isTouchDevice || settings.showDesktopJoystick;
  const connectedPlayerCount = Math.max(
    1,
    session.players.filter((p) => p.connected).length,
  );
  const selectedNearbyPlayer = (() => {
    if (selectedPlayerId === null) return null;
    const nearby = hud.nearbyPlayers.find((p) => p.id === selectedPlayerId);
    if (!nearby) return null;
    const active = session.players.find((p) => p.id === selectedPlayerId);
    if (!active || !active.connected) return null;
    return nearby;
  })();

  const isOccupiedPose = hud.isSitting || hud.isSleeping || hud.isRiding;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4 pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] select-none overflow-hidden">
      {/* Top Row: Compact Player Count (Left) | Utility Icons (Right, no global Chat button) */}
      <div className="flex items-start justify-between gap-2 min-w-0">
        {/* Top-Left Player Count Indicator (1/4 – 4/4) in the former Location indicator position */}
        <div
          className="pointer-events-auto flex flex-col items-start gap-2 min-w-0"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setRosterOpen((v) => !v)}
            aria-label={`Players in room: ${connectedPlayerCount} of ${session.maxPlayers}`}
            aria-expanded={rosterOpen}
            title="Players in room"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-[#151228]/88 hover:bg-[#221d3d] border border-amber-200/20 shadow-lg text-xs font-mono-code font-semibold text-[#fbf7ef] tabular-nums cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <Users className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>
              {connectedPlayerCount}/{session.maxPlayers}
            </span>
          </button>

          {/* Expandable Room Roster & Room Controls */}
          {rosterOpen && (
            <div className="w-[min(272px,calc(100vw-1.5rem))] max-h-[calc(100dvh-5.5rem)] overflow-y-auto world-scroll rounded-2xl bg-[#151228]/94 border border-amber-200/20 p-3 sm:p-3.5 shadow-2xl space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span className="font-semibold text-[#fbf7ef]">Players in Room</span>
                <span className="font-mono-code text-amber-200 tabular-nums">
                  {connectedPlayerCount}/{session.maxPlayers}
                </span>
              </div>

              <div className="space-y-1.5">
                {session.players.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/5 text-xs gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-white/30"
                        style={{ backgroundColor: p.appearance.primaryColor }}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-[#fbf7ef] font-medium leading-tight">
                          {p.isHost ? `★ ${p.name}` : p.name}
                          {p.id === session.playerId ? ' (You)' : ''}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] text-amber-300/90 shrink-0">
                      {p.isHost ? 'Host' : p.connected ? 'Online' : 'Reconnecting'}
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSwitchCharacter('male')}
                    className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      characterType === 'male'
                        ? 'bg-amber-400 text-[#19142c]'
                        : 'bg-white/8 hover:bg-white/15 text-slate-200'
                    }`}
                  >
                    Male
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchCharacter('female')}
                    className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      characterType === 'female'
                        ? 'bg-pink-400 text-[#19142c]'
                        : 'bg-white/8 hover:bg-white/15 text-slate-200'
                    }`}
                  >
                    Female
                  </button>
                </div>

                {isHost && (
                  <button
                    type="button"
                    onClick={() => {
                      setRosterOpen(false);
                      onCloseRoom();
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-xs font-medium text-rose-200 flex items-center gap-2 cursor-pointer"
                  >
                    <Power className="w-3.5 h-3.5" />
                    Close Room for Everyone
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setRosterOpen(false);
                    onLeaveRoom();
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-medium text-slate-200 flex items-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Leave to Main Menu
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Top-Right Compact Utility Toolbar + Proximity Chat Panel (opens ONLY via nearby player interaction) */}
        <div
          className="pointer-events-none flex flex-col items-end gap-2 shrink-0"
        >
          <div
            className="pointer-events-auto flex items-center gap-1 sm:gap-1.5"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={settings.muted ? 'Unmute audio' : 'Mute audio'}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#151228]/88 hover:bg-[#221d3d] border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              {settings.muted ? (
                <VolumeX className="w-4 h-4 text-rose-300" />
              ) : (
                <Volume2 className="w-4 h-4 text-amber-300" />
              )}
            </button>

            <button
              type="button"
              onClick={onTogglePhotoMode}
              aria-label="Toggle photo pose camera"
              title="Photo Pose Camera"
              className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                hud.isPhotoMode
                  ? 'bg-amber-400 border-amber-200 text-[#19142c]'
                  : 'bg-[#151228]/88 hover:bg-[#221d3d] border-white/15 text-slate-200'
              }`}
            >
              <Camera className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onResetCamera}
              aria-label="Reset camera angle"
              title="Reset Camera"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#151228]/88 hover:bg-[#221d3d] border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open settings"
              title="Settings"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#151228]/88 hover:bg-[#221d3d] border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>

          {chatOpen && selectedNearbyPlayer && (
            <div className="pointer-events-auto">
              <ChatPanel
                messages={session.chatMessages}
                localPlayerId={session.playerId}
                targetPlayerName={selectedNearbyPlayer.name}
                onSend={onSendChat}
                onClose={onCloseChat}
              />
            </div>
          )}
        </div>
      </div>

      {/* Center-Top Transient World Notices & Graceful Autoplay Resume Prompt */}
      {(notices.length > 0 || musicAutoplayBlocked) && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 pointer-events-none">
          {musicAutoplayBlocked && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onResumeBlockedMusic();
              }}
              className="pointer-events-auto touch-none px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#19142c] text-xs font-display font-bold shadow-lg border border-amber-100/60 flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Tap to Play Room Music</span>
            </button>
          )}
          {notices.slice(-2).map((n) => (
            <div
              key={n.id}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-medium shadow-lg border ${
                n.tone === 'error'
                  ? 'bg-rose-950/92 border-rose-400/40 text-rose-100'
                  : n.tone === 'warm'
                    ? 'bg-[#2a1f3d]/92 border-amber-300/40 text-amber-100'
                    : 'bg-[#151228]/90 border-white/15 text-slate-100'
              }`}
            >
              {n.text}
            </div>
          ))}
        </div>
      )}

      {/* Bottom Row: Joystick (Bottom-Left) | Contextual Nearby Player & World Prompts (Center) | Interact above Jump + Emotes left of Jump (Bottom-Right) */}
      <div className="flex items-end justify-between gap-2 sm:gap-3 min-w-0">
        {/* Bottom-Left: Virtual Joystick in original position (no separate Run button) */}
        <div className="pointer-events-none flex items-end shrink-0">
          {showJoystick && (
            <div className="pointer-events-auto">
              <VirtualJoystick onMove={onJoystickMove} />
            </div>
          )}
        </div>

        {/* Bottom-Center: Contextual Nearby Player Target Prompt + World Interaction Prompt */}
        <div className="pointer-events-none flex flex-col items-center gap-1.5 sm:gap-2 mb-0.5 sm:mb-1 min-w-0 max-w-[min(52vw,380px)]">
          {/* Step 2 of Proximity Interaction: Contextual options ONLY after selecting a connected nearby player */}
          {selectedNearbyPlayer && (
            <div
              className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-2xl bg-[#151228]/94 border border-amber-300/40 shadow-2xl max-w-full"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <div className="flex items-baseline gap-1 px-1.5 max-w-[140px] sm:max-w-[170px] min-w-0">
                <span className="text-xs font-semibold text-amber-200 truncate">
                  {selectedNearbyPlayer.name}
                </span>
              </div>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onOpenProximityChat();
                }}
                className="touch-none px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#19142c] text-xs font-display font-bold flex items-center gap-1 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Chat</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onEmote('wave');
                }}
                aria-label="Wave at player"
                className="touch-none px-2 sm:px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#fbf7ef] text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Hand className="w-3.5 h-3.5 text-amber-300" />
                <span className="hidden md:inline">Wave</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onEmote('highfive');
                }}
                aria-label="High-five player"
                className="touch-none px-2 sm:px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#fbf7ef] text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span className="hidden md:inline">High-Five</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectNearbyPlayer(null);
                }}
                aria-label="Cancel player selection"
                className="touch-none w-7 h-7 rounded-lg hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Step 1 of Proximity Interaction: Prompt to select a connected player inside interaction radius */}
          {!selectedNearbyPlayer && hud.nearbyPlayers.length > 0 && (
            <div
              className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5"
              onPointerDown={(e) => e.stopPropagation()}
            >
              {hud.nearbyPlayers.map((np) => (
                <button
                  key={np.id}
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectNearbyPlayer(np.id);
                  }}
                  className="touch-none px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-2xl bg-[#151228]/92 hover:bg-[#231f3d] border border-amber-300/40 text-[11px] sm:text-xs font-display font-semibold text-[#fbf7ef] shadow-xl flex items-center gap-1.5 sm:gap-2 cursor-pointer transition-transform active:scale-95"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
                    style={{ backgroundColor: np.primaryColor }}
                  />
                  <span className="truncate max-w-[160px]">Interact with {np.name}</span>
                </button>
              ))}
            </div>
          )}

          {/* Contextual World Object Interaction / Stand Up Prompt */}
          {hud.nearbyInteraction && (
            <button
              type="button"
              disabled={hud.nearbyInteraction.occupiedByOther}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (!hud.nearbyInteraction?.occupiedByOther) {
                  onInteract();
                }
              }}
              className="pointer-events-auto touch-none px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:bg-[#231f3a] disabled:text-slate-400 text-[#19142c] font-display font-bold text-xs sm:text-sm shadow-xl border border-amber-200/60 flex items-center gap-2 transition-transform active:scale-95 cursor-pointer max-w-full"
            >
              <span className="hidden md:inline-block px-1.5 py-0.5 rounded-md bg-[#19142c]/15 font-mono-code text-[11px]">
                E
              </span>
              <span className="truncate">{hud.nearbyInteraction.label}</span>
            </button>
          )}
        </div>

        {/* Bottom-Right Controls: Interact directly above Jump; Emotes in previous Interact slot (left of Jump) */}
        <div className="pointer-events-none flex flex-col items-end gap-2 shrink-0">
          {/* Emote menu tray opens cleanly above Emotes button without overlapping Interact or Jump */}
          {emoteMenuOpen && (
            <div
              className="pointer-events-auto flex items-center gap-1 p-1.5 rounded-2xl bg-[#151228]/94 border border-amber-200/25 shadow-xl"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onEmote('wave');
                  setEmoteMenuOpen(false);
                }}
                className="touch-none px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-white/8 hover:bg-amber-400 hover:text-[#19142c] text-xs font-semibold text-[#fbf7ef] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Hand className="w-3.5 h-3.5" />
                <span>Wave</span>
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onEmote('dance');
                  setEmoteMenuOpen(false);
                }}
                className="touch-none px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-white/8 hover:bg-amber-400 hover:text-[#19142c] text-xs font-semibold text-[#fbf7ef] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Music className="w-3.5 h-3.5" />
                <span>Dance</span>
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onEmote('highfive');
                  setEmoteMenuOpen(false);
                }}
                className="touch-none px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-white/8 hover:bg-amber-400 hover:text-[#19142c] text-xs font-semibold text-[#fbf7ef] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>High-Five</span>
              </button>
            </div>
          )}

          {/* Action button cluster: Emotes left of Jump; Interact stacked directly above Jump */}
          <div className="pointer-events-none flex items-end gap-2">
            {/* Emotes button occupies the slot left of Jump (formerly Interact) */}
            <button
              type="button"
              aria-label="Open emotes menu"
              aria-expanded={emoteMenuOpen}
              onPointerDown={(e) => {
                e.stopPropagation();
                setEmoteMenuOpen((v) => !v);
              }}
              className={`pointer-events-auto h-11 sm:h-12 px-3 sm:px-3.5 rounded-2xl border text-xs font-display font-bold flex items-center gap-1.5 shadow-lg touch-none cursor-pointer transition-colors ${
                emoteMenuOpen
                  ? 'bg-amber-400 border-amber-200 text-[#19142c]'
                  : 'bg-[#151228]/90 hover:bg-[#231f3d] border-white/15 text-[#fbf7ef]'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>Emotes</span>
            </button>

            {/* Right column: Interact directly above Jump */}
            <div className="pointer-events-none flex flex-col items-center gap-2">
              <button
                type="button"
                disabled={!hud.nearbyInteraction || hud.nearbyInteraction.occupiedByOther}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (hud.nearbyInteraction && !hud.nearbyInteraction.occupiedByOther) {
                    onInteract();
                  }
                }}
                className="pointer-events-auto h-10 sm:h-11 min-w-[68px] sm:min-w-[76px] px-3 rounded-2xl bg-[#151228]/90 hover:bg-[#231f3d] disabled:opacity-40 border border-amber-200/35 text-[11px] sm:text-xs font-display font-bold text-amber-200 shadow-lg touch-none cursor-pointer transition-colors whitespace-nowrap"
              >
                {hud.isSleeping
                  ? 'Wake Up'
                  : isOccupiedPose
                    ? 'Stand Up'
                    : 'Interact'}
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onJump();
                }}
                className="pointer-events-auto w-14 h-14 sm:w-[60px] sm:h-[60px] rounded-full bg-amber-400 hover:bg-amber-300 active:scale-95 text-[#19142c] font-display font-extrabold text-xs shadow-xl border-2 border-amber-100/70 flex items-center justify-center touch-none cursor-pointer transition-transform"
              >
                {hud.isSleeping
                  ? 'Wake'
                  : isOccupiedPose
                    ? 'Stand'
                    : 'Jump'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
