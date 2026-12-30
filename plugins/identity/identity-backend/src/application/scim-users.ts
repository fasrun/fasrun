import { z } from 'zod';
import { and, eq, sql } from 'drizzle-orm';
import type { Member } from '@fasrun/plugin-identity-common';
import { externalAccountLink, member as people } from '../infrastructure/schema/index.js';
import {
  invitationTransaction,
  invitationStore,
  type InvitationStore,
} from '../infrastructure/invitation-repository.js';
import { guardLastAdmin } from './member-offboarding-service.js';
import { userSchema, operations, record, invalid, conflict, missing } from './scim-protocol.js';
import type { ScimContext } from './scim-routes.js';

const email = z.string().trim().email().max(320).toLowerCase();
const label = z.string().trim().min(1).max(200);
const address = z.object({ value: email, primary: z.boolean().optional() });
const attributes = z.object({
  externalId: label.optional(),
  userName: z.string().trim().min(1).max(320).optional(),
  displayName: label.optional(),
  name: z
    .object({ formatted: label.optional(), givenName: z.string().optional(), familyName: z.string().optional() })
    .optional(),
  emails: z.array(address).min(1).optional(),
  active: z.union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')]).optional(),
});
function changes(body: unknown, patch: boolean) {
  if (!patch) return attributes.parse(body);
  const values: Record<string, unknown> = {};
  for (const { op, path, value } of operations(body)) {
    if (op === 'remove') invalid('用户属性仅支持 add 和 replace', 'mutability');
    const key = path.toLowerCase();
    if (key === 'username') values.userName = value;
    else if (key === 'displayname') values.displayName = value;
    else if (key === 'name') values.name = value;
    else if (['name.formatted', 'name.givenname', 'name.familyname'].includes(key)) {
      const part = key === 'name.formatted' ? 'formatted' : key === 'name.givenname' ? 'givenName' : 'familyName';
      values.name = { ...record.parse(values.name ?? {}), [part]: value };
    } else if (key === 'emails') values.emails = value;
    else if (/^emails(?:\[\s*(?:type\s+eq\s+"work"|primary\s+eq\s+true)\s*\])?\.value$/.test(key))
      values.emails = [{ value }];
    else if (key === 'active') values.active = value;
    else invalid('不支持的用户属性', 'invalidPath');
  }
  return attributes.parse(values);
}
type Link = { memberId: string | null; externalUserId: string; externalUsername: string | null };
function resource(m: Member, link?: Link) {
  return {
    schemas: [userSchema],
    id: m.id,
    externalId: link?.externalUserId,
    userName: link?.externalUsername ?? m.email,
    displayName: m.name,
    name: { formatted: m.name },
    emails: [{ value: m.email, primary: true, type: 'work' }],
    active: !m.deactivatedAt,
    meta: { resourceType: 'User', created: m.createdAt, lastModified: m.updatedAt, location: '/scim/v2/Users/' + m.id },
  };
}
async function links(s: InvitationStore, org: string) {
  const l = externalAccountLink;
  return s.db.withOrg(org, (tx) =>
    tx
      .select({ memberId: l.memberId, externalUserId: l.externalUserId, externalUsername: l.externalUsername })
      .from(l)
      .where(and(eq(l.orgId, org), eq(l.provider, 'scim'), eq(l.status, 'linked'))),
  );
}
export async function users(ctx: ScimContext, id?: string) {
  const { orgId, db } = ctx;
  const s = invitationStore(db, orgId);
  if (id) {
    const person = (await s.directory.getMemberById(orgId, id)) ?? missing();
    const link = (await s.directory.listExternalAccountLinksForMember(orgId, id)).find(
      (l) => l.provider === 'scim' && l.status === 'linked',
    );
    return [resource(person, link)];
  }
  const byMember = new Map((await links(s, orgId)).map((l) => [l.memberId, l]));
  return (await s.directory.listMembers(orgId)).map((m) => resource(m, byMember.get(m.id)));
}
export async function writeUser(ctx: ScimContext, method: string, body: unknown, id?: string) {
  const { orgId, actorId, requestId, db, options } = ctx;
  const input = method === 'DELETE' ? { active: false } : changes(body, method === 'PATCH');
  const creating = !id;
  if (creating && !input.userName) invalid('必须提供 userName');
  const target = await invitationTransaction(db, orgId, async (s) => {
    const dir = s.directory;

    const byExternal = input.externalId
      ? await dir.findExternalAccountLink(orgId, 'scim', input.externalId)
      : undefined;
    if (byExternal && byExternal.memberId !== id) conflict();
    const old = id ? ((await dir.getMemberById(orgId, id)) ?? missing()) : undefined;
    const explicit = input.emails?.find((e) => e.primary) ?? input.emails?.[0];
    const usernameEmail = email.safeParse(input.userName);
    const mail =
      explicit?.value ?? (usernameEmail.success ? usernameEmail.data : old?.email) ?? invalid('请提供有效电子邮箱');
    const bySubject = creating && input.externalId ? await dir.findMemberBySubject(orgId, input.externalId) : undefined;
    const byEmail = await dir.findMemberByEmail(orgId, mail);
    let member = old ?? bySubject ?? byEmail;
    if (byEmail && byEmail.id !== member?.id) conflict();
    if (member && input.active === false && !member.deactivatedAt) await guardLastAdmin(dir, s.roles, orgId, member.id);
    const bound = member
      ? (await dir.listExternalAccountLinksForMember(orgId, member.id)).find(
          (l) => l.provider === 'scim' && l.status === 'linked',
        )
      : undefined;
    if (creating && member && (bound || !input.externalId || member.deactivatedAt)) conflict();
    if (bound && input.externalId && bound.externalUserId !== input.externalId) conflict();
    const username =
      input.userName ?? (bound?.externalUsername === member?.email ? mail : bound?.externalUsername) ?? mail;
    // userName is unique across linked SCIM accounts and members still using email as their login.
    const l = externalAccountLink;
    const [owner] = await s.db.withOrg(orgId, (tx) =>
      tx
        .select({ id: people.id })
        .from(people)
        .leftJoin(
          l,
          and(eq(l.orgId, people.orgId), eq(l.memberId, people.id), eq(l.provider, 'scim'), eq(l.status, 'linked')),
        )
        .where(
          and(
            eq(people.orgId, orgId),
            sql`lower(coalesce(${l.externalUsername},${people.email})) = lower(${username})`,
          ),
        )
        .limit(1),
    );
    if (owner && owner.id !== member?.id) conflict();
    const name =
      input.displayName ??
      input.name?.formatted ??
      ([input.name?.givenName, input.name?.familyName].filter(Boolean).join(' ').trim() || member?.name || username);
    label.parse(name);
    if (!member) member = await dir.createMember({ orgId, name, email: mail, source: 'idp', createdBy: actorId });
    const reactivating = !!member.deactivatedAt && !member.suspended && input.active === true;
    const subject = reactivating ? member.externalSubject : null;
    if (reactivating) {
      member = (await dir.reactivateMember(orgId, member.id, actorId)) ?? missing();
    }
    if (name !== member.name || mail !== member.email) {
      if (member.deactivatedAt) invalid('请先重新激活该成员');
      member = (await dir.updateDirectoryProfile!(orgId, member.id, name, mail)) ?? missing();
    }
    if (
      method !== 'DELETE' &&
      (creating || input.externalId || input.userName || input.emails) &&
      (!bound || bound.externalUsername !== username)
    ) {
      await dir.upsertExternalAccountLink({
        orgId,
        provider: 'scim',
        memberId: member.id,
        externalUserId: input.externalId ?? bound?.externalUserId ?? member.id,
        externalUsername: username,
        status: 'linked',
        createdBy: actorId,
      });
    }
    return { member, subject };
  });
  if (target.subject) await options.membership.keycloak?.enableUser(target.subject, orgId);
  if (input.active === false && (!target.member.deactivatedAt || target.member.suspended))
    await options.memberOffboardingService.offboardMember({
      orgId,
      actorId,
      requestId,
      memberId: target.member.id,
      triggeredBy: 'directory_sync',
      reason: 'SCIM',
    });
  await ctx.audit('user', target.member.id);
  return target.member.id;
}
