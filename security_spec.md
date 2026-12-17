# Security Specification & Threat Model

## 1. Data Invariants
1. **Profile Ownership & Zero-PII**: `users/{userId}` stores only public display metadata (`uid`, `displayName`, `photoURL`, `totalClears`, `levelsPublished`, timestamps). Never stores email, phone, or private PII. Only the verified owner (`request.auth.uid == userId`) can create or update their profile.
2. **Draft Privacy**: `users/{userId}/drafts/{draftId}` is strictly private; only the authenticated owner (`request.auth.uid == userId`) can read, list, create, update, or delete drafts.
3. **Published Community Levels**: `levels/{levelId}` documents must be created with `authorId == request.auth.uid`, `isPublished == true`, `playsCount == 0`, `likesCount == 0`, `clearsCount == 0`, and valid map bounds (`width` 30..120, `height` 15..32, `tiles` 300..4000 chars, `enemies.size() <= 60`). Updates are partitioned into strict actions:
   - `AuthorEdit`: Only the author can edit map geometry or metadata; `authorId` and `createdAt` are immutable.
   - `IncrementPlays`: Signed-in players may increment `playsCount` by exactly `+1` (`affectedKeys().hasOnly(['playsCount', 'updatedAt'])`).
   - `IncrementClears`: Signed-in players may increment `clearsCount` by exactly `+1` (`affectedKeys().hasOnly(['clearsCount', 'updatedAt'])`).
   - `ToggleLike`: Signed-in players may adjust `likesCount` by `+1` or `-1` ONLY atomically with creating/deleting `/levels/{levelId}/likes/{request.auth.uid}` (`existsAfter` / `!existsAfter`).
4. **Master Gate & Relational Integrity on Subcollections**:
   - `/levels/{levelId}/scores/{userId}` requires `exists(/databases/$(database)/documents/levels/$(levelId))` on create, `userId == request.auth.uid`, `levelId == levelId`, and `bestTimeMs >= 1000`. Updates require `bestTimeMs` improvement (`incoming().bestTimeMs <= existing().bestTimeMs`) or score improvement while keeping `userId`, `levelId`, and `createdAt` immutable.
   - `/campaign_levels/{levelId}/scores/{userId}` restricts `levelId` strictly to `['campaign_1', 'campaign_2', 'campaign_3', 'campaign_4']`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Identity Spoofing on Level Create**: `{ "authorId": "victim_uid", ... }` -> Denied because `incoming().authorId == request.auth.uid` fails.
2. **Shadow Field Injection on Profile**: `{ "uid": "me", "isAdmin": true, ... }` -> Denied because `keys().hasOnly(...)` rejects `isAdmin`.
3. **Unverified Email Write**: Authenticated token with `email_verified: false` attempts to publish a level -> Denied by `isVerifiedUser()`.
4. **Ghost Field in Like Update**: Updating `levels/{id}` with `{ "likesCount": 999, "isVerified": true, "updatedAt": ... }` -> Denied by `affectedKeys().hasOnly(['likesCount', 'updatedAt'])` and `incoming().likesCount == existing().likesCount + 1`.
5. **Non-Atomic Like Inflation**: Updating `levels/{id}.likesCount + 1` without creating `/levels/{id}/likes/{uid}` in the same batch -> Denied by `existsAfter(...)`.
6. **Score Time Forgery (0ms / Negative)**: Creating a score with `{ "bestTimeMs": 0 }` -> Denied by `bestTimeMs >= 1000`.
7. **Other Player Score Overwrite**: User A attempting to update `/levels/{id}/scores/user_B` -> Denied by `request.auth.uid == userId`.
8. **Invalid Campaign Level ID**: Writing a score under `/campaign_levels/hacked_level/scores/{uid}` -> Denied by `levelId in ['campaign_1', 'campaign_2', 'campaign_3', 'campaign_4']`.
9. **Resource Exhaustion (1MB Tiles Payload)**: Creating a level with `tiles` string length `500000` -> Denied by `data.tiles.size() <= 4000`.
10. **Path Variable Poisoning**: Creating `/levels/invalid$$id` -> Denied by `isValidId(levelId)`.
11. **Draft Cross-User Read**: User A attempting `get` or `list` on `/users/user_B/drafts` -> Denied by `request.auth.uid == userId`.
12. **Timestamp Tampering**: Creating a level with backdated `createdAt: Timestamp(0, 0)` -> Denied by `incoming().createdAt == request.time`.
