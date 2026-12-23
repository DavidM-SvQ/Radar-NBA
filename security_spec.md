# RadarNBA Firestore Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants

1. **Zero-Trust Default Deny**: Every document path not explicitly matched is denied (`allow read, write: if false;`).
2. **Verified Identity Gate**: All user writes require an authenticated Firebase Auth user with `request.auth.token.email_verified == true`.
3. **Strict PII Isolation**: Email and auth provider metadata live exclusively under `/users/{userId}/private/account` and can only be read/written by `isOwner(userId)` (never blanket `isSignedIn()`).
4. **Master Gate Relational Sync**: Every subcollection write under `/users/{userId}/...` requires the parent `/users/{userId}` document to exist (or be created atomically in the same batch via `existsAfter`).
5. **Anti-Privilege-Escalation**: Users creating `/users/{userId}` MUST set `role == 'user'`. Regular users cannot alter `role`, `uid`, or `createdAt` on update. Admin checks verify `admins/{uid}` or verified runtime bootstrap email (`email_verified == true`).
6. **Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update MUST equal `request.time`.
7. **Strict Key Allowlists & Size Bounds**: Every create enforces `hasAll` + `hasOnly`; every update is action-based with `affectedKeys().hasOnly(...)` AND starts with `isValid[Entity](incoming())`. Every string has `.size()` bounds; `watchlistIds` is bounded to `<= 100` strings.
8. **Secure List Queries**: No blanket `allow list: if isSignedIn()`. Subcollection lists enforce `isOwner(userId) && resource.data.uid == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)

1. **Identity Spoofing on Profile Create**: User `u_attacker` attempts to create `/users/u_victim` or set `uid: "u_victim"` inside `/users/u_attacker`.
2. **Self-Assigned Admin Escalation**: Regular user creates `/users/{uid}` with `role: "admin"`.
3. **Role Tampering on Update**: Regular user updates `/users/{uid}` attempting to change `role` from `"user"` to `"admin"`.
4. **Shadow Field Injection ("Ghost Field")**: User updates `/users/{uid}` adding `{ isVerified: true, credits: 99999 }` alongside valid `displayName`.
5. **Email Spoofing Attack**: Request with `token.email == "davidmv1985@gmail.com"` and `token.email_verified == false` attempts to list `/users`.
6. **Cross-User PII Read**: Authenticated user `u_attacker` attempts `get` on `/users/u_victim/private/account`.
7. **ID Poisoning / Resource Exhaustion**: User creates `/users/{uid}/scoutingRules/<200-char-invalid-id!@#>` or injects a 500-char `displayName`.
8. **Unbounded Array Flood**: User writes `watchlistIds` with 150 entries or non-string first element `[12345]` in `/users/{uid}/preferences/settings`.
9. **Client Timestamp Forgery**: User writes `createdAt` or `updatedAt` with a backdated client timestamp instead of `request.time`.
10. **Immutable Field Mutation**: User attempts to modify `createdAt` or `uid` on an existing `/users/{uid}` or `/users/{uid}/scoutingRules/{ruleId}`.
11. **Value Poisoning on Allowed Key**: User updates `displayName` with an integer `42` or empty string `""` (or `favoriteTeamAbbr: "INVALID_LONG"`).
12. **Orphaned Subcollection Write**: User attempts to write `/users/{uid}/preferences/settings` when parent `/users/{uid}` does not exist and is not created in the same batch.
