# Firestore Security Specification

## 1. Data Invariants
1. Every document in `/users/{userId}` MUST belong strictly to `userId == request.auth.uid` (and `incoming().ownerId == request.auth.uid`).
2. `ownerId` and `createdAt` are immutable after document creation (`incoming().ownerId == existing().ownerId`, `incoming().createdAt == existing().createdAt`).
3. Both `createdAt` (on create) and `updatedAt` (on create and update) MUST equal `request.time`.
4. All string IDs (`userId`, `adminId`, `ownerId`) MUST match `^[a-zA-Z0-9_\-]+$` with `.size() <= 128`.
5. Users must have `request.auth.token.email_verified == true` for all reads and writes.
6. Only a verified `sodaghost30@gmail.com` (or document in `/admins/{uid}`) satisfies `isAdmin()`. No user can write to `/admins/{adminId}` from the client SDK.
7. Lists (`profile.owned`, `profile.ghostLineup`) are strictly size-bounded (`owned.size() <= 128`, `4 <= ghostLineup.size() <= 6`, slot 0 locked to `'blinky'`) and type-checked.
8. PII (`email`) is strictly isolated to the owner or verified admin; blanket reads and `allow list` on `/users` are forbidden.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated read or write to `/users/uid123`.
2. Authenticated user `uidA` attempting `get` or `write` on `/users/uidB`.
3. Spoofed admin login (`email == 'sodaghost30@gmail.com'`, `email_verified == false`) trying to read another user or access admin-only paths.
4. Attempting `list` query on `/users` collection to scrape emails or saves.
5. Client attempting to create a document in `/admins/uidA` with `{ role: 'admin' }`.
6. Creating `/users/uidA` with `ownerId: 'uidB'` (identity spoofing).
7. Creating `/users/uidA` with an injected shadow field (`isAdmin: true` or `role: 'superadmin'`).
8. Updating `/users/uidA` to mutate `ownerId` or `createdAt`.
9. Client forging `updatedAt` or `createdAt` to a past timestamp instead of `request.time`.
10. Resource poisoning: document ID or `email` string > 128 / 320 chars or invalid characters.
11. Value poisoning: setting `profile.coins: "999999"` (string) or `profile.xp: -100` (negative number) or `profile.ghostLineup` with > 6 elements or slot 0 != `'blinky'`.
12. Deleting another user's `/users/uidB` document or deleting `/admins/{id}`.
