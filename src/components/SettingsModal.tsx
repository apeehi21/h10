import { Volume2, VolumeX, X } from 'lucide-react';
import type { GameSettings } from '../types/game.ts';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}

export function SettingsModal({ settings, onChange, onClose }: SettingsModalProps) {
  const update = (patch: Partial<GameSettings>) => {
    onChange({ ...settings, ...patch });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
      <div className="w-full max-w-md rounded-2xl bg-[#17142b] border border-amber-200/20 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <h2 className="font-display text-lg font-bold text-[#fbf7ef]">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-200 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Audio Mute */}
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-medium text-[#fbf7ef]">Sound &amp; Ambience</div>
              <div className="text-xs text-slate-400">Toggle all music and world effects</div>
            </div>
            <button
              type="button"
              onClick={() => update({ muted: !settings.muted })}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                settings.muted
                  ? 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
                  : 'bg-amber-400/20 text-amber-200 border border-amber-300/30'
              }`}
            >
              {settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              {settings.muted ? 'Muted' : 'Active'}
            </button>
          </div>

          {/* Music Volume */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-200 font-medium">Music Volume</span>
              <span className="font-mono-code text-amber-200">
                {Math.round(settings.musicVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.musicVolume}
              onChange={(e) => update({ musicVolume: Number(e.target.value), muted: false })}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          {/* SFX Volume */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-200 font-medium">Sound Effects</span>
              <span className="font-mono-code text-amber-200">
                {Math.round(settings.sfxVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfxVolume}
              onChange={(e) => update({ sfxVolume: Number(e.target.value), muted: false })}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          {/* Camera Sensitivity */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-200 font-medium">Camera Rotation Speed</span>
              <span className="font-mono-code text-amber-200">
                {settings.cameraSensitivity.toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.0}
              step={0.1}
              value={settings.cameraSensitivity}
              onChange={(e) => update({ cameraSensitivity: Number(e.target.value) })}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          {/* Graphics Quality */}
          <div>
            <span className="block text-xs font-medium text-slate-200 mb-2">
              Graphics Performance
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => update({ graphicsQuality: 'high' })}
                className={`py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  settings.graphicsQuality === 'high'
                    ? 'bg-amber-400 text-[#19142c]'
                    : 'bg-white/6 text-slate-200 hover:bg-white/12'
                }`}
              >
                High (Shadows + Fireflies)
              </button>
              <button
                type="button"
                onClick={() => update({ graphicsQuality: 'balanced' })}
                className={`py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  settings.graphicsQuality === 'balanced'
                    ? 'bg-amber-400 text-[#19142c]'
                    : 'bg-white/6 text-slate-200 hover:bg-white/12'
                }`}
              >
                Balanced (Mobile Saver)
              </button>
            </div>
          </div>

          {/* Desktop Virtual Joystick toggle */}
          <div className="flex items-center justify-between pt-1 border-t border-white/10">
            <div>
              <div className="text-xs font-medium text-slate-200">Show On-Screen Joystick on Desktop</div>
              <div className="text-[11px] text-slate-400">Always enabled automatically on touch devices</div>
            </div>
            <button
              type="button"
              onClick={() => update({ showDesktopJoystick: !settings.showDesktopJoystick })}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                settings.showDesktopJoystick
                  ? 'bg-amber-400 text-[#19142c]'
                  : 'bg-white/10 text-slate-300'
              }`}
            >
              {settings.showDesktopJoystick ? 'On' : 'Off'}
            </button>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-white/10 flex justify-end bg-[#120f24]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#19142c] text-xs font-semibold transition-colors cursor-pointer"
          >
            Save &amp; Close
          </button>
        </div>
      </div>
    </div>
  );
}
