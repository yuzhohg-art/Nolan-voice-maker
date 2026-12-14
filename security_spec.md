# Security Specification — Nolan Voice Maker

## 1. Data Invariants
1. **PII Isolation**: User documents in `/users/{userId}` contain `email`, `displayName`, and `photoURL`. Only the owning user (`request.auth.uid == userId`) or a verified admin (`isAdmin()`) may read them.
2. **No Self-Assigned Admin Privileges**: A regular user creating `/users/{userId}` MUST set `role: "user"` and cannot change `role` on update. Only verified `yuzhohg@gmail.com` (`email_verified == true`) or an existing doc in `/admins/{uid}` is recognized as `isAdmin()`.
3. **Immutable Audit Logs**: Documents in `/activityLogs/{logId}` can only be created by the verified authenticated actor (`incoming().userId == request.auth.uid`) with `createdAt == request.time`, and can never be updated by anyone.
4. **Scoped Ownership on Clips**: Documents in `/clips/{clipId}` can only be listed, read, created, or deleted by their owning `userId` (`resource.data.userId == request.auth.uid`) or an admin.
5. **Bounded Sizes & Timestamps**: Every string has strict `.size()` bounds matching `firebase-blueprint.json` (e.g. `fullText <= 10000`, `id <= 128` matching `^[a-zA-Z0-9_\\-]+$`). All `createdAt` / `lastLoginAt` fields are validated against `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read on `/users/{uid}`.
2. Unverified email spoofing `yuzhohg@gmail.com` (`email_verified: false`) reading `/users` or `/activityLogs`.
3. User A creating `/users/{userB}` (impersonation).
4. Regular user creating `/users/{uid}` with `role: "admin"` (privilege escalation).
5. Regular user updating `/users/{uid}` to flip `role` from `"user"` to `"admin"`.
6. Regular user adding a shadow field `isVerified: true` to `/users/{uid}` or `/clips/{clipId}`.
7. Regular user listing `/users` collection to scrape all emails.
8. Regular user forging `createdAt` in `/activityLogs/{logId}` with a past client timestamp.
9. Regular user creating `/activityLogs/{logId}` with another user's `userId`.
10. Regular user updating an existing `/activityLogs/{logId}`.
11. Regular user creating `/clips/{clipId}` with `fullText` > 10,000 characters or invalid `clipId` containing `/..`.
12. User A reading or deleting User B's `/clips/{clipId}`.
