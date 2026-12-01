/**
 * Security Rules Specification Verification Suite (Dirty Dozen Payloads)
 * Designed for execution against the Firebase Firestore Rules Emulator
 * using @firebase/rules-unit-testing when running emulator CI checks.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified Email Profile Create',
    operation: 'create',
    path: 'profiles/userA',
    auth: { uid: 'userA', email_verified: false },
    payload: { uid: 'userA', name: 'Aarav' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Profile Identity Spoofing',
    operation: 'create',
    path: 'profiles/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: { uid: 'userB', name: 'Spoof' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow Field Injection on Profile',
    operation: 'update',
    path: 'profiles/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: { name: 'Aarav', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Oversized String Resource Poisoning',
    operation: 'update',
    path: 'profiles/userA',
    auth: { uid: 'userA', email_verified: true },
    payload: { name: 'A'.repeat(500) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Private Room Enumeration (List Scraping)',
    operation: 'list',
    path: 'rooms',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Invalid Room Code Path Poisoning',
    operation: 'create',
    path: 'rooms/invalid_room_id_poison',
    auth: { uid: 'userA', email_verified: true },
    payload: { roomCode: 'invalid_room_id_poison', hostId: 'userA', status: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Fifth Player Room Overflow',
    operation: 'update',
    path: 'rooms/123456',
    auth: { uid: 'userE', email_verified: true },
    payload: { memberIds: ['userA', 'userB', 'userC', 'userD', 'userE'] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Non-Host Room Closure Attempt',
    operation: 'update',
    path: 'rooms/123456',
    auth: { uid: 'userB', email_verified: true },
    payload: { status: 'closed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Terminal Closed Room Re-Open Attempt',
    operation: 'update',
    path: 'rooms/123456',
    auth: { uid: 'userA', email_verified: true },
    payload: { status: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Backdated Client Timestamp Forgery',
    operation: 'create',
    path: 'rooms/123456/messages/msg1',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      roomCode: '123456',
      senderId: 'userA',
      senderName: 'Aarav',
      text: 'Hello',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Cross-Room Chat Injection by Non-Member',
    operation: 'create',
    path: 'rooms/123456/messages/msg2',
    auth: { uid: 'outsider', email_verified: true },
    payload: {
      roomCode: '123456',
      senderId: 'outsider',
      senderName: 'Intruder',
      text: 'Injected',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Immutable Chat Message Tampering',
    operation: 'update',
    path: 'rooms/123456/messages/msg1',
    auth: { uid: 'userA', email_verified: true },
    payload: { text: 'Edited history' },
    expected: 'PERMISSION_DENIED',
  },
];
