SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
ALTER TABLE identity.team ADD COLUMN external_group_id text;
--> statement-breakpoint
ALTER TABLE identity.team ADD CONSTRAINT ck_team_external_group_id CHECK (external_group_id IS NULL OR char_length(external_group_id) BETWEEN 1 AND 256) NOT VALID;
--> statement-breakpoint
-- Identity migrations run in transactions. The new column starts empty and the index excludes NULLs.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_team_org_external_group ON identity.team (org_id,external_group_id) WHERE external_group_id IS NOT NULL;
--> statement-breakpoint
COMMENT ON COLUMN identity.team.external_group_id IS '组织内唯一的 SCIM Group externalId';
