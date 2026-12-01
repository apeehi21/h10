import { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Footprints,
  Hand,
  LogOut,
  MapPin,
  MessageSquare,
  Music,
  Power,
  RotateCcw,
  Settings,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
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
  unreadChat: number;
  chatOpen: boolean;
  onToggleChat: () => void;
  onSendChat: (text: string) => void;
  onJoystickMove: (x: number, y: number) => void;
  onSprintChange: (active: boolean) => void;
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
}

export function GameHUD({
  session,
  hud,
  settings,
  characterType,
  notices,
  unreadChat,
  chatOpen,
  onToggleChat,
  onSendChat,
  onJoystickMove,
  onSprintChange,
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
}: GameHUDProps) {
  const [rosterOpen, setRosterOpen] = useState(false);
  const [emoteMenuOpen, setEmoteMenuOpen] = useState(false);
  const [mobileSprintOn, setMobileSprintOn] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    const touch =
      'ontouchstart' in window ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
    setIsTouchDevice(touch);
  }, []);

  const isHost = session.hostId === session.playerId;
  const showJoystick = isTouchDevice || settings.showDesktopJoystick;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(session.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const toggleSprint = (e: React.PointerEvent) => {
    e.stopPropagation();
    const next = !mobileSprintOn;
    setMobileSprintOn(next);
    onSprintChange(next);
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4 select-none">
      {/* Top Row: Location & Room Info (Left) | Quick Utility Controls (Right) */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left Room & Location Bar */}
        <div
          className="pointer-events-auto flex flex-col items-start gap-2"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-[#151228]/88 border border-amber-200/20 shadow-lg">
            <div className="flex items-center gap-1.5 text-amber-300">
              <MapPin className="w-4 h-4 shrink-0" />
              <span className="font-display text-xs sm:text-sm font-semibold text-[#fbf7ef] whitespace-nowrap">
                {hud.locationName}
              </span>
            </div>

            <span className="text-white/20" aria-hidden="true">|</span>

            <button
              type="button"
              onClick={copyCode}
              title="Copy private room code"
              className="flex items-center gap-1.5 text-xs font-mono-code font-semibold text-amber-200 hover:text-amber-100 cursor-pointer whitespace-nowrap"
            >
              <span>{session.roomCode}</span>
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-300" />
              ) : (
                <Copy className="w-3.5 h-3.5 opacity-80" />
              )}
            </button>

            <span className="text-white/20" aria-hidden="true">|</span>

            <button
              type="button"
              onClick={() => setRosterOpen((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white cursor-pointer whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5 text-amber-300" />
              <span className="font-mono-code">
                {session.players.length}/{session.maxPlayers}
              </span>
            </button>
          </div>

          {/* Expandable Room Roster & Controls */}
          {rosterOpen && (
            <div className="w-64 rounded-2xl bg-[#151228]/94 border border-amber-200/20 p-3.5 shadow-2xl space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span className="font-semibold text-[#fbf7ef]">Players in Room</span>
                <span className="font-mono-code text-amber-200">
                  {session.connectionState === 'connected' && session.latencyMs !== null
                    ? `${session.latencyMs}ms`
                    : session.connectionState}
                </span>
              </div>

              <div className="space-y-1.5">
                {session.players.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/5 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0 border border-white/30"
                        style={{ backgroundColor: p.appearance.primaryColor }}
                      />
                      <span className="truncate text-[#fbf7ef] font-medium">
                        {p.name}
                        {p.id === session.playerId ? ' (You)' : ''}
                      </span>
                    </div>
                    <span className="text-[11px] text-amber-300/90 shrink-0 ml-2">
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

        {/* Top-Right Utility Toolbar */}
        <div
          className="pointer-events-auto flex flex-col items-end gap-2"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={settings.muted ? 'Unmute audio' : 'Mute audio'}
              className="w-10 h-10 rounded-xl bg-[#151228]/88 hover:bg-[#221d3d] border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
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
              className={`w-10 h-10 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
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
              className="w-10 h-10 rounded-xl bg-[#151228]/88 hover:bg-[#221d3d] border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open settings"
              className="w-10 h-10 rounded-xl bg-[#151228]/88 hover:bg-[#221d3d] border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleChat}
              aria-label="Toggle room chat"
              className={`relative h-10 px-3 rounded-xl border flex items-center gap-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                chatOpen
                  ? 'bg-amber-400 border-amber-200 text-[#19142c]'
                  : 'bg-[#151228]/88 hover:bg-[#221d3d] border-amber-200/20 text-[#fbf7ef]'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span className="hidden sm:inline">Chat</span>
              {unreadChat > 0 && !chatOpen && (
                <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-amber-400 text-[#19142c] text-[10px] font-bold font-mono-code">
                  {unreadChat > 9 ? '9+' : unreadChat}
                </span>
              )}
            </button>
          </div>

          {chatOpen && (
            <ChatPanel
              messages={session.chatMessages}
              localPlayerId={session.playerId}
              onSend={onSendChat}
              onClose={onToggleChat}
            />
          )}
        </div>
      </div>

      {/* Center-Top Transient World Notices */}
      {notices.length > 0 && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1.5 pointer-events-none">
          {notices.slice(-2).map((n) => (
            <div
              key={n.id}
              className={`px-4 py-2 rounded-xl text-xs font-medium shadow-lg border ${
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

      {/* Bottom Row: Multi-Touch Joystick (Left) | Sit/Interact Prompt (Center) | Independent Multi-Touch Actions (Right) */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Left: Virtual Joystick (touch devices or desktop toggle) */}
        <div className="pointer-events-auto flex items-end gap-2.5">
          {showJoystick ? (
            <>
              <VirtualJoystick onMove={onJoystickMove} />
              <button
                type="button"
                onPointerDown={toggleSprint}
                className={`h-11 px-3 rounded-xl border text-xs font-display font-bold flex items-center gap-1.5 touch-none cursor-pointer transition-colors ${
                  mobileSprintOn
                    ? 'bg-amber-400 border-amber-200 text-[#19142c]'
                    : 'bg-[#151228]/85 border-white/15 text-slate-200'
                }`}
              >
                <Footprints className="w-3.5 h-3.5" />
                <span>Run</span>
              </button>
            </>
          ) : (
            <div className="hidden md:flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#151228]/82 border border-white/12 text-[11px] text-slate-300">
              <span>WASD Move</span>
              <span aria-hidden="true">·</span>
              <span>Shift Run</span>
              <span aria-hidden="true">·</span>
              <span>Space Jump</span>
              <span aria-hidden="true">·</span>
              <span>1 Wave</span>
              <span aria-hidden="true">·</span>
              <span>E Sit/Use</span>
            </div>
          )}
        </div>

        {/* Bottom-Center: Contextual Interaction / Stand Up Prompt */}
        <div className="flex flex-col items-center gap-2 mb-1">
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
              className="pointer-events-auto touch-none px-5 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 disabled:bg-[#231f3a] disabled:text-slate-400 text-[#19142c] font-display font-bold text-sm shadow-xl border border-amber-200/60 flex items-center gap-2.5 transition-transform active:scale-95 cursor-pointer"
            >
              <span className="px-1.5 py-0.5 rounded-md bg-[#19142c]/15 font-mono-code text-xs">
                E
              </span>
              <span>{hud.nearbyInteraction.label}</span>
            </button>
          )}
        </div>

        {/* Bottom-Right: Multi-Touch Action & Emote Controls */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          {emoteMenuOpen && (
            <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#151228]/92 border border-amber-200/20 shadow-xl">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onEmote('wave');
                  setEmoteMenuOpen(false);
                }}
                className="touch-none px-3 py-2 rounded-xl bg-white/8 hover:bg-amber-400 hover:text-[#19142c] text-xs font-semibold text-[#fbf7ef] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Hand className="w-3.5 h-3.5" />
                Wave
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onEmote('dance');
                  setEmoteMenuOpen(false);
                }}
                className="touch-none px-3 py-2 rounded-xl bg-white/8 hover:bg-amber-400 hover:text-[#19142c] text-xs font-semibold text-[#fbf7ef] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Music className="w-3.5 h-3.5" />
                Dance
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onEmote('highfive');
                  setEmoteMenuOpen(false);
                }}
                className="touch-none px-3 py-2 rounded-xl bg-white/8 hover:bg-amber-400 hover:text-[#19142c] text-xs font-semibold text-[#fbf7ef] flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                High-Five
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            {/* One-Tap Hand-Wave (works simultaneously while running & jumping!) */}
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onEmote('wave');
              }}
              aria-label="Wave hand"
              title="Wave (works while running)"
              className={`h-12 px-3.5 rounded-2xl border text-xs font-display font-bold flex items-center gap-1.5 shadow-lg touch-none cursor-pointer transition-colors ${
                hud.isWaving
                  ? 'bg-amber-400 border-amber-200 text-[#19142c]'
                  : 'bg-[#151228]/90 hover:bg-[#231f3d] border-white/15 text-[#fbf7ef]'
              }`}
            >
              <Hand className="w-4 h-4" />
              <span className="hidden sm:inline">Wave</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                setEmoteMenuOpen((v) => !v);
              }}
              className={`h-12 px-3.5 rounded-2xl border text-xs font-display font-bold flex items-center gap-1.5 shadow-lg touch-none cursor-pointer transition-colors ${
                emoteMenuOpen
                  ? 'bg-amber-400 border-amber-200 text-[#19142c]'
                  : 'bg-[#151228]/90 hover:bg-[#231f3d] border-white/15 text-[#fbf7ef]'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span className="hidden sm:inline">Emotes</span>
            </button>

            <button
              type="button"
              disabled={!hud.nearbyInteraction || hud.nearbyInteraction.occupiedByOther}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (hud.nearbyInteraction && !hud.nearbyInteraction.occupiedByOther) {
                  onInteract();
                }
              }}
              className="h-12 px-4 rounded-2xl bg-[#151228]/90 hover:bg-[#231f3d] disabled:opacity-40 border border-amber-200/30 text-xs font-display font-bold text-amber-200 shadow-lg touch-none cursor-pointer transition-colors"
            >
              {hud.isSitting || hud.isRiding ? 'Stand Up' : 'Interact'}
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onJump();
              }}
              className="w-14 h-14 rounded-full bg-amber-400 hover:bg-amber-300 active:scale-95 text-[#19142c] font-display font-extrabold text-xs shadow-xl border-2 border-amber-100/70 flex items-center justify-center touch-none cursor-pointer transition-transform"
            >
              {hud.isSitting || hud.isRiding ? 'Stand' : 'Jump'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
