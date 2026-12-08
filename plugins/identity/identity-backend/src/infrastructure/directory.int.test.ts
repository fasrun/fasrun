// PostgreSQL RLS integration tests for identity directory & external account links (SF-5 T003, D-3, R-identity-002).
// TC-IDENTITY-004 — R-identity-002.S1: cross-org data isolated via ENABLE+FORCE RLS using fasrun_app + withOrg.
// TC-IDENTITY-005 — R-identity-002.S2: member deactivation preserves history while rejecting new access/resolution.
// TC-IDENTITY-006 — R-identity-002.S3: exact external account resolution; never guesses by username or email.
import { fileURLToPath } from 'node:url';
import {
  createDatabaseService,
  createPostgresAuditService,
  discoverPluginMigrations,
  runMigrations,
} from '@fasrun/backend-defaults';
import { newId } from '@fasrun/contracts-core';
import { createTestDatabase, type TestDatabase } from '@fasrun/test-utils';
import pg from 'pg';
import { afterEach, describe, expect, inject, it } from 'vitest';
import { createDirectoryService } from '../application/directory-service.js';
import { createIdentityDirectoryRepository } from './directory-repository.js';

const REPO = fileURLToPath(new URL('../../../../..', import.meta.url));

const dbs: TestDatabase[] = [];
const pools: pg.Pool[] = [];

afterEach(async () => {
  await Promise.all(pools.splice(0).map((p) => p.end().catch(() => undefined)));
  for (const db of dbs.splice(0)) await db.drop();
});

async function setupDirectory() {
  const db = await createTestDatabase(inject('fasrunPostgres'));
  dbs.push(db);
  await runMigrations({ connectionString: db.ownerUrl, plugins: discoverPluginMigrations(REPO) });

  const appPool = new pg.Pool({ connectionString: db.appUrl, max: 4 });
  pools.push(appPool);

  const database = createDatabaseService(appPool, 'identity');
  const audit = createPostgresAuditService(appPool);
  const repository = createIdentityDirectoryRepository(database);
  const directory = createDirectoryService({ repository, audit });
  return { directory, repository, audit };
}

describe('identity directory & external account links on PostgreSQL RLS (R-identity-002)', () => {
  it('TC-IDENTITY-004 isolates teams, members, multi-team memberships and external links across organizations via fasrun_app RLS', async () => {
    const { directory } = await setupDirectory();
    const orgA = newId('org');
    const orgB = newId('org');

    const teamA1 = await directory.createTeam({ orgId: orgA, name: 'Core', slug: 'core', actorId: 'admin_1' });
    const teamA2 = await directory.createTeam({ orgId: orgA, name: 'Platform', slug: 'platform', actorId: 'admin_1' });
    const teamB1 = await directory.createTeam({ orgId: orgB, name: 'Core', slug: 'core', actorId: 'admin_2' });

    const alice = await directory.createMember({
      orgId: orgA,
      name: 'Alice',
      email: 'alice@org-a.example',
      externalSubject: 'sub-alice',
      actorId: 'admin_1',
    });
    const bob = await directory.createMember({
      orgId: orgB,
      name: 'Bob',
      email: 'bob@org-b.example',
      externalSubject: 'sub-bob',
      actorId: 'admin_2',
    });

    // Multi-team membership for Alice
    await directory.addMemberToTeam({ orgId: orgA, teamId: teamA1.id, memberId: alice.id, actorId: 'admin_1' });
    await directory.addMemberToTeam({ orgId: orgA, teamId: teamA2.id, memberId: alice.id, actorId: 'admin_1' });

    const aliceTeams = await directory.listMemberTeams(orgA, alice.id);
    expect(aliceTeams.map((t) => t.slug).sort()).toEqual(['core', 'platform']);

    // Cross-org isolation: Org A only sees Org A teams/members, Org B only sees Org B.
    expect((await directory.listTeams(orgA)).map((t) => t.id).sort()).toEqual([teamA1.id, teamA2.id].sort());
    expect((await directory.listTeams(orgB)).map((t) => t.id)).toEqual([teamB1.id]);
    expect(await directory.getMember(orgA, bob.id)).toBeUndefined();
    expect(await directory.getMember(orgB, alice.id)).toBeUndefined();
  });

  it('TC-IDENTITY-005 deactivates a member without physical deletion, preserving history while rejecting new external attribution', async () => {
    const { directory } = await setupDirectory();
    const orgId = newId('org');

    const carol = await directory.createMember({
      orgId,
      name: 'Carol',
      email: 'carol@example.com',
      actorId: 'admin_1',
    });
    await directory.linkExternalAccount({
      orgId,
      memberId: carol.id,
      provider: 'github',
      externalUserId: 'gh_1001',
      externalUsername: 'carol-gh',
      actorId: 'admin_1',
      requestId: 'req-link',
    });

    // Active before deactivation
    const before = await directory.resolveExternalAccount({
      orgId,
      provider: 'github',
      externalUserId: 'gh_1001',
      requestId: 'req-res-1',
    });
    expect(before.resolved).toBe(true);

    // Deactivate member (soft deactivation, row remains queryable for historical audit/records)
    const deactivated = await directory.deactivateMember({
      orgId,
      memberId: carol.id,
      actorId: 'admin_1',
      requestId: 'req-deact',
    });
    expect(deactivated.deactivatedAt).not.toBeNull();

    const historical = await directory.getMember(orgId, carol.id);
    expect(historical?.id).toBe(carol.id);
    expect(historical?.deactivatedAt).not.toBeNull();

    // External resolution rejects deactivated member
    const after = await directory.resolveExternalAccount({
      orgId,
      provider: 'github',
      externalUserId: 'gh_1001',
      requestId: 'req-res-2',
    });
    expect(after).toMatchObject({ resolved: false, reason: 'member_deactivated', memberId: carol.id });
  });

  it('TC-IDENTITY-006 resolves external accounts strictly by (orgId, provider, externalUserId) and never guesses by username or email', async () => {
    const { directory, repository } = await setupDirectory();
    const orgId = newId('org');

    const dave = await directory.createMember({
      orgId,
      name: 'dave',
      email: 'dave@example.com',
      actorId: 'admin_1',
    });

    // Unlinked GitHub user with matching username "dave" must NOT be auto-attributed to dave!
    const unlinked = await directory.resolveExternalAccount({
      orgId,
      provider: 'github',
      externalUserId: 'gh_9999',
      externalUsername: 'dave',
      requestId: 'req-unlinked',
    });
    expect(unlinked.resolved).toBe(false);
    if (!unlinked.resolved) {
      expect(unlinked.reason).toBe('pending_confirmation');
      expect(unlinked.link.status).toBe('pending_confirmation');
      expect(unlinked.link.memberId).toBeNull();
    }

    // Confirm pending_confirmation record persisted
    const stored = await repository.findExternalAccountLink(orgId, 'github', 'gh_9999');
    expect(stored?.status).toBe('pending_confirmation');

    // After explicit linking, exact resolution succeeds
    await directory.linkExternalAccount({
      orgId,
      memberId: dave.id,
      provider: 'github',
      externalUserId: 'gh_9999',
      externalUsername: 'dave',
      actorId: 'admin_1',
      requestId: 'req-confirm-link',
    });
    const linked = await directory.resolveExternalAccount({
      orgId,
      provider: 'github',
      externalUserId: 'gh_9999',
      requestId: 'req-linked',
    });
    expect(linked.resolved).toBe(true);
    if (linked.resolved) {
      expect(linked.member.id).toBe(dave.id);
    }
  });
});
