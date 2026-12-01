# Security Specification — Our Little World (Firestore)

## 1. Data Invariants
1. **Owner-Only Profile Integrity**: A `/profiles/{userId}` document can only be read, created, updated, or deleted by the verified authenticated user whose `request.auth.uid == userId`. No PII (email, phone, address) is stored in `/profiles`.
2. **Private 6-Digit Room Isolation**: `/rooms` has `allow list: if false` so no public room browser or room enumeration is possible. Only verified authenticated users who already know a valid 6-digit `roomCode` (`^[0-9]{6}$`) can `get` `/rooms/{roomCode}`.
3. **Strict 4-Player Capacity**: A `/rooms/{roomCode}` document enforces `maxPlayers == 4` and `memberIds.size() >= 1 && memberIds.size() <= 4`. Joining a room with 4 members is rejected at the rule layer.
4. **Terminal State Locking**: Once a room transitions to `status == 'closed'` (only permitted by `hostId`), no further updates are allowed on that room or its subcollections.
5. **Master Gate Subcollection Isolation**: `/rooms/{roomCode}/messages/{messageId}` and `/rooms/{roomCode}/moments/{momentId}` verify membership against the parent `/rooms/{roomCode}` document. Non-members and removed members immediately lose read/write access.
6. **Temporal & Immutability Integrity**: `createdAt` must equal `request.time` on creation and can never change on update. `updatedAt` must equal `request.time` on every update. `hostId`, `roomCode`, `maxPlayers`, and `uid` are immutable after creation.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unverified Email Write**: Signed-in user with `email_verified: false` tries to create `/profiles/{uid}`.
2. **Identity Spoofing on Profile**: User A tries to create `/profiles/{userA}` with `uid: "userB"`.
3. **Shadow Field Injection on Profile**: User A updates `/profiles/{userA}` adding ghost field `isAdmin: true`.
4. **Oversized Name / Resource Poisoning**: User A writes a 500-char `name` to `/profiles/{userA}`.
5. **Room List Scraping**: User A attempts `list` on `/rooms` to discover private room codes.
6. **Invalid Room Code ID Poisoning**: User A tries to create `/rooms/not-a-6-digit-code`.
7. **5th Player Join Overflow**: User E tries to join `/rooms/123456` when `memberIds` already has 4 UIDs.
8. **Non-Host Room Closure**: Non-host member User B attempts to set `status: "closed"` on `/rooms/123456`.
9. **Terminal State Bypass**: Host tries to re-open (`status: "active"`) a room that is already `status: "closed"`.
10. **Client Timestamp Forgery**: User A tries to create a room or chat message with a backdated client timestamp instead of `serverTimestamp()`.
11. **Cross-Room Chat Injection**: User C (not in `memberIds` of `/rooms/123456`) attempts to create a document in `/rooms/123456/messages/{msgId}`.
12. **Chat Immutability Tampering**: User A attempts to `update` or `delete` an existing chat message in `/rooms/123456/messages/{msgId}`.
