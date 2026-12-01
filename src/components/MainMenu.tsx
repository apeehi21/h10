import { useState } from 'react';
import { DoorOpen, LogIn, LogOut, Plus } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  MAX_NICKNAME_LENGTH,
  type CharacterType,
} from '../../shared/protocol.ts';
import type { PlayerProfile } from '../types/game.ts';

interface MainMenuProps {
  profile: PlayerProfile;
  firebaseUser: User | null;
  authReady: boolean;
  authBusy: boolean;
  busy: boolean;
  errorMessage: string | null;
  onClearError: () => void;
  onSelectCharacter: (characterType: CharacterType) => void;
  onNicknameChange: (name: string) => void;
  onSignInGoogle: () => Promise<void>;
  onSignOutGoogle: () => Promise<void>;
  onCreateWorld: () => Promise<void>;
  onJoinWorld: (code: string) => Promise<void>;
}

export function MainMenu({
  profile,
  firebaseUser,
  authReady,
  authBusy,
  busy,
  errorMessage,
  onClearError,
  onSelectCharacter,
  onNicknameChange,
  onSignInGoogle,
  onSignOutGoogle,
  onCreateWorld,
  onJoinWorld,
}: MainMenuProps) {
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) return;
    await onJoinWorld(cleaned);
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-end md:justify-center p-4 sm:p-6 md:p-10 pointer-events-none">
      {/* Discreet top-right Firebase account toggle (keeps starting screen minimal) */}
      {authReady && (
        <div className="fixed top-4 right-4 pointer-events-auto">
          {firebaseUser ? (
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void onSignOutGoogle()}
              title="Sign Out"
              aria-label="Sign Out"
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#161329]/82 hover:bg-[#1f1b38] border border-white/15 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-amber-300" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void onSignInGoogle()}
              title="Sign in with Google"
              aria-label="Sign in with Google"
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#161329]/82 hover:bg-[#1f1b38] border border-amber-300/25 text-xs font-medium text-amber-200 transition-colors cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{authBusy ? '...' : 'Sign In'}</span>
            </button>
          )}
        </div>
      )}

      {/* Minimal Left-Anchored Menu Card leaving right/top viewport open for live 3D Character Preview */}
      <div className="pointer-events-auto w-full max-w-[340px] mx-auto md:mx-0 md:ml-4 rounded-3xl bg-[#151228]/88 border border-amber-200/20 p-5 sm:p-6 shadow-2xl space-y-4">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#fbf7ef] text-center md:text-left leading-tight">
          OUR LITTLE WORLD
        </h1>

        {/* Direct Male / Female Character Selector */}
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Character model">
          <button
            type="button"
            role="radio"
            aria-checked={profile.characterType === 'male'}
            onClick={() => {
              onClearError();
              onSelectCharacter('male');
            }}
            className={`py-2.5 px-3 rounded-xl border text-sm font-display font-bold transition-colors cursor-pointer ${
              profile.characterType === 'male'
                ? 'bg-amber-400 border-amber-200 text-[#19142c]'
                : 'bg-[#0e0c1d]/90 hover:bg-white/10 border-white/15 text-slate-200'
            }`}
          >
            Male
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={profile.characterType === 'female'}
            onClick={() => {
              onClearError();
              onSelectCharacter('female');
            }}
            className={`py-2.5 px-3 rounded-xl border text-sm font-display font-bold transition-colors cursor-pointer ${
              profile.characterType === 'female'
                ? 'bg-pink-400 border-pink-200 text-[#19142c]'
                : 'bg-[#0e0c1d]/90 hover:bg-white/10 border-white/15 text-slate-200'
            }`}
          >
            Female
          </button>
        </div>

        {/* Nickname Input directly below character selector */}
        <div>
          <label htmlFor="nickname-input" className="sr-only">
            Nickname
          </label>
          <input
            id="nickname-input"
            type="text"
            maxLength={MAX_NICKNAME_LENGTH}
            value={profile.name}
            onChange={(e) => {
              onClearError();
              onNicknameChange(e.target.value);
            }}
            placeholder="Nickname"
            autoComplete="nickname"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#0e0c1d]/95 border border-white/15 text-sm font-medium text-[#fbf7ef] placeholder:text-slate-500 focus:outline-none focus:border-amber-300/70"
          />
        </div>

        {errorMessage && (
          <div className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400/35 text-xs text-rose-100">
            {errorMessage}
          </div>
        )}

        {/* Create World / Join World Actions */}
        {joinOpen ? (
          <form onSubmit={handleJoinSubmit} className="space-y-2.5">
            <input
              id="room-code-input"
              type="text"
              inputMode="numeric"
              autoFocus
              maxLength={6}
              value={joinCode}
              onChange={(e) => {
                onClearError();
                setJoinCode(e.target.value.replace(/\D/g, '').slice(0, 6));
              }}
              placeholder="6-Digit Code"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0e0c1d]/95 border border-white/15 font-mono-code text-xl text-center tracking-[0.24em] text-amber-200 placeholder:text-slate-500 placeholder:text-sm placeholder:tracking-normal focus:outline-none focus:border-amber-300/70"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={busy || joinCode.length !== 6}
                className="flex-1 py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-[#19142c] font-display font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <DoorOpen className="w-4 h-4" />
                <span>{busy ? 'Joining...' : 'Join World'}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  onClearError();
                  setJoinOpen(false);
                }}
                className="py-3 px-3.5 rounded-xl bg-white/8 hover:bg-white/15 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                Back
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onCreateWorld()}
              className="w-full py-3 px-5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-[#19142c] font-display font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{busy ? 'Creating...' : 'Create World'}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onClearError();
                setJoinOpen(true);
              }}
              className="w-full py-3 px-5 rounded-xl bg-white/10 hover:bg-white/16 border border-white/15 text-[#fbf7ef] font-display font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <DoorOpen className="w-4 h-4 text-amber-300" />
              <span>Join World</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
