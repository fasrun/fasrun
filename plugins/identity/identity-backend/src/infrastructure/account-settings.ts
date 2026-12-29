import { withOrg, type OrgScopedDatabaseService } from '@fasrun/backend-defaults';
import { newId, PLATFORM_ORG_ID, ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { AccountProviders } from '@fasrun/plugin-identity-common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { organization, platformSetting } from './schema/index.js';

// Called with the connector transaction. Keep tenant settings and credentials atomic.
export async function lockAccountSettings(db: OrgScopedDatabaseService, orgId: string) {
  return db.withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({ providers: organization.accountProviders })
      .from(organization)
      .where(and(eq(organization.id, orgId), isNull(organization.deactivatedAt), isNull(organization.archivedAt)))
      .for('update');
    if (!row) throw new FasrunError(ErrorCodes.FORBIDDEN, '组织不可用');
    return {
      providers: row.providers,
      async update(providers: AccountProviders) {
        await tx
          .update(organization)
          .set({ accountProviders: providers, updatedAt: new Date(), version: sql`${organization.version}+1` })
          .where(eq(organization.id, orgId));
      },
      async prefill(appId: string) {
        await withOrg(tx, PLATFORM_ORG_ID, async (platform) => {
          const channels = { feishuEnabled: true, feishuAppId: appId };
          const payload = platformSetting.payload;
          await platform
            .insert(platformSetting)
            .values({
              id: newId('pls'),
              settingKey: 'platform_settings',
              payload: { notificationChannels: channels },
              createdBy: 'system:startup',
            })
            .onConflictDoUpdate({
              target: platformSetting.settingKey,
              set: {
                payload: sql`jsonb_set(${payload},'{notificationChannels}',coalesce(${payload}->'notificationChannels','{}'::jsonb) || ${JSON.stringify(channels)}::jsonb)`,
                version: sql`${platformSetting.version}+1`,
                updatedAt: new Date(),
              },
              setWhere: sql`coalesce(${payload}#>>'{notificationChannels,feishuAppId}','')='' and coalesce(${payload}#>>'{notificationChannels,feishuEnabled}','false')='false'`,
            });
        });
      },
    };
  });
}
