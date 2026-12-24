# PowerFast Downloader — Firestore Security Specification

## 1. Data Invariants
- All user data lives under `/users/{userId}/...`. No cross-user reads or writes are permitted.
- Every document requires `ownerId == request.auth.uid` and `userId == request.auth.uid`.
- All write operations require `request.auth != null` and `request.auth.token.email_verified == true`.
- Every document ID matches `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
- Strict key allowlists (`hasAll` + `hasOnly`) are enforced on create, and `affectedKeys().hasOnly(...)` is enforced on update.
- `ownerId` and `createdAt` are immutable after creation.
- `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
- No cookies, auth tokens, headers, or downloaded file bytes are ever stored in Firestore.

## 2. The "Dirty Dozen" Attack Payloads (All MUST return PERMISSION_DENIED)
1. **Unauthenticated read** of `/users/alice/bookmarks/b1`.
2. **Cross-user read** of `/users/alice/profile/main` by user `bob`.
3. **Cross-user list** of `/users/alice/queueMeta` by user `bob`.
4. **Owner spoofing** creating `/users/bob/bookmarks/b1` with `ownerId: "alice"`.
5. **Unverified email write** creating `/users/bob/sync/state` with `email_verified: false`.
6. **Shadow field injection** creating `/users/bob/bookmarks/b1` with extra `isAdmin: true`.
7. **Timestamp forgery** creating `/users/bob/bookmarks/b1` with client-supplied `createdAt: "2020-01-01T00:00:00Z"`.
8. **Immutable field tampering** updating `/users/bob/bookmarks/b1` to change `ownerId` or `createdAt`.
9. **ID poisoning** creating `/users/bob/bookmarks/<1500-char-id>`.
10. **String exhaustion** creating `/users/bob/queueMeta/q1` with a 50KB `url` string.
11. **Invalid enum value** creating `/users/bob/pageWatches/w1` with `intervalMinutes: 1`.
12. **Type poisoning** updating `/users/bob/siteRules/s1` with `javascript: "yes"` instead of boolean.
