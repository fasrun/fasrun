-- The migration runner wraps DDL in one transaction, so concurrent indexing is unavailable.
-- Bound lock acquisition and keep the old uniqueness guarantee until the replacement is ready.
SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_member_oauth_owner ON connect.member_oauth_credential(org_id,member_id,provider);
--> statement-breakpoint
ALTER TABLE connect.member_oauth_credential ADD COLUMN id text, ADD COLUMN created_by text, ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN version integer NOT NULL DEFAULT 1;
--> statement-breakpoint
UPDATE connect.member_oauth_credential SET id='moc_'||lpad(row_num::text,26,'0'),created_by=member_id FROM (SELECT ctid tid,row_number() OVER(ORDER BY org_id,member_id) row_num FROM connect.member_oauth_credential) ids WHERE ctid=tid;
--> statement-breakpoint
-- Backfilled above under the same table lock. The owner key remains unique.
-- squawk-ignore ban-drop-constraint, adding-not-nullable-field, adding-serial-primary-key-field, constraint-missing-not-valid
ALTER TABLE connect.member_oauth_credential DROP CONSTRAINT pk_member_oauth_credential, ALTER COLUMN created_by SET NOT NULL, ALTER COLUMN id SET NOT NULL, ADD CONSTRAINT pk_member_oauth_credential PRIMARY KEY(id), ADD CONSTRAINT ck_member_oauth_credential_id CHECK(id ~ '^moc_[0-9A-HJKMNP-TV-Z]{26}$');
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.id IS '个人授权记录标识';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.created_by IS '发起授权的成员';
--> statement-breakpoint
COMMENT ON COLUMN connect.member_oauth_credential.version IS '版本号';
