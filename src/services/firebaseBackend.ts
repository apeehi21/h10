import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  getCanonicalAppearance,
  isValidRoomCode,
  MAX_CHAT_LENGTH,
  sanitizeCharacterType,
  sanitizePlayerName,
  validateNickname,
  type ChatMessage,
  type SharedWorldEvent,
} from '../../shared/protocol.ts';
import type { LocationId, PlayerProfile } from '../types/game.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';

const VALID_LOCATIONS: ReadonlySet<string> = new Set([
  'courtyard',
  'romantic_house',
  'coffee_shop',
  'moonlight_beach',
  'love_garden',
  'fun_fair',
]);

function generateDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export async function loadFirestoreProfile(uid: string): Promise<PlayerProfile | null> {
  const path = `profiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'profiles', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    const characterType = sanitizeCharacterType(
      data.characterType ??
        (data.outfitStyle === 'polka_dress' || data.hairStyle === 'braid' ? 'female' : 'male'),
    );
    return {
      profileId: uid,
      name: sanitizePlayerName(data.name),
      characterType,
      appearance: getCanonicalAppearance(characterType),
      updatedAt:
        data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveFirestoreProfile(
  uid: string,
  profile: PlayerProfile,
): Promise<void> {
  const nick = validateNickname(profile.name);
  if (!nick.valid) {
    // Wait until the player has entered a valid nickname (2-16 chars) before persisting to Firestore
    return;
  }
  const path = `profiles/${uid}`;
  const cleanName = nick.cleaned;
  const characterType = sanitizeCharacterType(profile.characterType);
  const cleanApp = getCanonicalAppearance(characterType);
  const ref = doc(db, 'profiles', uid);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        name: cleanName,
        characterType,
        skinTone: cleanApp.skinTone,
        hairStyle: cleanApp.hairStyle,
        hairColor: cleanApp.hairColor,
        outfitStyle: cleanApp.outfitStyle,
        primaryColor: cleanApp.primaryColor,
        accentColor: cleanApp.accentColor,
        expression: cleanApp.expression,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        name: cleanName,
        characterType,
        skinTone: cleanApp.skinTone,
        hairStyle: cleanApp.hairStyle,
        hairColor: cleanApp.hairColor,
        outfitStyle: cleanApp.outfitStyle,
        primaryColor: cleanApp.primaryColor,
        accentColor: cleanApp.accentColor,
        expression: cleanApp.expression,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createFirestoreRoom(roomCode: string, hostUid: string): Promise<void> {
  if (!isValidRoomCode(roomCode)) {
    throw new Error('Room code must be 6 digits.');
  }
  const path = `rooms/${roomCode}`;
  try {
    await setDoc(doc(db, 'rooms', roomCode), {
      roomCode,
      hostId: hostUid,
      status: 'active',
      maxPlayers: 4,
      memberIds: [hostUid],
      gazeboLightsOn: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinFirestoreRoom(
  roomCode: string,
  uid: string,
): Promise<{ ok: boolean; reason?: string }> {
  if (!isValidRoomCode(roomCode)) {
    return { ok: false, reason: 'Room code must be 6 digits.' };
  }
  const path = `rooms/${roomCode}`;
  const ref = doc(db, 'rooms', roomCode);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return { ok: false, reason: `Room ${roomCode} was not found.` };
    }
    const data = snap.data();
    if (data.status !== 'active') {
      return { ok: false, reason: `Room ${roomCode} has been closed.` };
    }
    const currentMembers = Array.isArray(data.memberIds)
      ? (data.memberIds as string[])
      : [];
    if (currentMembers.includes(uid)) {
      return { ok: true };
    }
    if (currentMembers.length >= 4) {
      return { ok: false, reason: 'This room is full (maximum 4 players).' };
    }
    await updateDoc(ref, {
      memberIds: [...currentMembers, uid],
      updatedAt: serverTimestamp(),
    });
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function leaveFirestoreRoom(roomCode: string, uid: string): Promise<void> {
  if (!isValidRoomCode(roomCode)) return;
  const path = `rooms/${roomCode}`;
  const ref = doc(db, 'rooms', roomCode);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const data = snap.data();
    if (data.status !== 'active') return;
    const members = Array.isArray(data.memberIds) ? (data.memberIds as string[]) : [];
    if (!members.includes(uid)) return;

    const remaining = members.filter((id) => id !== uid);
    if (remaining.length === 0) {
      if (data.hostId === uid) {
        await updateDoc(ref, {
          status: 'closed',
          updatedAt: serverTimestamp(),
        });
      }
      return;
    }

    await updateDoc(ref, {
      memberIds: remaining,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function closeFirestoreRoom(roomCode: string): Promise<void> {
  if (!isValidRoomCode(roomCode)) return;
  const path = `rooms/${roomCode}`;
  try {
    await updateDoc(doc(db, 'rooms', roomCode), {
      status: 'closed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFirestoreGazeboLights(
  roomCode: string,
  lightsOn: boolean,
): Promise<void> {
  if (!isValidRoomCode(roomCode)) return;
  const path = `rooms/${roomCode}`;
  try {
    await updateDoc(doc(db, 'rooms', roomCode), {
      gazeboLightsOn: Boolean(lightsOn),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function appendFirestoreChatMessage(
  roomCode: string,
  senderUid: string,
  senderName: string,
  text: string,
): Promise<void> {
  if (!isValidRoomCode(roomCode)) return;
  const cleanText = text.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, MAX_CHAT_LENGTH);
  if (!cleanText) return;
  const messageId = generateDocId('msg');
  const path = `rooms/${roomCode}/messages/${messageId}`;
  try {
    await setDoc(doc(db, 'rooms', roomCode, 'messages', messageId), {
      roomCode,
      senderId: senderUid,
      senderName: sanitizePlayerName(senderName),
      text: cleanText,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeFirestoreRoomMessages(
  roomCode: string,
  onMessages: (messages: ChatMessage[]) => void,
): Unsubscribe {
  const path = `rooms/${roomCode}/messages`;
  const q = query(
    collection(db, 'rooms', roomCode, 'messages'),
    where('roomCode', '==', roomCode),
    limit(50),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: ChatMessage[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            playerId: String(data.senderId ?? ''),
            playerName: sanitizePlayerName(data.senderName),
            text: String(data.text ?? ''),
            timestamp:
              data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now(),
          };
        })
        .sort((a, b) => a.timestamp - b.timestamp);
      onMessages(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function logFirestoreWorldMoment(
  roomCode: string,
  actorUid: string,
  actorName: string,
  kind: SharedWorldEvent['kind'],
  location: LocationId,
): Promise<void> {
  if (!isValidRoomCode(roomCode)) return;
  const momentId = generateDocId('mom');
  const path = `rooms/${roomCode}/moments/${momentId}`;
  const safeLocation = VALID_LOCATIONS.has(location) ? location : 'courtyard';
  try {
    await setDoc(doc(db, 'rooms', roomCode, 'moments', momentId), {
      roomCode,
      kind,
      actorId: actorUid,
      actorName: sanitizePlayerName(actorName),
      location: safeLocation,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
