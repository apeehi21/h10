import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Gamepad2,
  Globe,
  Maximize2,
  Minimize2,
  Monitor,
  Music,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sliders,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  MAX_INTERACT_RADIUS,
  MIN_INTERACT_RADIUS,
  type CharacterType,
} from '../../shared/protocol.ts';
import type { SaveSettingsResult } from '../services/profileService.ts';
import type {
  GameSettings,
  GraphicsQuality,
  HudSnapshot,
  MusicPlayerState,
  PlayerProfile,
  RoomSessionInfo,
} from '../types/game.ts';

type SettingsCategory =
  | 'world'
  | 'audio'
  | 'music'
  | 'camera'
  | 'graphics'
  | 'display'
  | 'controls'
  | 'account';

interface SettingsModalProps {
  settings: GameSettings;
  profile: PlayerProfile;
  session: RoomSessionInfo | null;
  hud: HudSnapshot;
  musicState: MusicPlayerState;
  onPreview: (next: GameSettings) => void;
  onSaveAndClose: (next: GameSettings) => SaveSettingsResult;
  onCancel: () => void;
  onSelectTrack: (index: number) => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onToggleMusicPlay: () => void;
  onTestSound: () => void;
  onSwitchCharacter: (characterType: CharacterType) => void;
}

const CATEGORIES: ReadonlyArray<{
  id: SettingsCategory;
  label: string;
  shortLabel: string;
  icon: typeof Globe;
}> = [
  { id: 'world', label: 'World Information', shortLabel: 'World', icon: Globe },
  { id: 'audio', label: 'Audio', shortLabel: 'Audio', icon: Volume2 },
  { id: 'music', label: 'Music', shortLabel: 'Music', icon: Music },
  { id: 'camera', label: 'Camera', shortLabel: 'Camera', icon: Camera },
  { id: 'graphics', label: 'Graphics & Performance', shortLabel: 'Graphics', icon: Sliders },
  { id: 'display', label: 'Display', shortLabel: 'Display', icon: Monitor },
  { id: 'controls', label: 'Controls', shortLabel: 'Controls', icon: Gamepad2 },
  { id: 'account', label: 'Account & Character', shortLabel: 'Account', icon: User },
];

const SENS_MIN = 0.4;
const SENS_MAX = 2.0;
const DIAL_START_DEG = -135;
const DIAL_SWEEP_DEG = 270;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

interface CircularSensitivityDialProps {
  value: number;
  onChange: (next: number) => void;
}

function CircularSensitivityDial({ value, onChange }: CircularSensitivityDialProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const clamped = Math.max(SENS_MIN, Math.min(SENS_MAX, value));
  const norm = (clamped - SENS_MIN) / (SENS_MAX - SENS_MIN);
  const activeAngle = DIAL_START_DEG + norm * DIAL_SWEEP_DEG;

  const updateFromClientPoint = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      // Angle clockwise from top (0 = 12 o'clock, -135 = bottom-left, +135 = bottom-right)
      const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
      const clampedDeg = Math.max(DIAL_START_DEG, Math.min(DIAL_START_DEG + DIAL_SWEEP_DEG, deg));
      const t = (clampedDeg - DIAL_START_DEG) / DIAL_SWEEP_DEG;
      const raw = SENS_MIN + t * (SENS_MAX - SENS_MIN);
      const stepped = Math.round(raw * 10) / 10;
      onChange(Math.max(SENS_MIN, Math.min(SENS_MAX, stepped)));
    },
    [onChange],
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    e.stopPropagation();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientPoint(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    updateFromClientPoint(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const knobPos = polarToCartesian(84, 84, 62, activeAngle);
  const trackPath = describeArc(84, 84, 62, DIAL_START_DEG, DIAL_START_DEG + DIAL_SWEEP_DEG);
  const activePath =
    norm > 0.005 ? describeArc(84, 84, 62, DIAL_START_DEG, activeAngle) : '';

  const stepValue = (delta: number) => {
    const next = Math.round((clamped + delta) * 10) / 10;
    onChange(Math.max(SENS_MIN, Math.min(SENS_MAX, next)));
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative flex items-center justify-center">
        <svg
          ref={svgRef}
          viewBox="0 0 168 168"
          className="w-40 h-40 sm:w-44 sm:h-44 touch-none select-none cursor-pointer"
          role="slider"
          tabIndex={0}
          aria-label="Camera sensitivity dial"
          aria-valuemin={SENS_MIN}
          aria-valuemax={SENS_MAX}
          aria-valuenow={Number(clamped.toFixed(1))}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
              e.preventDefault();
              stepValue(0.1);
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
              e.preventDefault();
              stepValue(-0.1);
            }
          }}
        >
          {/* Subtle inner dial face */}
          <circle
            cx="84"
            cy="84"
            r="48"
            fill="#120f24"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth="1.5"
          />
          {/* Background arc */}
          <path
            d={trackPath}
            fill="none"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="10"
            strokeLinecap="round"
          />
          {/* Active arc */}
          {activePath && (
            <path
              d={activePath}
              fill="none"
              stroke="#fbbf24"
              strokeWidth="10"
              strokeLinecap="round"
            />
          )}
          {/* Draggable circular handle */}
          <circle
            cx={knobPos.x}
            cy={knobPos.y}
            r="10"
            fill="#fbf7ef"
            stroke="#fbbf24"
            strokeWidth="3.5"
          />
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono-code text-2xl font-bold text-[#fbf7ef] tabular-nums">
            {clamped.toFixed(1)}x
          </span>
          <span className="text-[11px] text-slate-400">Sensitivity</span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => stepValue(-0.1)}
          aria-label="Decrease camera sensitivity"
          className="h-9 min-w-[44px] px-3 rounded-xl bg-white/8 hover:bg-white/15 text-sm font-bold text-[#fbf7ef] cursor-pointer transition-colors"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => onChange(1.0)}
          className="h-9 px-3 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5 text-amber-300" />
          Default (1.0x)
        </button>
        <button
          type="button"
          onClick={() => stepValue(0.1)}
          aria-label="Increase camera sensitivity"
          className="h-9 min-w-[44px] px-3 rounded-xl bg-white/8 hover:bg-white/15 text-sm font-bold text-[#fbf7ef] cursor-pointer transition-colors"
        >
          +
        </button>
      </div>
    </div>
  );
}

const GRAPHICS_TIERS: ReadonlyArray<{
  id: GraphicsQuality;
  label: string;
  summary: string;
}> = [
  {
    id: 'low',
    label: 'Low',
    summary: '1x resolution cap · Shadows off · Fireflies off · Reduced draw distance & wave rate',
  },
  {
    id: 'medium',
    label: 'Medium',
    summary: 'Up to 1.5x resolution · 512px shadows · Balanced draw distance & ocean waves',
  },
  {
    id: 'high',
    label: 'High',
    summary: 'Up to 2x resolution · 1024px soft shadows · Fireflies & full draw distance',
  },
];

function isFullscreenApiSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & { webkitFullscreenEnabled?: boolean };
  const root = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  return Boolean(
    (doc.fullscreenEnabled || doc.webkitFullscreenEnabled) &&
      (typeof root.requestFullscreen === 'function' ||
        typeof root.webkitRequestFullscreen === 'function'),
  );
}

function getIsFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export function SettingsModal({
  settings,
  profile,
  session,
  hud,
  musicState,
  onPreview,
  onSaveAndClose,
  onCancel,
  onSelectTrack,
  onPrevTrack,
  onNextTrack,
  onToggleMusicPlay,
  onTestSound,
  onSwitchCharacter,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsCategory>('world');
  const [draft, setDraft] = useState<GameSettings>(() => ({ ...settings }));
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [fullscreenSupported] = useState<boolean>(() => isFullscreenApiSupported());
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => getIsFullscreenActive());
  const [fullscreenNote, setFullscreenNote] = useState<string | null>(null);

  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(getIsFullscreenActive());
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  // Keep draft synced when external track selection updates selectedTrackIndex
  useEffect(() => {
    setDraft((prev) =>
      prev.selectedTrackIndex === musicState.currentTrackIndex
        ? prev
        : { ...prev, selectedTrackIndex: musicState.currentTrackIndex },
    );
  }, [musicState.currentTrackIndex]);

  const updateDraft = (patch: Partial<GameSettings>) => {
    setSaveError(null);
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      onPreview(next);
      return next;
    });
  };

  const handleSaveClick = () => {
    setSaveError(null);
    const result = onSaveAndClose(draft);
    if (!result.ok) {
      setSaveError(result.error ?? 'Could not save settings. Please try again.');
    }
  };

  const handleCopyRoomCode = async () => {
    if (!session?.roomCode) return;
    try {
      await navigator.clipboard.writeText(session.roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleToggleFullscreen = async () => {
    setFullscreenNote(null);
    if (!fullscreenSupported) {
      setFullscreenNote('Fullscreen is not supported in this browser or embedded view.');
      return;
    }
    try {
      const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
      const root = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (getIsFullscreenActive()) {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
      } else {
        if (typeof root.requestFullscreen === 'function') {
          await root.requestFullscreen();
        } else if (typeof root.webkitRequestFullscreen === 'function') {
          await root.webkitRequestFullscreen();
        }
      }
      setIsFullscreen(getIsFullscreenActive());
    } catch {
      setFullscreenNote('Fullscreen request was blocked by the browser or device.');
    }
  };

  const activePlayerCount = session
    ? Math.max(1, session.players.filter((p) => p.connected).length)
    : 0;
  const activeTrack =
    musicState.tracks[musicState.currentTrackIndex] ?? musicState.tracks[0];
  const selectedGraphicsTier =
    GRAPHICS_TIERS.find((t) => t.id === draft.graphicsQuality) ?? GRAPHICS_TIERS[2];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-black/60"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="w-full max-w-2xl max-h-[calc(100dvh-1rem)] sm:max-h-[min(620px,calc(100dvh-2rem))] flex flex-col rounded-2xl bg-[#17142b] border border-amber-200/20 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-white/10 shrink-0">
          <h2
            id="settings-modal-title"
            className="font-display text-base sm:text-lg font-bold text-[#fbf7ef]"
          >
            Settings
          </h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close settings without saving"
            className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-200 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body: Responsive Category Sidebar (sm+) / Horizontal Scrollable Tabs (< sm) + Content Pane */}
        <div className="flex-1 min-h-0 flex flex-col sm:flex-row overflow-hidden">
          <nav
            aria-label="Settings categories"
            className="shrink-0 sm:w-48 border-b sm:border-b-0 sm:border-r border-white/10 bg-[#120f24] flex sm:flex-col gap-1 p-2 overflow-x-auto sm:overflow-y-auto world-scroll"
          >
            {CATEGORIES.map((cat) => {
              const Icon = cat.icon;
              const active = activeTab === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveTab(cat.id)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 sm:w-full text-left ${
                    active
                      ? 'bg-amber-400 text-[#19142c] font-semibold'
                      : 'text-slate-300 hover:bg-white/8 hover:text-[#fbf7ef]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="sm:hidden">{cat.shortLabel}</span>
                  <span className="hidden sm:inline truncate">{cat.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Active Category Panel */}
          <div className="flex-1 min-w-0 min-h-0 overflow-y-auto world-scroll p-4 sm:p-5 space-y-4">
            {/* A. World Information */}
            {activeTab === 'world' && (
              <section className="space-y-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#fbf7ef]">
                    World Information
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Live details for your active world session.
                  </p>
                </div>

                <div className="divide-y divide-white/10 rounded-xl bg-[#120f24] border border-white/10 px-4">
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">Current Location</span>
                    <span className="text-sm font-semibold text-[#fbf7ef] text-right truncate">
                      {session ? hud.locationName : 'Main Menu'}
                    </span>
                  </div>

                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">Room Code</span>
                    {session ? (
                      <div className="flex items-center gap-2">
                        <span className="font-mono-code text-sm font-bold tracking-wider text-amber-200 tabular-nums">
                          {session.roomCode}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyRoomCode}
                          className="px-2.5 py-1 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-medium text-slate-200 flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          {copiedCode ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-300" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Not in a room</span>
                    )}
                  </div>

                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">Current Players</span>
                    <span className="font-mono-code text-sm font-semibold text-[#fbf7ef] tabular-nums">
                      {session ? `${activePlayerCount}/${session.maxPlayers}` : '0/4'}
                    </span>
                  </div>
                </div>
              </section>
            )}

            {/* B. Audio */}
            {activeTab === 'audio' && (
              <section className="space-y-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#fbf7ef]">Audio</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Control sound playback and volume levels in real time.
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#120f24] border border-white/10">
                  <div>
                    <div className="text-sm font-medium text-[#fbf7ef]">Sound</div>
                    <div className="text-xs text-slate-400">
                      Mute or unmute all world audio and effects
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateDraft({ muted: !draft.muted })}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      draft.muted
                        ? 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
                        : 'bg-amber-400/20 text-amber-200 border border-amber-300/30'
                    }`}
                  >
                    {draft.muted ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                    {draft.muted ? 'Muted' : 'On'}
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-200 font-medium">Master Volume</span>
                      <span className="font-mono-code text-amber-200 tabular-nums">
                        {Math.round(draft.masterVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={draft.masterVolume}
                      onChange={(e) =>
                        updateDraft({ masterVolume: Number(e.target.value), muted: false })
                      }
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-200 font-medium">Sound Effects Volume</span>
                      <span className="font-mono-code text-amber-200 tabular-nums">
                        {Math.round(draft.sfxVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={draft.sfxVolume}
                      onChange={(e) =>
                        updateDraft({ sfxVolume: Number(e.target.value), muted: false })
                      }
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-200 font-medium">Ambience &amp; Music Volume</span>
                      <span className="font-mono-code text-amber-200 tabular-nums">
                        {Math.round(draft.musicVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={draft.musicVolume}
                      onChange={(e) =>
                        updateDraft({ musicVolume: Number(e.target.value), muted: false })
                      }
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={onTestSound}
                    className="px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-semibold text-[#fbf7ef] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Test Sound Effect
                  </button>
                </div>
              </section>
            )}

            {/* C. Music */}
            {activeTab === 'music' && (
              <section className="space-y-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#fbf7ef]">Music</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Track selection and Play/Pause sync across everyone in your room; volume stays
                    local to your device.
                  </p>
                </div>

                {/* Now Selected Track Display & Transport Controls */}
                <div className="p-4 rounded-xl bg-[#120f24] border border-white/10 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#fbf7ef] truncate">
                        {activeTrack?.label ?? 'Track 1'}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {activeTrack?.filePath
                          ? musicState.autoplayBlocked
                            ? 'Paused by browser autoplay — click Play to sync'
                            : musicState.isPlaying
                              ? musicState.updatedByName
                                ? `Playing (synced · started by ${musicState.updatedByName})`
                                : 'Playing'
                              : 'Paused'
                          : 'Not uploaded yet'}
                      </div>
                    </div>
                    <span className="font-mono-code text-xs text-amber-200 tabular-nums shrink-0">
                      {musicState.currentTrackIndex + 1}/{musicState.tracks.length}
                    </span>
                  </div>

                  <div className="flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        onPrevTrack();
                        const prevIdx =
                          (musicState.currentTrackIndex - 1 + musicState.tracks.length) %
                          musicState.tracks.length;
                        updateDraft({ selectedTrackIndex: prevIdx });
                      }}
                      aria-label="Previous track"
                      className="w-10 h-10 rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#fbf7ef] cursor-pointer transition-colors"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={onToggleMusicPlay}
                      aria-label={musicState.isPlaying ? 'Pause music' : 'Play music'}
                      className="h-11 px-5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#19142c] text-xs font-display font-bold flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      {musicState.isPlaying ? (
                        <>
                          <Pause className="w-4 h-4" />
                          Pause
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" />
                          Play
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onNextTrack();
                        const nextIdx =
                          (musicState.currentTrackIndex + 1) % musicState.tracks.length;
                        updateDraft({ selectedTrackIndex: nextIdx });
                      }}
                      aria-label="Next track"
                      className="w-10 h-10 rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-[#fbf7ef] cursor-pointer transition-colors"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  </div>

                  {musicState.statusMessage && (
                    <p className="text-xs text-amber-200/90 text-center">
                      {musicState.statusMessage}
                    </p>
                  )}
                </div>

                {/* Music Volume */}
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-slate-200 font-medium">Music Volume</span>
                    <span className="font-mono-code text-amber-200 tabular-nums">
                      {Math.round(draft.musicVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draft.musicVolume}
                    onChange={(e) =>
                      updateDraft({ musicVolume: Number(e.target.value), muted: false })
                    }
                    className="w-full accent-amber-400 cursor-pointer"
                  />
                </div>

                {/* Track Selection (4 User-Provided Slots) */}
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-300">Track Selection</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {musicState.tracks.map((track) => {
                      const selected = track.index === musicState.currentTrackIndex;
                      return (
                        <button
                          key={track.index}
                          type="button"
                          onClick={() => {
                            onSelectTrack(track.index);
                            updateDraft({ selectedTrackIndex: track.index });
                          }}
                          className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                            selected
                              ? 'bg-amber-400/20 border-amber-300/50 text-amber-100'
                              : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          <span className="font-semibold truncate">{track.label}</span>
                          <span className="text-[11px] text-slate-400 shrink-0 ml-2">
                            {track.filePath ? 'Ready' : 'Pending file'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

            {/* D. Camera */}
            {activeTab === 'camera' && (
              <section className="space-y-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#fbf7ef]">Camera</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Drag around the dial or use the step buttons to tune camera rotation speed.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-[#120f24] border border-white/10 flex flex-col items-center">
                  <CircularSensitivityDial
                    value={draft.cameraSensitivity}
                    onChange={(next) => updateDraft({ cameraSensitivity: next })}
                  />
                </div>
              </section>
            )}

            {/* E. Graphics & Performance */}
            {activeTab === 'graphics' && (
              <section className="space-y-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#fbf7ef]">
                    Graphics &amp; Performance
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Adjust rendering resolution, shadows, particles, and draw distance.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {GRAPHICS_TIERS.map((tier) => {
                    const selected = draft.graphicsQuality === tier.id;
                    return (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => updateDraft({ graphicsQuality: tier.id })}
                        className={`py-2.5 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          selected
                            ? 'bg-amber-400 text-[#19142c]'
                            : 'bg-white/8 text-slate-200 hover:bg-white/15'
                        }`}
                      >
                        {tier.label}
                      </button>
                    );
                  })}
                </div>

                <div className="p-3.5 rounded-xl bg-[#120f24] border border-white/10 space-y-1">
                  <div className="text-xs font-semibold text-amber-200">
                    {selectedGraphicsTier.label} Quality
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {selectedGraphicsTier.summary}
                  </p>
                </div>
              </section>
            )}

            {/* F. Display */}
            {activeTab === 'display' && (
              <section className="space-y-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#fbf7ef]">Display</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Manage on-screen indicators and fullscreen viewing.
                  </p>
                </div>

                {/* Preserved Show On/Off Setting (Interaction Range Circle) */}
                <div className="p-3.5 rounded-xl bg-[#120f24] border border-white/10 space-y-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-[#fbf7ef]">
                        Show Range Circle
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Ground ring around your character for nearby player interaction
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft({ showInteractionRing: !draft.showInteractionRing })
                      }
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        draft.showInteractionRing
                          ? 'bg-amber-400 text-[#19142c]'
                          : 'bg-white/10 text-slate-300 hover:bg-white/15'
                      }`}
                    >
                      {draft.showInteractionRing ? 'On' : 'Off'}
                    </button>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-300 font-medium">
                        Player Interaction Radius
                      </span>
                      <span className="font-mono-code text-amber-200 tabular-nums">
                        {draft.interactionRadius.toFixed(1)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={MIN_INTERACT_RADIUS}
                      max={MAX_INTERACT_RADIUS}
                      step={0.1}
                      value={draft.interactionRadius}
                      onChange={(e) =>
                        updateDraft({ interactionRadius: Number(e.target.value) })
                      }
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Desktop On-Screen Joystick Show On/Off */}
                <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#120f24] border border-white/10">
                  <div>
                    <div className="text-xs font-semibold text-[#fbf7ef]">
                      Show On-Screen Joystick on Desktop
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Touch devices always show the virtual joystick automatically
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft({ showDesktopJoystick: !draft.showDesktopJoystick })
                    }
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      draft.showDesktopJoystick
                        ? 'bg-amber-400 text-[#19142c]'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    {draft.showDesktopJoystick ? 'On' : 'Off'}
                  </button>
                </div>

                {/* Fullscreen Support */}
                <div className="p-3.5 rounded-xl bg-[#120f24] border border-white/10 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-[#fbf7ef]">Fullscreen</div>
                      <div className="text-[11px] text-slate-400">
                        {fullscreenSupported
                          ? 'Expand Our Little World to fill your screen'
                          : 'Unavailable in this browser or embedded view'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleFullscreen}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        fullscreenSupported
                          ? 'bg-white/10 hover:bg-white/20 text-[#fbf7ef]'
                          : 'bg-white/5 text-slate-400'
                      }`}
                    >
                      {isFullscreen ? (
                        <>
                          <Minimize2 className="w-3.5 h-3.5 text-amber-300" />
                          Exit
                        </>
                      ) : (
                        <>
                          <Maximize2 className="w-3.5 h-3.5 text-amber-300" />
                          Enter
                        </>
                      )}
                    </button>
                  </div>
                  {fullscreenNote && (
                    <p className="text-xs text-amber-200/90">{fullscreenNote}</p>
                  )}
                </div>
              </section>
            )}

            {/* G. Controls */}
            {activeTab === 'controls' && (
              <section className="space-y-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#fbf7ef]">Controls</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Touch and keyboard controls available while exploring the world.
                  </p>
                </div>

                <div className="divide-y divide-white/10 rounded-xl bg-[#120f24] border border-white/10 px-4">
                  <div className="py-3 space-y-0.5">
                    <div className="text-xs font-semibold text-amber-200">Movement</div>
                    <p className="text-xs text-slate-300">
                      Drag the bottom-left joystick to walk; push to the outer edge to run. On
                      desktop, use W, A, S, D or Arrow keys and hold Shift to sprint.
                    </p>
                  </div>

                  <div className="py-3 space-y-0.5">
                    <div className="text-xs font-semibold text-amber-200">Jump</div>
                    <p className="text-xs text-slate-300">
                      Tap the Jump button (bottom-right) or press Space to jump. Also stands up
                      from seats or wakes up from a bed.
                    </p>
                  </div>

                  <div className="py-3 space-y-0.5">
                    <div className="text-xs font-semibold text-amber-200">Interact</div>
                    <p className="text-xs text-slate-300">
                      Tap Interact above Jump (or press E) near benches, beds, coffee counter,
                      Ferris wheel, lights, or fireworks. Approach a player to select Chat, Wave,
                      or High-Five.
                    </p>
                  </div>

                  <div className="py-3 space-y-0.5">
                    <div className="text-xs font-semibold text-amber-200">Camera</div>
                    <p className="text-xs text-slate-300">
                      Drag anywhere on the scene to rotate the camera. Pinch with two fingers or
                      use the scroll wheel to zoom.
                    </p>
                  </div>

                  <div className="py-3 space-y-0.5">
                    <div className="text-xs font-semibold text-amber-200">Emotes</div>
                    <p className="text-xs text-slate-300">
                      Tap Emotes to the left of Jump to choose Wave, Dance, or High-Five. On
                      desktop, press 1, 2, or 3.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* H. Account & Character */}
            {activeTab === 'account' && (
              <section className="space-y-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#fbf7ef]">
                    Account &amp; Character
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Your public display details shown to players in your room.
                  </p>
                </div>

                <div className="divide-y divide-white/10 rounded-xl bg-[#120f24] border border-white/10 px-4">
                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">Player Nickname</span>
                    <span className="text-sm font-semibold text-[#fbf7ef] truncate">
                      {profile.name.trim() || 'Not set'}
                    </span>
                  </div>

                  <div className="py-3 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-400">Selected Character</span>
                    <span className="text-sm font-semibold text-amber-200">
                      {profile.characterType === 'female' ? 'Female' : 'Male'}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-300">Switch Character</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onSwitchCharacter('male')}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        profile.characterType === 'male'
                          ? 'bg-amber-400 text-[#19142c]'
                          : 'bg-white/8 hover:bg-white/15 text-slate-200'
                      }`}
                    >
                      Male
                    </button>
                    <button
                      type="button"
                      onClick={() => onSwitchCharacter('female')}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        profile.characterType === 'female'
                          ? 'bg-pink-400 text-[#19142c]'
                          : 'bg-white/8 hover:bg-white/15 text-slate-200'
                      }`}
                    >
                      Female
                    </button>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>

        {/* Footer: Save Error (if any) + Cancel & Save & Close */}
        <div className="px-4 sm:px-5 py-3 border-t border-white/10 bg-[#120f24] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
          <div className="min-w-0">
            {saveError && (
              <p className="text-xs text-rose-300 font-medium" role="alert">
                {saveError}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-2 rounded-xl bg-white/8 hover:bg-white/15 text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveClick}
              className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#19142c] text-xs font-display font-bold transition-colors cursor-pointer whitespace-nowrap"
            >
              Save &amp; Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
