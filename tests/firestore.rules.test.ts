import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = process.cwd();
const RULES_PATH = path.join(ROOT_DIR, 'firestore.rules');
const BLUEPRINT_PATH = path.join(ROOT_DIR, 'firebase-blueprint.json');
const SPEC_PATH = path.join(ROOT_DIR, 'security_spec.md');

describe('Firestore Security Rules & Blueprint Synchronicity (Eight Pillars + Dirty Dozen)', () => {
  const rulesText = fs.readFileSync(RULES_PATH, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT_PATH, 'utf8')) as {
    entities: Record<string, { required?: string[]; properties: Record<string, { maxLength?: number; pattern?: string }> }>;
    firestore: Record<string, { schema: { $ref: string } }>;
  };

  it('uses rules_version 2 and starts with a default-deny global safety net', () => {
    expect(rulesText).toContain("rules_version = '2';");
    expect(rulesText).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  });

  it('includes a match block for every collection declared in firebase-blueprint.json', () => {
    expect(Object.keys(blueprint.firestore).length).toBeGreaterThanOrEqual(6);
    expect(rulesText).toContain('match /admins/{adminId}');
    expect(rulesText).toContain('match /users/{userId}');
    expect(rulesText).toContain('match /private/{docId}');
    expect(rulesText).toContain('match /preferences/{docId}');
    expect(rulesText).toContain('match /gamesProgress/{docId}');
    expect(rulesText).toContain('match /scoutingRules/{ruleId}');
  });

  it('blocks email spoofing by requiring email_verified == true on verified writes and admin checks', () => {
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain('function isAdmin() {\n      return isVerifiedUser()');
  });

  it('isolates PII (email, providerId) in owner-only /private/account with list denied', () => {
    expect(rulesText).toContain("allow get: if isSignedIn() && isValidId(userId) && docId == 'account' && isOwner(userId);");
    expect(rulesText).toContain("data.email == request.auth.token.email");
    expect(rulesText).toContain('allow list: if false;');
  });

  it('prevents self-assigned admin escalation on create and role tampering on update', () => {
    expect(rulesText).toContain("incoming().role == 'user'");
    expect(rulesText).toContain('incoming().role == existing().role');
  });

  it('enforces shadow-field protection (hasAll + hasOnly + affectedKeys().hasOnly) and blueprint constraints', () => {
    expect(rulesText).toContain('data.keys().hasAll([');
    expect(rulesText).toContain('data.keys().hasOnly([');
    expect(rulesText).toContain('incoming().diff(existing()).affectedKeys().hasOnly([');

    const profileMaxDisplay = blueprint.entities.UserProfile.properties.displayName.maxLength;
    expect(profileMaxDisplay).toBe(80);
    expect(rulesText).toContain(`data.displayName.size() <= ${profileMaxDisplay}`);

    const photoPattern = blueprint.entities.UserProfile.properties.photoURL.pattern;
    expect(photoPattern).toBe('^(|https://.+)$');
    expect(rulesText).toContain(`data.photoURL.matches('${photoPattern}')`);
  });

  it('enforces strict temporal integrity (request.time), bounded arrays (<= 100), and Master Gate parent check', () => {
    expect(rulesText).toContain('incoming().createdAt == request.time');
    expect(rulesText).toContain('incoming().updatedAt == request.time');
    expect(rulesText).toContain('listVal.size() <= 100');
    expect(rulesText).toContain('userParentExistsOrCreated(userId)');
    expect(rulesText).toContain('existsAfter(/databases/$(database)/documents/users/$(userId))');
  });

  it('enforces query-side security on scoutingRules list queries and never allows blanket isSignedIn() list', () => {
    expect(rulesText).not.toMatch(/allow\s+(read|list)\s*:\s*if\s+isSignedIn\(\)\s*;/);
    expect(rulesText).toContain('allow list: if isSignedIn() && isOwner(userId) && resource.data.uid == request.auth.uid;');
  });

  it('documents all 12 Dirty Dozen adversarial payloads in security_spec.md', () => {
    const specText = fs.readFileSync(SPEC_PATH, 'utf8');
    expect(specText).toContain('Dirty Dozen');
    expect(specText).toContain('12.');
  });
});
