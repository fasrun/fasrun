// Xinghe Tech ("星河科技") dataset completeness & prefix validation (SF-1 T017, D-15, R-platform-011).
// TC-PLATFORM-036 — R-platform-011.S3: 1 org, 4 teams, 14 built-in roles, 3 executions for SF-1051, all prefixed IDs.
import { isId } from '@fasrun/contracts-core';
import { describe, expect, it } from 'vitest';
import { collectXingheIds, isXingheId, XINGHE_DATASET, XINGHE_ULID_TIME_PREFIX } from './index.js';

describe('Xinghe Tech example dataset (R-platform-011)', () => {
  it('TC-PLATFORM-036 has 1 organization, 4 teams, 14 built-in roles, 3 executions for SF-1051, and example-prefixed IDs', () => {
    expect(XINGHE_DATASET.organizations).toHaveLength(1);
    expect(XINGHE_DATASET.organizations[0]?.name).toBe('星河科技');
    expect(XINGHE_DATASET.organizations[0]?.slug).toBe('xinghe');

    expect(XINGHE_DATASET.teams).toHaveLength(4);
    expect(XINGHE_DATASET.builtInRoles).toHaveLength(14);

    const sf1051 = XINGHE_DATASET.works.find((work) => work.key === 'SF-1051');
    expect(sf1051).toBeDefined();
    expect(sf1051?.status).toBe('awaiting_input');

    const sf1051Executions = XINGHE_DATASET.executions.filter((exe) => exe.workKey === 'SF-1051');
    expect(sf1051Executions).toHaveLength(3);
    expect(sf1051Executions.map((exe) => exe.attempt)).toEqual([1, 2, 3]);

    // Every entity ID must carry the fixed example ULID time prefix (0000000000) and be a valid prefixed ULID.
    const allIds = collectXingheIds(XINGHE_DATASET);
    expect(allIds.length).toBeGreaterThan(30);
    const seen = new Set<string>();
    for (const { entity, id } of allIds) {
      const [prefix = ''] = id.split('_');
      expect(isXingheId(id, prefix), `${entity} ${id}`).toBe(true);
      expect(isId(prefix, id), `${entity} ${id}`).toBe(true);
      expect(id.startsWith(`${prefix}_${XINGHE_ULID_TIME_PREFIX}`), `${entity} ${id}`).toBe(true);
      expect(seen.has(id), `duplicate id ${id}`).toBe(false);
      seen.add(id);
    }

    // Referential integrity and separation of duties (1.2, 1.6).
    const orgId = XINGHE_DATASET.organizations[0]!.id;
    const teamIds = new Set(XINGHE_DATASET.teams.map((t) => t.id));
    const memberIds = new Set(XINGHE_DATASET.members.map((m) => m.id));
    const roleCodes = new Set(XINGHE_DATASET.builtInRoles.map((r) => r.code));
    const machineIds = new Set(XINGHE_DATASET.machines.map((m) => m.id));
    const workIds = new Set(XINGHE_DATASET.works.map((w) => w.id));

    for (const team of XINGHE_DATASET.teams) {
      expect(team.orgId).toBe(orgId);
      expect(memberIds.has(team.leadMemberId)).toBe(true);
    }
    for (const member of XINGHE_DATASET.members) {
      expect(member.orgId).toBe(orgId);
      expect(member.email.endsWith('@xinghe.example')).toBe(true);
      for (const teamId of member.teamIds) expect(teamIds.has(teamId)).toBe(true);
    }
    for (const assignment of XINGHE_DATASET.roleAssignments) {
      expect(memberIds.has(assignment.memberId)).toBe(true);
      expect(roleCodes.has(assignment.roleCode)).toBe(true);
    }
    // Every built-in role is demonstrated at least once in roleAssignments.
    expect(new Set(XINGHE_DATASET.roleAssignments.map((a) => a.roleCode)).size).toBe(14);

    // Platform auditor is never the same member as platform admin.
    const platformAdmins = new Set(
      XINGHE_DATASET.roleAssignments.filter((a) => a.roleCode === 'platform_admin').map((a) => a.memberId),
    );
    for (const auditor of XINGHE_DATASET.roleAssignments.filter((a) => a.roleCode === 'platform_auditor')) {
      expect(platformAdmins.has(auditor.memberId)).toBe(false);
    }

    for (const machine of XINGHE_DATASET.machines) {
      expect(memberIds.has(machine.ownerMemberId)).toBe(true);
      for (const teamId of machine.teamIds) expect(teamIds.has(teamId)).toBe(true);
    }
    for (const work of XINGHE_DATASET.works) {
      expect(teamIds.has(work.teamId)).toBe(true);
      expect(memberIds.has(work.triggerMemberId)).toBe(true);
    }
    for (const execution of XINGHE_DATASET.executions) {
      expect(workIds.has(execution.workId)).toBe(true);
      expect(machineIds.has(execution.machineId)).toBe(true);
    }
    for (const policy of XINGHE_DATASET.securityPolicies) {
      expect(memberIds.has(policy.proposedByMemberId)).toBe(true);
      expect(memberIds.has(policy.confirmedByMemberId)).toBe(true);
      expect(policy.proposedByMemberId).not.toBe(policy.confirmedByMemberId);
    }
    expect(XINGHE_DATASET.budgets.length).toBeGreaterThanOrEqual(3);
    expect(XINGHE_DATASET.plugins.length).toBeGreaterThanOrEqual(2);
  });
});
