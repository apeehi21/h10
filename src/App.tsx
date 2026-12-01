import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  getCanonicalAppearance,
  sanitizePlayerName,
  validateNickname,
  type CharacterType,
} from '../shared/protocol.ts';
import { GameHUD } from './components/GameHUD.tsx';
import { MainMenu } from './components/MainMenu.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { WorldEngine } from './game/WorldEngine.ts';
import {
  auth,
  signInWithGoogle,
  signOutFirebase,
} from './services/firebase.ts';
import {
  appendFirestoreChatMessage,
  closeFirestoreRoom,
  createFirestoreRoom,
  joinFirestoreRoom,
  leaveFirestoreRoom,
  loadFirestoreProfile,
  logFirestoreWorldMoment,
  saveFirestoreProfile,
  subscribeFirestoreRoomMessages,
  updateFirestoreGazeboLights,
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
} from './services/profileService.ts';
import {
  LOCATION_LABELS,
  type AppScreen,
  type GameSettings,
  type HudSnapshot,
  type PlayerProfile,
  type RoomSessionInfo,
  type WorldNotice,
} from './types/game.ts';

const INITIAL_HUD: HudSnapshot = {
  locationId: 'courtyard',
  locationName: LOCATION_LABELS.courtyard,
  nearbyInteraction: null,
  isSitting: false,
  activeSeatId: null,
  isRiding: false,
  isPhotoMode: false,
  isWaving: false,
  holdingItem: null,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<WorldEngine | null>(null);
  const netRef = useRef<NetworkClient | null>(null);
  const msgUnsubRef = useRef<(() => void) | null>(null);

  const [screen, setScreen] = useState<AppScreen>('menu');
  const [profile, setProfile] = useState<PlayerProfile>(() => loadLocalProfile());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);

  const [busy, setBusy] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadChat, setUnreadChat] = useState(0);
  const [notices, setNotices] = useState<WorldNotice[]>([]);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [session, setSession] = useState<RoomSessionInfo | null>(null);

  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const userRef = useRef<User | null>(firebaseUser);
  userRef.current = firebaseUser;
  const sessionRef = useRef<RoomSessionInfo | null>(session);
  sessionRef.current = session;
  const hudRef = useRef<HudSnapshot>(hud);
  hudRef.current = hud;

  const pushNotice = useCallback((text: string, tone: WorldNotice['tone'] = 'info') => {
    const id = `n_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setNotices((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setNotices((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  const stopFirestoreListeners = useCallback(() => {
    if (msgUnsubRef.current) {
      msgUnsubRef.current();
      msgUnsubRef.current = null;
    }
  }, []);

  // Listen to Firebase Auth state and sync persistent Firestore profile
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
            console.error('Failed to sync Firebase profile:', err);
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
        setBusy(false);
        setMenuError(null);
        setUnreadChat(0);
        setScreen('world');
        setSession({
          roomCode: snapshot.roomCode,
          playerId,
          hostId: snapshot.hostId,
          maxPlayers: snapshot.maxPlayers,
          players: snapshot.players,
          chatMessages: chatHistory,
          connectionState: 'connected',
          latencyMs: null,
        });
        engineRef.current?.enterWorld(playerId, snapshot);
        pushNotice(`World code: ${snapshot.roomCode} (tap top bar to copy)`, 'warm');

        // Attach Firestore room chat subscription when signed in with a verified Firebase account
        stopFirestoreListeners();
        const activeUser = userRef.current;
        if (activeUser && activeUser.emailVerified) {
          msgUnsubRef.current = subscribeFirestoreRoomMessages(
            snapshot.roomCode,
            (persistedMessages) => {
              if (persistedMessages.length === 0) return;
              setSession((prev) =>
                prev && prev.roomCode === snapshot.roomCode
                  ? { ...prev, chatMessages: persistedMessages }
                  : prev,
              );
            },
          );
        }
      },
      onState: (snapshot) => {
        engineRef.current?.syncRoomSnapshot(snapshot, false);
        setSession((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            hostId: snapshot.hostId,
            players: snapshot.players,
          };
        });
      },
      onPlayerJoined: (player) => {
        pushNotice(`${player.name} entered the world`, 'warm');
      },
      onPlayerLeft: ({ playerName, permanent }) => {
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

        // Persist shared world moments to Firestore when triggered by the local verified player
        const activeUser = userRef.current;
        const activeSession = sessionRef.current;
        if (
          activeUser?.emailVerified &&
          activeSession &&
          event.triggeredBy === activeSession.playerId
        ) {
          void logFirestoreWorldMoment(
            activeSession.roomCode,
            activeUser.uid,
            profileRef.current.name,
            event.kind,
            hudRef.current.locationId,
          ).catch(() => {});

          if (event.kind === 'gazebo_lights' && typeof event.payload?.lightsOn === 'boolean') {
            void updateFirestoreGazeboLights(
              activeSession.roomCode,
              event.payload.lightsOn,
            ).catch(() => {});
          }
        }
      },
      onChatMessage: (message) => {
        engineRef.current?.showPlayerChatBubble(message.playerId, message.text);
        setSession((prev) => {
          if (!prev) return prev;
          const already = prev.chatMessages.some((m) => m.id === message.id);
          if (already) return prev;
          return { ...prev, chatMessages: [...prev.chatMessages.slice(-49), message] };
        });
        if (!chatOpenRef.current) {
          setUnreadChat((c) => c + 1);
        }
      },
      onRoomClosed: (reason) => {
        stopFirestoreListeners();
        engineRef.current?.exitToMenu(profileRef.current);
        setScreen('menu');
        setSession(null);
        setChatOpen(false);
        setBusy(false);
        setMenuError(reason);
      },
      onError: (code, message) => {
        setBusy(false);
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
          stopFirestoreListeners();
          engineRef.current?.exitToMenu(profileRef.current);
          setScreen('menu');
          setSession(null);
          setMenuError(message);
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

    return () => {
      stopFirestoreListeners();
      net.disconnect();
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
      stopFirestoreListeners();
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
        console.error('Profile sync failed:', err);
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

  const handleSettingsChange = (next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.applySettings(next);
  };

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
    engineRef.current?.audio.unlock();
    engineRef.current?.audio.playClick();
    const cleanName = validateAndPersistBeforeEnter();
    if (!cleanName) return;

    setBusy(true);
    setMenuError(null);
    try {
      const res = await createPrivateRoom();
      if (firebaseUser && firebaseUser.emailVerified) {
        await createFirestoreRoom(res.roomCode, firebaseUser.uid);
      }
      netRef.current?.connect(res.roomCode, cleanName, profile.characterType);
    } catch (err) {
      setMenuError(err instanceof Error ? err.message : 'Unable to create world.');
      setBusy(false);
    }
  };

  const handleJoinWorld = async (code: string) => {
    engineRef.current?.audio.unlock();
    engineRef.current?.audio.playClick();
    const cleanName = validateAndPersistBeforeEnter();
    if (!cleanName) return;

    setBusy(true);
    setMenuError(null);
    try {
      const check = await validateRoomCode(code);
      if (!check.valid) {
        setMenuError(check.message ?? 'Could not join that room.');
        setBusy(false);
        return;
      }
      if (firebaseUser && firebaseUser.emailVerified) {
        const fsJoin = await joinFirestoreRoom(code, firebaseUser.uid);
        if (!fsJoin.ok && fsJoin.reason && fsJoin.reason.includes('full')) {
          setMenuError(fsJoin.reason);
          setBusy(false);
          return;
        }
      }
      netRef.current?.connect(code, cleanName, profile.characterType);
    } catch {
      setMenuError('Unable to reach the multiplayer server.');
      setBusy(false);
    }
  };

  const handleSendChat = (text: string) => {
    netRef.current?.sendChat(text);
    const activeUser = userRef.current;
    const activeSession = sessionRef.current;
    if (activeUser?.emailVerified && activeSession) {
      void appendFirestoreChatMessage(
        activeSession.roomCode,
        activeUser.uid,
        profileRef.current.name,
        text,
      ).catch(() => {});
    }
  };

  const handleLeaveRoom = () => {
    const activeUser = userRef.current;
    const activeSession = sessionRef.current;
    stopFirestoreListeners();
    if (activeUser?.emailVerified && activeSession) {
      void leaveFirestoreRoom(activeSession.roomCode, activeUser.uid).catch(() => {});
    }
    netRef.current?.disconnect();
    engineRef.current?.exitToMenu(profile);
    setScreen('menu');
    setSession(null);
    setChatOpen(false);
    setHud(INITIAL_HUD);
  };

  const handleCloseRoom = () => {
    const activeUser = userRef.current;
    const activeSession = sessionRef.current;
    if (activeUser?.emailVerified && activeSession) {
      void closeFirestoreRoom(activeSession.roomCode).catch(() => {});
    }
    netRef.current?.sendCloseRoom();
  };

  const handleToggleChat = () => {
    setChatOpen((open) => {
      const next = !open;
      if (next) setUnreadChat(0);
      return next;
    });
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
          unreadChat={unreadChat}
          chatOpen={chatOpen}
          onToggleChat={handleToggleChat}
          onSendChat={handleSendChat}
          onJoystickMove={(x, y) => engineRef.current?.setJoystick(x, y)}
          onSprintChange={(active) => engineRef.current?.setSprint(active)}
          onJump={() => engineRef.current?.triggerJump()}
          onInteract={() => engineRef.current?.triggerPrimaryInteract()}
          onEmote={(emote) => engineRef.current?.triggerEmote(emote)}
          onSwitchCharacter={handleSelectCharacter}
          onTogglePhotoMode={() => engineRef.current?.togglePhotoMode()}
          onResetCamera={() => engineRef.current?.resetCamera()}
          onToggleMute={() =>
            handleSettingsChange({ ...settings, muted: !settings.muted })
          }
          onOpenSettings={() => setSettingsOpen(true)}
          onLeaveRoom={handleLeaveRoom}
          onCloseRoom={handleCloseRoom}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={handleSettingsChange}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
