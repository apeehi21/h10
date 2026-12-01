import { useState } from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import {
  PRESET_APPEARANCES,
  sanitizePlayerName,
  type CharacterAppearance,
  type FacialExpression,
  type HairStyle,
  type OutfitStyle,
} from '../../shared/protocol.ts';
import type { PlayerProfile } from '../types/game.ts';

interface CharacterCustomizerProps {
  profile: PlayerProfile;
  onChange: (nextProfile: PlayerProfile) => void;
  onClose: () => void;
}

const SKIN_TONES = ['#fce0c8', '#f1c29b', '#e3ac82', '#c88c62', '#9d6644', '#6f452d'];
const HAIR_COLORS = ['#1b1a24', '#3d281f', '#6b4228', '#c88b45', '#8c3b56', '#354b7a'];
const PRIMARY_COLORS = ['#f2be35', '#e46ba4', '#48a898', '#6681e8', '#e06d53', '#8b6ce8'];
const ACCENT_COLORS = ['#fbf7ef', '#fce7f3', '#fef08a', '#dbeafe', '#33293f', '#f4d3b0'];

const HAIR_OPTIONS: Array<{ id: HairStyle; label: string }> = [
  { id: 'parted', label: 'Classic Part' },
  { id: 'braid', label: 'Long Braid' },
  { id: 'bob', label: 'Cozy Bob' },
  { id: 'buns', label: 'Twin Buns' },
];

const OUTFIT_OPTIONS: Array<{ id: OutfitStyle; label: string }> = [
  { id: 'festive_tunic', label: 'Festive Vest' },
  { id: 'polka_dress', label: 'Polka Dress' },
  { id: 'cozy_sweater', label: 'Cozy Sweater' },
  { id: 'coastal_shirt', label: 'Coastal Tunic' },
];

const EXPRESSION_OPTIONS: Array<{ id: FacialExpression; label: string }> = [
  { id: 'smile', label: 'Smile' },
  { id: 'happy', label: 'Joyful' },
  { id: 'wink', label: 'Wink' },
  { id: 'blush', label: 'Blush' },
  { id: 'surprised', label: 'Awed' },
];

export function CharacterCustomizer({
  profile,
  onChange,
  onClose,
}: CharacterCustomizerProps) {
  const [nameInput, setNameInput] = useState(profile.name);

  const updateAppearance = (patch: Partial<CharacterAppearance>) => {
    onChange({
      ...profile,
      name: sanitizePlayerName(nameInput),
      appearance: { ...profile.appearance, ...patch },
      updatedAt: Date.now(),
    });
  };

  const handleNameChange = (val: string) => {
    setNameInput(val);
    const trimmed = val.trim();
    if (trimmed.length > 0) {
      onChange({
        ...profile,
        name: sanitizePlayerName(val),
        updatedAt: Date.now(),
      });
    }
  };

  const applyPreset = (preset: CharacterAppearance) => {
    onChange({
      ...profile,
      name: sanitizePlayerName(nameInput),
      appearance: { ...preset },
      updatedAt: Date.now(),
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-end p-4 md:p-6 pointer-events-none">
      <div className="pointer-events-auto w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl bg-[#17142b]/95 border border-amber-200/20 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-lg font-bold text-[#fbf7ef]">
              Customize Character
            </h2>
            <p className="text-xs text-slate-300/80">
              Updates sync live with everyone in your room
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close character customizer"
            className="w-10 h-10 rounded-xl bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-200 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto world-scroll space-y-5">
          {/* Display Name */}
          <div>
            <label className="block text-xs font-medium text-amber-200/90 mb-1.5">
              Character Name
            </label>
            <input
              type="text"
              value={nameInput}
              maxLength={20}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="Enter your name"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0f0d1f] border border-white/15 text-sm text-[#fbf7ef] focus:outline-none focus:border-amber-300/70"
            />
          </div>

          {/* Quick Presets */}
          <div>
            <span className="block text-xs font-medium text-amber-200/90 mb-2">
              Quick Styles
            </span>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(PRESET_APPEARANCES).map(([key, preset]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyPreset(preset)}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/12 border border-white/10 text-left transition-colors cursor-pointer"
                >
                  <span
                    className="w-5 h-5 rounded-full shrink-0 border border-white/30"
                    style={{ backgroundColor: preset.primaryColor }}
                  />
                  <span className="text-xs font-medium text-slate-100 capitalize truncate">
                    {key.replace(/([A-Z])/g, ' $1')}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Hairstyle */}
          <div>
            <span className="block text-xs font-medium text-amber-200/90 mb-2">
              Hairstyle
            </span>
            <div className="grid grid-cols-2 gap-2">
              {HAIR_OPTIONS.map((opt) => {
                const active = profile.appearance.hairStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAppearance({ hairStyle: opt.id })}
                    className={`px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-400 text-[#19142c]'
                        : 'bg-white/6 text-slate-200 hover:bg-white/12'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Outfit */}
          <div>
            <span className="block text-xs font-medium text-amber-200/90 mb-2">
              Outfit
            </span>
            <div className="grid grid-cols-2 gap-2">
              {OUTFIT_OPTIONS.map((opt) => {
                const active = profile.appearance.outfitStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAppearance({ outfitStyle: opt.id })}
                    className={`px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-400 text-[#19142c]'
                        : 'bg-white/6 text-slate-200 hover:bg-white/12'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Expression */}
          <div>
            <span className="block text-xs font-medium text-amber-200/90 mb-2">
              Expression
            </span>
            <div className="flex flex-wrap gap-1.5">
              {EXPRESSION_OPTIONS.map((opt) => {
                const active = profile.appearance.expression === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAppearance({ expression: opt.id })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-400 text-[#19142c]'
                        : 'bg-white/6 text-slate-200 hover:bg-white/12'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Color Swatches */}
          <div className="space-y-3">
            <SwatchRow
              label="Skin Tone"
              colors={SKIN_TONES}
              selected={profile.appearance.skinTone}
              onSelect={(c) => updateAppearance({ skinTone: c })}
            />
            <SwatchRow
              label="Hair Color"
              colors={HAIR_COLORS}
              selected={profile.appearance.hairColor}
              onSelect={(c) => updateAppearance({ hairColor: c })}
            />
            <SwatchRow
              label="Outfit Color"
              colors={PRIMARY_COLORS}
              selected={profile.appearance.primaryColor}
              onSelect={(c) => updateAppearance({ primaryColor: c })}
            />
            <SwatchRow
              label="Accent Color"
              colors={ACCENT_COLORS}
              selected={profile.appearance.accentColor}
              onSelect={(c) => updateAppearance({ accentColor: c })}
            />
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-between bg-[#120f24]">
          <span className="text-xs text-slate-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            Procedural chibi rig active
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#19142c] text-xs font-semibold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

function SwatchRow({
  label,
  colors,
  selected,
  onSelect,
}: {
  label: string;
  colors: string[];
  selected: string;
  onSelect: (color: string) => void;
}) {
  return (
    <div>
      <span className="block text-xs font-medium text-amber-200/90 mb-1.5">{label}</span>
      <div className="flex items-center gap-2">
        {colors.map((c) => {
          const active = selected.toLowerCase() === c.toLowerCase();
          return (
            <button
              key={c}
              type="button"
              onClick={() => onSelect(c)}
              aria-label={`${label} ${c}`}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform cursor-pointer border-2 ${
                active ? 'border-amber-300 scale-110' : 'border-white/20 hover:scale-105'
              }`}
              style={{ backgroundColor: c }}
            >
              {active && <Check className="w-4 h-4 text-[#161227] drop-shadow" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
