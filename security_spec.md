# Security Specification — PropTrack Real Estate Broker CRM

## 1. Data Invariants
1. Every client lead at `/users/{userId}/clients/{clientId}` belongs strictly to the authenticated, email-verified broker whose `request.auth.uid == userId` and `data.ownerId == request.auth.uid`.
2. PII (`name`, `phone`, `notes`) is isolated per broker; no other signed-in user may read (`get` or `list`), create, update, or delete another broker's clients.
3. Document IDs (`userId`, `clientId`) must match `^[a-zA-Z0-9_\-]+$` with length `1..128`.
4. Required keys (`role`, `name`, `phone`, `propertyType`, `location`, `price`, `status`, `ownerId`, `createdAt`, `updatedAt`) and optional keys (`config`, `notes`) are strictly enforced via `hasAll` and `hasOnly` on create, and `affectedKeys().hasOnly(...)` on update.
5. `ownerId` and `createdAt` are immutable after creation; `createdAt` (on create) and `updatedAt` (on create/update) must equal `request.time`.
6. Once a deal reaches terminal status `'Closed'`, it cannot be mutated via client updates.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Read/Write**: User A reads/writes `/users/userB/clients/c1` -> `PERMISSION_DENIED`.
4. **Owner Spoofing on Create**: User A sets `ownerId: "userB"` inside `/users/userA/clients/c1` -> `PERMISSION_DENIED`.
5. **Ghost / Shadow Field Injection**: Payload includes `isAdmin: true` or `extra: "foo"` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: `clientId` contains spaces, slashes, or 200+ characters -> `PERMISSION_DENIED`.
7. **Client Timestamp Forgery**: `createdAt` or `updatedAt` is a client number/date instead of `request.time` -> `PERMISSION_DENIED`.
8. **Immutable Field Mutation**: Update modifies `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
9. **Closed Deal Mutation**: Update attempted when existing `status == 'Closed'` -> `PERMISSION_DENIED`.
10. **Invalid Enum Poisoning**: `role: "admin"`, `propertyType: "Castle"`, or `status: "Deleted"` -> `PERMISSION_DENIED`.
11. **Oversized String / Denial of Wallet**: `notes` > 2000 chars or `name` > 120 chars -> `PERMISSION_DENIED`.
12. **Blanket List Query Bypass**: Unscoped or cross-owner `list` query -> `PERMISSION_DENIED`.
