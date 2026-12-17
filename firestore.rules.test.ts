/**
 * Security Rules Test Specification for PropTrack CRM
 * Verifies the "Dirty Dozen" payloads against /users/{userId}/clients/{clientId}.
 * Intended to be run with @firebase/rules-unit-testing against the Firebase Emulator.
 */

export const DIRTY_DOZEN_CASES = [
  {
    name: '01. Unauthenticated create is denied',
    auth: null,
    path: 'users/broker1/clients/client1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '02. Unverified email create is denied',
    auth: { uid: 'broker1', token: { email_verified: false } },
    path: 'users/broker1/clients/client1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '03. Cross-tenant get/list is denied',
    auth: { uid: 'broker2', token: { email_verified: true } },
    path: 'users/broker1/clients/client1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '04. Owner spoofing on create is denied',
    auth: { uid: 'broker1', token: { email_verified: true } },
    path: 'users/broker1/clients/client1',
    operation: 'create',
    payload: { ownerId: 'broker2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '05. Shadow field injection is denied',
    auth: { uid: 'broker1', token: { email_verified: true } },
    path: 'users/broker1/clients/client1',
    operation: 'create',
    payload: { isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '06. Invalid document ID poisoning is denied',
    auth: { uid: 'broker1', token: { email_verified: true } },
    path: `users/broker1/clients/${'a'.repeat(200)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '07. Client timestamp forgery is denied',
    auth: { uid: 'broker1', token: { email_verified: true } },
    path: 'users/broker1/clients/client1',
    operation: 'create',
    payload: { createdAt: 1700000000000 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '08. Immutable ownerId mutation on update is denied',
    auth: { uid: 'broker1', token: { email_verified: true } },
    path: 'users/broker1/clients/client1',
    operation: 'update',
    payload: { ownerId: 'broker2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '09. Terminal Closed deal mutation is denied',
    auth: { uid: 'broker1', token: { email_verified: true } },
    path: 'users/broker1/clients/closedClient',
    operation: 'update',
    payload: { status: 'Active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Invalid enum value poisoning is denied',
    auth: { uid: 'broker1', token: { email_verified: true } },
    path: 'users/broker1/clients/client1',
    operation: 'create',
    payload: { propertyType: 'Spaceship' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Oversized notes string (>2000 chars) is denied',
    auth: { uid: 'broker1', token: { email_verified: true } },
    path: 'users/broker1/clients/client1',
    operation: 'create',
    payload: { notes: 'x'.repeat(2001) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Cross-tenant list query is denied',
    auth: { uid: 'broker2', token: { email_verified: true } },
    path: 'users/broker1/clients',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
];
