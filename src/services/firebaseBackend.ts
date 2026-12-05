import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  getCanonicalAppearance,
  sanitizeCharacterType,
  sanitizePlayerName,
  validateNickname,
} from '../../shared/protocol.ts';
import type { PlayerProfile } from '../types/game.ts';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';

function assertAuthenticatedOwner(uid: string): string | null {
  const current = auth.currentUser;
  if (!current || !current.emailVerified || current.uid !== uid) {
    return null;
  }
  return current.uid;
}

/**
 * Persistent player profile storage in Firestore.
 * Temporary multiplayer room sessions, movement updates, and room chat history
 * are intentionally kept strictly in WebSocket server memory (never written to Firestore).
 */
export async function loadFirestoreProfile(uid: string): Promise<PlayerProfile | null> {
  const verifiedUid = assertAuthenticatedOwner(uid);
  if (!verifiedUid) return null;
  const path = `profiles/${verifiedUid}`;
  try {
    const snap = await getDoc(doc(db, 'profiles', verifiedUid));
    if (!snap.exists()) return null;
    const data = snap.data();
    const characterType = sanitizeCharacterType(
      data.characterType ??
        (data.outfitStyle === 'polka_dress' || data.hairStyle === 'braid' ? 'female' : 'male'),
    );
    return {
      profileId: verifiedUid,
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
  const verifiedUid = assertAuthenticatedOwner(uid);
  if (!verifiedUid) return;
  const nick = validateNickname(profile.name);
  if (!nick.valid) {
    return;
  }
  const path = `profiles/${verifiedUid}`;
  const cleanName = nick.cleaned;
  const characterType = sanitizeCharacterType(profile.characterType);
  const cleanApp = getCanonicalAppearance(characterType);
  const ref = doc(db, 'profiles', verifiedUid);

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
        uid: verifiedUid,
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
