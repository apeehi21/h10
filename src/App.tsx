import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  getCanonicalAppearance,
  MAX_ROOM_CHAT_MESSAGES,
  sanitizePlayerName,
  validateNickname,
  type CharacterType,
} from '../shared/protocol.ts';
import { GameHUD } from './components/GameHUD.tsx';
import { MainMenu } from './components/MainMenu.tsx';
import { MobileOrientationGuard } from './components/MobileOrientationGuard.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { WorldEngine } from './game/WorldEngine.ts';
import {
  auth,
  signInWithGoogle,
  signOutFirebase,
} from './services/firebase.ts';
import {
  loadFirestoreProfile,
  saveFirestoreProfile,
} from './services/firebaseBackend.ts';
import {
  createPrivateRoom,
  NetworkClient,
  validateRoomCode,
} from './services/networkClient.ts';
import {
  loadLocalProfile,
  loadSettings,
  saveLocalProfile,
  saveSettings,
  type SaveSettingsResult,
} from './services/profileService.ts';
import {
  LOCATION_LABELS,
  MUSIC_TRACK_SLOTS,
  type AppScreen,
  type GameSettings,
  type HudSnapshot,
  type MusicPlayerState,
  type PlayerProfile,
  type RoomSessionInfo,
  type WorldNotice,
} from './types/game.ts';

const INITIAL_HUD: HudSnapshot = {
  locationId: 'courtyard',
  locationName: LOCATION_LABELS.courtyard,
  nearbyInteraction: null,
  nearbyPlayers: [],
  isSitting: false,
  isSleeping: false,
  activeSeatId: null,
  isRiding: false,
  isPhotoMode: false,
  isWaving: false,
  holdingItem: null,
  localPos: { x: 0, y: 0, z: 3.5 },
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WorldEngine | null>(null);
  const netRef = useRef<NetworkClient | null>(null);

  // Synchronous re-entrancy + generation lock preventing duplicate Create/Join room submissions,
  // aborted-request races, and stale state after navigating Back.
  const roomActionInFlightRef = useRef(false);
  const roomOpIdRef = useRef(0);
  const roomAbortRef = useRef<AbortController | null>(null);
  const pushedWorldHistoryRef = useRef(false);
  const ignoringPopstateRef = useRef(false);

  const [screen, setScreen] = useState<AppScreen>('menu');
  const [profile, setProfile] = useState<PlayerProfile>(() => loadLocalProfile());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [menuError, setMenuError] = useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [notices, setNotices] = useState<WorldNotice[]>([]);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [session, setSession] = useState<RoomSessionInfo | null>(null);
  const [musicState, setMusicState] = useState<MusicPlayerState>(() => ({
    currentTrackIndex: settings.selectedTrackIndex ?? 0,
    isPlaying: false,
    tracks: MUSIC_TRACK_SLOTS,
    statusMessage: null,
    autoplayBlocked: false,
    updatedByName: null,
  }));

  const screenRef = useRef<AppScreen>(screen);
  screenRef.current = screen;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const sessionRef = useRef<RoomSessionInfo | null>(session);
  sessionRef.current = session;
  const selectedPlayerIdRef = useRef<string | null>(selectedPlayerId);
  selectedPlayerIdRef.current = selectedPlayerId;
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;

  const pushNotice = useCallback((text: string, tone: WorldNotice['tone'] = 'info') => {
    const id = `n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setNotices((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setNotices((prev) => prev.filter((item) => item.id !== id));
    }, 4000);
  }, []);

  // Automatically clear proximity target (and contextual chat) if targeted player moves out of range
  // or disconnects / leaves the active room session.
  useEffect(() => {
    if (screen !== 'world' || !selectedPlayerId) return;
    const stillInRange = hud.nearbyPlayers.some((p) => p.id === selectedPlayerId);
    const activePlayer = session?.players.find((p) => p.id === selectedPlayerId);
    const isConnectedSession = Boolean(activePlayer && activePlayer.connected);
    if (!stillInRange || !isConnectedSession) {
      setSelectedPlayerId(null);
      setChatOpen(false);
      netRef.current?.sendPlayerInteractState(null, 'none');
    }
  }, [screen, selectedPlayerId, hud.nearbyPlayers, session?.players]);

  const resetToMenuState = useCallback(
    (options?: {
      errorMessage?: string | null;
      leaveNetwork?: boolean;
      popHistory?: boolean;
    }) => {
      roomOpIdRef.current += 1;
      if (roomAbortRef.current) {
        roomAbortRef.current.abort();
        roomAbortRef.current = null;
      }
      roomActionInFlightRef.current = false;

      if (options?.leaveNetwork) {
        netRef.current?.leaveRoom();
      }
      engineRef.current?.audio.resetRoomMusicOnLeave();
      engineRef.current?.exitToMenu(profileRef.current);

      setScreen('menu');
      setSession(null);
      setSelectedPlayerId(null);
      setChatOpen(false);
      setSettingsOpen(false);
      setBusy(false);
      setBusyLabel(null);
      setHud(INITIAL_HUD);
      if (options?.errorMessage !== undefined) {
        setMenuError(options.errorMessage);
      }

      if (options?.popHistory && pushedWorldHistoryRef.current) {
        pushedWorldHistoryRef.current = false;
        if (window.history.state?.olwScreen === 'world') {
          ignoringPopstateRef.current = true;
          window.history.back();
        }
      }
    },
    [],
  );

  // Consistent browser / Android Back navigation: pressing Back while in-world or connecting
  // leaves the room cleanly and resets all room state with zero stale transitions.
  useEffect(() => {
    const onPopState = () => {
      if (ignoringPopstateRef.current) {
        ignoringPopstateRef.current = false;
        return;
      }
      if (screenRef.current === 'world' || roomActionInFlightRef.current) {
        pushedWorldHistoryRef.current = false;
        resetToMenuState({ errorMessage: null, leaveNetwork: true, popHistory: false });
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [resetToMenuState]);

  // Listen to Firebase Auth state and sync persistent Firestore player profile ONLY
  // (temporary rooms and room chat are never written to Firestore)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (user && user.emailVerified) {
        void (async () => {
          try {
            const remote = await loadFirestoreProfile(user.uid);
            if (remote) {
              setProfile(remote);
              saveLocalProfile(remote);
              engineRef.current?.updateMenuPreview(remote.name, remote.appearance);
            } else {
              const fallbackName = sanitizePlayerName(
                profileRef.current.name || user.displayName || '',
              );
              const seeded: PlayerProfile = {
                ...profileRef.current,
                profileId: user.uid,
                name: fallbackName,
                updatedAt: Date.now(),
              };
              setProfile(seeded);
              saveLocalProfile(seeded);
              engineRef.current?.updateMenuPreview(seeded.name, seeded.appearance);
              await saveFirestoreProfile(user.uid, seeded);
            }
          } catch (err) {
            if (import.meta.env.DEV) {
              console.error('Failed to sync Firebase profile:', err);
            }
          }
        })();
      }
    });
    return () => unsub();
  }, []);

  // Mount Three.js WorldEngine and real-time WebSocket NetworkClient once
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const net = new NetworkClient({
      onJoined: ({ playerId, snapshot, chatHistory }) => {
        roomActionInFlightRef.current = false;
        roomAbortRef.current = null;
        setBusy(false);
        setBusyLabel(null);
        setMenuError(null);
        setSelectedPlayerId(null);
        setChatOpen(false);

        const me = snapshot.players.find((p) => p.id === playerId);
        const localPublicId = me?.publicId ?? '';

        const wasMenu = screenRef.current !== 'world';
        setScreen('world');
        setSession({
          roomCode: snapshot.roomCode,
          playerId,
          localPublicId,
          hostId: snapshot.hostId,
          maxPlayers: snapshot.maxPlayers,
          players: snapshot.players,
          chatMessages: chatHistory.slice(-MAX_ROOM_CHAT_MESSAGES),
          connectionState: 'connected',
          latencyMs: null,
        });

        // Push exactly one history state per room entry so Back returns cleanly to menu
        if (wasMenu && !pushedWorldHistoryRef.current) {
          try {
            window.history.pushState(
              { olwScreen: 'world', roomCode: snapshot.roomCode },
              '',
            );
            pushedWorldHistoryRef.current = true;
          } catch {
            // ignore in sandboxed iframes if history push is restricted
          }
        }

        engineRef.current?.enterWorld(playerId, snapshot);
        if (snapshot.music && engineRef.current) {
          setMusicState(
            engineRef.current.audio.applyRoomMusicState(snapshot.music, snapshot.serverTime),
          );
        }
        pushNotice(`Joined Room ${snapshot.roomCode}`, 'warm');
      },
      onState: (snapshot) => {
        engineRef.current?.syncRoomSnapshot(snapshot, false);
        setSession((prev) => {
          if (!prev) return prev;
          const me = snapshot.players.find((p) => p.id === prev.playerId);
          return {
            ...prev,
            localPublicId: me?.publicId ?? prev.localPublicId,
            hostId: snapshot.hostId,
            players: snapshot.players,
          };
        });
      },
      onPlayerJoined: (player) => {
        setSession((prev) => {
          if (!prev) return prev;
          const exists = prev.players.some((p) => p.id === player.id);
          const nextPlayers = exists
            ? prev.players.map((p) => (p.id === player.id ? player : p))
            : [...prev.players, player];
          return { ...prev, players: nextPlayers };
        });
        pushNotice(`${player.name} entered the world`, 'warm');
      },
      onPlayerLeft: ({ playerId, playerName, permanent }) => {
        setSession((prev) => {
          if (!prev) return prev;
          const nextPlayers = permanent
            ? prev.players.filter((p) => p.id !== playerId)
            : prev.players.map((p) => (p.id === playerId ? { ...p, connected: false } : p));
          return { ...prev, players: nextPlayers };
        });
        pushNotice(
          permanent
            ? `${playerName} left the room`
            : `${playerName} disconnected (waiting to reconnect)`,
          'info',
        );
      },
      onWorldEvent: (event) => {
        engineRef.current?.handleWorldEvent(event);
        if (event.kind === 'fireworks') {
          pushNotice(`${event.triggeredByName} lit the night sky with fireworks!`, 'warm');
        } else if (event.kind === 'coffee_served') {
          pushNotice(`${event.triggeredByName} ordered a warm latte`, 'info');
        } else if (event.kind === 'highfive_spark') {
          pushNotice(`${event.triggeredByName} shared a high-five!`, 'warm');
        }
      },
      onChatMessage: ({ message, chatHistory }) => {
        engineRef.current?.showPlayerChatBubble(message.playerId, message.text);
        setSession((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            chatMessages: chatHistory.slice(-MAX_ROOM_CHAT_MESSAGES),
          };
        });
      },
      onMusicState: (music, serverTime) => {
        if (engineRef.current) {
          setMusicState(engineRef.current.audio.applyRoomMusicState(music, serverTime));
        }
      },
      onRoomClosed: (reason) => {
        resetToMenuState({ errorMessage: reason, leaveNetwork: false, popHistory: true });
      },
      onError: (code, message) => {
        roomActionInFlightRef.current = false;
        roomAbortRef.current = null;
        setBusy(false);
        setBusyLabel(null);
        if (code === 'OBJECT_OCCUPIED') {
          engineRef.current?.rollbackOptimisticSeat();
          pushNotice(message, 'error');
          return;
        }
        if (
          code === 'ROOM_FULL' ||
          code === 'ROOM_NOT_FOUND' ||
          code === 'INVALID_CODE' ||
          code === 'INVALID_NICKNAME' ||
          code === 'DISCONNECTED'
        ) {
          resetToMenuState({ errorMessage: message, leaveNetwork: false, popHistory: true });
        } else {
          pushNotice(message, 'error');
        }
      },
      onConnectionChange: (connectionState) => {
        setSession((prev) => (prev ? { ...prev, connectionState } : prev));
      },
      onLatency: (latencyMs) => {
        setSession((prev) => (prev ? { ...prev, latencyMs } : prev));
      },
    });
    netRef.current = net;

    const engine = new WorldEngine(
      mountEl,
      settings,
      profileRef.current,
      {
        onHudUpdate: (nextHud) => setHud(nextHud),
        onEmitMove: (x, y, z, rotY, anim, upperEmote) =>
          net.sendMove(x, y, z, rotY, anim, upperEmote),
        onRequestInteract: (objectId, action, seatPos, standPos) =>
          net.sendInteract(objectId, action, seatPos, standPos),
        onRequestEmote: (emote, expression) => net.sendEmote(emote, expression),
      },
    );
    engineRef.current = engine;
    engine.audio.setOnMusicStateChange((nextMusicState) => {
      setMusicState(nextMusicState);
    });
    setMusicState(engine.audio.getMusicPlayerState());

    const handlePageHide = () => {
      net.leaveRoom();
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      if (roomAbortRef.current) {
        roomAbortRef.current.abort();
        roomAbortRef.current = null;
      }
      net.leaveRoom();
      engine.dispose();
      netRef.current = null;
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSignInGoogle = async () => {
    engineRef.current?.audio.unlock();
    setAuthBusy(true);
    setMenuError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setMenuError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOutGoogle = async () => {
    setAuthBusy(true);
    try {
      await signOutFirebase();
    } catch {
      // ignore
    } finally {
      setAuthBusy(false);
    }
  };

  const persistProfile = (next: PlayerProfile, playWavePreview = false) => {
    setProfile(next);
    saveLocalProfile(next);
    engineRef.current?.updateMenuPreview(next.name, next.appearance, playWavePreview);
    if (firebaseUser && firebaseUser.emailVerified) {
      void saveFirestoreProfile(firebaseUser.uid, next).catch((err) => {
        if (import.meta.env.DEV) {
          console.error('Profile sync failed:', err);
        }
      });
    }
    if (screen === 'world') {
      const nick = validateNickname(next.name);
      if (nick.valid) {
        netRef.current?.sendProfileUpdate(nick.cleaned, next.characterType);
      }
    }
  };

  const handleSelectCharacter = (characterType: CharacterType) => {
    engineRef.current?.audio.unlock();
    engineRef.current?.audio.playClick();
    const next: PlayerProfile = {
      ...profile,
      characterType,
      appearance: getCanonicalAppearance(characterType),
      updatedAt: Date.now(),
    };
    persistProfile(next, screen === 'menu');
  };

  const handleNicknameChange = (rawName: string) => {
    const next: PlayerProfile = {
      ...profile,
      name: rawName.slice(0, 16),
      updatedAt: Date.now(),
    };
    setProfile(next);
    saveLocalProfile(next);
    engineRef.current?.updateMenuPreview(sanitizePlayerName(rawName), next.appearance, false);
  };

  const handleSettingsPreview = useCallback((draft: GameSettings) => {
    engineRef.current?.applySettings(draft);
    if (engineRef.current) {
      setMusicState(engineRef.current.audio.getMusicPlayerState());
    }
  }, []);

  const handleSaveSettingsAndClose = useCallback(
    (draft: GameSettings): SaveSettingsResult => {
      const result = saveSettings(draft);
      if (!result.ok) {
        return result;
      }
      setSettings(draft);
      engineRef.current?.applySettings(draft);
      if (engineRef.current) {
        setMusicState(engineRef.current.audio.getMusicPlayerState());
      }
      setSettingsOpen(false);
      pushNotice('Settings saved', 'info');
      return result;
    },
    [pushNotice],
  );

  const handleCancelSettings = useCallback(() => {
    engineRef.current?.applySettings(settings);
    if (engineRef.current) {
      setMusicState(engineRef.current.audio.getMusicPlayerState());
    }
    setSettingsOpen(false);
  }, [settings]);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.audio.unlock();
    const next: GameSettings = { ...settings, muted: !settings.muted };
    const result = saveSettings(next);
    setSettings(next);
    engineRef.current?.applySettings(next);
    if (!result.ok) {
      pushNotice(result.error ?? 'Could not save audio preference.', 'error');
    }
  }, [settings, pushNotice]);

  const handleSelectTrack = useCallback((index: number) => {
    engineRef.current?.audio.unlock();
    if (screenRef.current === 'world' && netRef.current) {
      netRef.current.sendMusicControl('select', index);
      return;
    }
    if (engineRef.current) {
      setMusicState(engineRef.current.audio.selectTrack(index));
    }
  }, []);

  const handlePrevTrack = useCallback(() => {
    engineRef.current?.audio.unlock();
    if (screenRef.current === 'world' && netRef.current) {
      netRef.current.sendMusicControl('prev');
      return;
    }
    if (engineRef.current) {
      setMusicState(engineRef.current.audio.prevTrack());
    }
  }, []);

  const handleNextTrack = useCallback(() => {
    engineRef.current?.audio.unlock();
    if (screenRef.current === 'world' && netRef.current) {
      netRef.current.sendMusicControl('next');
      return;
    }
    if (engineRef.current) {
      setMusicState(engineRef.current.audio.nextTrack());
    }
  }, []);

  const handleToggleMusicPlay = useCallback(() => {
    engineRef.current?.audio.unlock();
    const current = engineRef.current?.audio.getMusicPlayerState();
    if (current?.autoplayBlocked && engineRef.current) {
      setMusicState(engineRef.current.audio.resumeBlockedPlayback());
      return;
    }
    if (screenRef.current === 'world' && netRef.current) {
      netRef.current.sendMusicControl(current?.isPlaying ? 'pause' : 'play');
      return;
    }
    if (engineRef.current) {
      setMusicState(engineRef.current.audio.toggleMusicPlayback());
    }
  }, []);

  const handleResumeBlockedMusic = useCallback(() => {
    if (engineRef.current) {
      setMusicState(engineRef.current.audio.resumeBlockedPlayback());
    }
  }, []);

  const handleTestSound = useCallback(() => {
    engineRef.current?.audio.unlock();
    engineRef.current?.audio.playInteract();
  }, []);

  const validateAndPersistBeforeEnter = (): string | null => {
    const check = validateNickname(profile.name);
    if (!check.valid) {
      setMenuError(check.error ?? 'Enter a valid nickname (2–16 characters).');
      return null;
    }
    const cleanProfile: PlayerProfile = {
      ...profile,
      name: check.cleaned,
      appearance: getCanonicalAppearance(profile.characterType),
      updatedAt: Date.now(),
    };
    setProfile(cleanProfile);
    saveLocalProfile(cleanProfile);
    if (firebaseUser && firebaseUser.emailVerified) {
      void saveFirestoreProfile(firebaseUser.uid, cleanProfile).catch(() => {});
    }
    return check.cleaned;
  };

  const handleCreateWorld = async () => {
    // Synchronous guard stops rapid double-clicks / touch bounces or duplicate entries while in-world
    if (roomActionInFlightRef.current || screenRef.current === 'world') return;

    engineRef.current?.audio.unlock();
    engineRef.current?.audio.playClick();
    const cleanName = validateAndPersistBeforeEnter();
    if (!cleanName) return;

    roomActionInFlightRef.current = true;
    const opId = ++roomOpIdRef.current;
    if (roomAbortRef.current) roomAbortRef.current.abort();
    const controller = new AbortController();
    roomAbortRef.current = controller;

    setBusy(true);
    setBusyLabel('Creating...');
    setMenuError(null);

    try {
      const res = await createPrivateRoom(controller.signal);
      // Discard stale result if user navigated back or entered another room mid-request
      if (opId !== roomOpIdRef.current || (screenRef.current as AppScreen) === 'world') return;
      setBusyLabel('Entering...');
      netRef.current?.connect(res.roomCode, cleanName, profileRef.current.characterType);
    } catch (err) {
      if (opId !== roomOpIdRef.current) return;
      roomActionInFlightRef.current = false;
      roomAbortRef.current = null;
      if (err instanceof DOMException && err.name === 'AbortError') {
        setBusy(false);
        setBusyLabel(null);
        return;
      }
      setMenuError(err instanceof Error ? err.message : 'Unable to create world.');
      setBusy(false);
      setBusyLabel(null);
    }
  };

  const handleJoinWorld = async (code: string) => {
    if (roomActionInFlightRef.current || screenRef.current === 'world') return;

    engineRef.current?.audio.unlock();
    engineRef.current?.audio.playClick();
    const cleanName = validateAndPersistBeforeEnter();
    if (!cleanName) return;

    roomActionInFlightRef.current = true;
    const opId = ++roomOpIdRef.current;
    if (roomAbortRef.current) roomAbortRef.current.abort();
    const controller = new AbortController();
    roomAbortRef.current = controller;

    setBusy(true);
    setBusyLabel('Checking...');
    setMenuError(null);

    try {
      const check = await validateRoomCode(code, controller.signal);
      if (opId !== roomOpIdRef.current || (screenRef.current as AppScreen) === 'world') return;
      if (!check.valid) {
        roomActionInFlightRef.current = false;
        roomAbortRef.current = null;
        setMenuError(check.message ?? 'Could not join that room.');
        setBusy(false);
        setBusyLabel(null);
        return;
      }
      setBusyLabel('Joining...');
      netRef.current?.connect(code, cleanName, profileRef.current.characterType);
    } catch (err) {
      if (opId !== roomOpIdRef.current) return;
      roomActionInFlightRef.current = false;
      roomAbortRef.current = null;
      if (err instanceof DOMException && err.name === 'AbortError') {
        setBusy(false);
        setBusyLabel(null);
        return;
      }
      setMenuError('Unable to reach the multiplayer server.');
      setBusy(false);
      setBusyLabel(null);
    }
  };

  const handleSelectNearbyPlayer = (playerId: string | null) => {
    if (playerId === null) {
      setSelectedPlayerId(null);
      setChatOpen(false);
      netRef.current?.sendPlayerInteractState(null, 'none');
      return;
    }
    // Verify player is strictly inside current interaction radius AND has a live connected session
    const inRange = hud.nearbyPlayers.some((p) => p.id === playerId);
    const activePlayer = sessionRef.current?.players.find((p) => p.id === playerId);
    if (!inRange || !activePlayer || !activePlayer.connected) {
      setSelectedPlayerId(null);
      setChatOpen(false);
      netRef.current?.sendPlayerInteractState(null, 'none');
      return;
    }
    setSelectedPlayerId(playerId);
    netRef.current?.sendPlayerInteractState(playerId, chatOpenRef.current ? 'chatting' : 'targeted');
  };

  const handleOpenProximityChat = () => {
    const targetId = selectedPlayerIdRef.current;
    if (!targetId) return;
    const activePlayer = sessionRef.current?.players.find((p) => p.id === targetId);
    const inRange = hud.nearbyPlayers.some((p) => p.id === targetId);
    if (!activePlayer || !activePlayer.connected || !inRange) {
      setSelectedPlayerId(null);
      setChatOpen(false);
      netRef.current?.sendPlayerInteractState(null, 'none');
      return;
    }
    setChatOpen(true);
    netRef.current?.sendPlayerInteractState(targetId, 'chatting');
  };

  const handleCloseChat = () => {
    setChatOpen(false);
    if (selectedPlayerIdRef.current) {
      netRef.current?.sendPlayerInteractState(selectedPlayerIdRef.current, 'targeted');
    } else {
      netRef.current?.sendPlayerInteractState(null, 'none');
    }
  };

  const handleSendChat = (text: string) => {
    if (!chatOpenRef.current || !selectedPlayerIdRef.current) return;
    netRef.current?.sendChat(text);
  };

  const handleLeaveRoom = () => {
    resetToMenuState({ errorMessage: null, leaveNetwork: true, popHistory: true });
  };

  const handleCloseRoom = () => {
    const activeSession = sessionRef.current;
    if (!activeSession) return;
    netRef.current?.sendCloseRoom();
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#121024]">
      {/* Dedicated WebGL canvas mount container (never torn down by React HUD updates) */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {screen === 'menu' && (
        <MainMenu
          profile={profile}
          firebaseUser={firebaseUser}
          authReady={authReady}
          authBusy={authBusy}
          busy={busy}
          busyLabel={busyLabel}
          errorMessage={menuError}
          onClearError={() => setMenuError(null)}
          onSelectCharacter={handleSelectCharacter}
          onNicknameChange={handleNicknameChange}
          onSignInGoogle={handleSignInGoogle}
          onSignOutGoogle={handleSignOutGoogle}
          onCreateWorld={handleCreateWorld}
          onJoinWorld={handleJoinWorld}
        />
      )}

      {screen === 'world' && session && (
        <GameHUD
          session={session}
          hud={hud}
          settings={settings}
          characterType={profile.characterType}
          notices={notices}
          selectedPlayerId={selectedPlayerId}
          chatOpen={chatOpen}
          onSelectNearbyPlayer={handleSelectNearbyPlayer}
          onOpenProximityChat={handleOpenProximityChat}
          onCloseChat={handleCloseChat}
          onSendChat={handleSendChat}
          onJoystickMove={(x, y) => engineRef.current?.setJoystick(x, y)}
          onJump={() => engineRef.current?.triggerJump()}
          onInteract={() => engineRef.current?.triggerPrimaryInteract()}
          onEmote={(emote) => engineRef.current?.triggerEmote(emote)}
          onSwitchCharacter={handleSelectCharacter}
          onTogglePhotoMode={() => engineRef.current?.togglePhotoMode()}
          onResetCamera={() => engineRef.current?.resetCamera()}
          onToggleMute={handleToggleMute}
          onOpenSettings={() => setSettingsOpen(true)}
          onLeaveRoom={handleLeaveRoom}
          onCloseRoom={handleCloseRoom}
          musicAutoplayBlocked={musicState.autoplayBlocked}
          onResumeBlockedMusic={handleResumeBlockedMusic}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          profile={profile}
          session={session}
          hud={hud}
          musicState={musicState}
          onPreview={handleSettingsPreview}
          onSaveAndClose={handleSaveSettingsAndClose}
          onCancel={handleCancelSettings}
          onSelectTrack={handleSelectTrack}
          onPrevTrack={handlePrevTrack}
          onNextTrack={handleNextTrack}
          onToggleMusicPlay={handleToggleMusicPlay}
          onTestSound={handleTestSound}
          onSwitchCharacter={handleSelectCharacter}
        />
      )}

      <MobileOrientationGuard />
    </div>
  );
}
