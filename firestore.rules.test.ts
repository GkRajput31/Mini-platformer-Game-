/**
 * Security Rules Unit Test Suite (Dirty Dozen Adversarial Payloads)
 * Verifies identity, integrity, schema bounds, and atomic state transitions.
 */
import assert from 'node:assert/strict';

export const DIRTY_DOZEN_CASES = [
  {
    name: '1. Identity Spoofing on Level Create',
    path: '/levels/lvl_spoof',
    op: 'create',
    auth: { uid: 'attacker', token: { email_verified: true } },
    payload: { id: 'lvl_spoof', authorId: 'victim_uid', isPublished: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Shadow Field Injection on Profile',
    path: '/users/attacker',
    op: 'create',
    auth: { uid: 'attacker', token: { email_verified: true } },
    payload: { uid: 'attacker', displayName: 'Hack', isAdmin: true, totalClears: 0, levelsPublished: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Unverified Email Write',
    path: '/levels/lvl_unverified',
    op: 'create',
    auth: { uid: 'attacker', token: { email_verified: false } },
    payload: { id: 'lvl_unverified', authorId: 'attacker', isPublished: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Ghost Field in Like Update',
    path: '/levels/lvl_1',
    op: 'update',
    auth: { uid: 'attacker', token: { email_verified: true } },
    payload: { likesCount: 999, isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Non-Atomic Like Inflation',
    path: '/levels/lvl_1',
    op: 'update',
    auth: { uid: 'attacker', token: { email_verified: true } },
    payload: { likesCount: 2 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Score Time Forgery (0ms)',
    path: '/campaign_levels/campaign_1/scores/attacker',
    op: 'create',
    auth: { uid: 'attacker', token: { email_verified: true } },
    payload: { userId: 'attacker', levelId: 'campaign_1', bestTimeMs: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Other Player Score Overwrite',
    path: '/campaign_levels/campaign_1/scores/victim',
    op: 'update',
    auth: { uid: 'attacker', token: { email_verified: true } },
    payload: { userId: 'victim', levelId: 'campaign_1', bestTimeMs: 5000 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Invalid Campaign Level ID',
    path: '/campaign_levels/hacked_level/scores/attacker',
    op: 'create',
    auth: { uid: 'attacker', token: { email_verified: true } },
    payload: { userId: 'attacker', levelId: 'hacked_level', bestTimeMs: 5000 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Resource Exhaustion (Oversized Tiles Payload)',
    path: '/levels/lvl_big',
    op: 'create',
    auth: { uid: 'attacker', token: { email_verified: true } },
    payload: { id: 'lvl_big', authorId: 'attacker', tiles: '.'.repeat(50000) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Path Variable Poisoning',
    path: '/levels/invalid$$id',
    op: 'create',
    auth: { uid: 'attacker', token: { email_verified: true } },
    payload: { id: 'invalid$$id', authorId: 'attacker' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Draft Cross-User Read',
    path: '/users/victim/drafts/draft_1',
    op: 'get',
    auth: { uid: 'attacker', token: { email_verified: true } },
    payload: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Timestamp Tampering',
    path: '/levels/lvl_time',
    op: 'create',
    auth: { uid: 'attacker', token: { email_verified: true } },
    payload: { id: 'lvl_time', authorId: 'attacker', createdAt: '1970-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
];

assert.equal(DIRTY_DOZEN_CASES.length, 12);
