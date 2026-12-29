SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
CREATE TABLE identity.revoked_session (
 id text NOT NULL CONSTRAINT pk_revoked_session PRIMARY KEY,
 org_id text NOT NULL, member_id text NOT NULL, token_hash text NOT NULL,
 expires_at timestamptz NOT NULL, revoked_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 created_by text NOT NULL, version integer NOT NULL DEFAULT 1,
 CONSTRAINT ck_revoked_session_id CHECK (id ~ '^rvs_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT ck_revoked_session_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT ck_revoked_session_hash CHECK (token_hash ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_revoked_session_token ON identity.revoked_session(org_id,token_hash);
--> statement-breakpoint
CREATE INDEX ix_revoked_session_expiry ON identity.revoked_session(org_id,expires_at);
--> statement-breakpoint
ALTER TABLE identity.revoked_session ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE identity.revoked_session FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY revoked_session_org_isolation ON identity.revoked_session USING(org_id=current_setting('fasrun.org_id', true)) WITH CHECK(org_id=current_setting('fasrun.org_id', true));
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE,DELETE ON identity.revoked_session TO fasrun_app;
--> statement-breakpoint
COMMENT ON TABLE identity.revoked_session IS '组织内已撤销的会话摘要';
--> statement-breakpoint
ALTER TABLE identity.member ADD COLUMN session_hashes jsonb NOT NULL DEFAULT '{}'::jsonb, ADD COLUMN sessions_revoked_at timestamptz;
--> statement-breakpoint
COMMENT ON COLUMN identity.member.session_hashes IS '本组织已验证会话的 SHA-256 摘要与过期毫秒时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.member.sessions_revoked_at IS '拒绝离职前签发的会话';
--> statement-breakpoint
WITH ranked AS (
 SELECT id, row_number() OVER (PARTITION BY org_id,provider,member_id ORDER BY created_at,id) AS ordinal
 FROM identity.external_account_link WHERE status='linked' AND member_id IS NOT NULL
)
UPDATE identity.external_account_link l SET status='pending_confirmation',member_id=NULL,updated_at=now(),version=version+1
FROM ranked WHERE l.id=ranked.id AND ranked.ordinal>1;
--> statement-breakpoint
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_external_member_provider ON identity.external_account_link(org_id,provider,member_id) WHERE status='linked' AND member_id IS NOT NULL;
--> statement-breakpoint
COMMENT ON COLUMN identity.revoked_session.id IS '记录标识';
--> statement-breakpoint
COMMENT ON COLUMN identity.revoked_session.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN identity.revoked_session.member_id IS '所属成员';
--> statement-breakpoint
COMMENT ON COLUMN identity.revoked_session.token_hash IS '令牌摘要';
--> statement-breakpoint
COMMENT ON COLUMN identity.revoked_session.expires_at IS '过期时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.revoked_session.revoked_at IS '撤销时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.revoked_session.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.revoked_session.updated_at IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.revoked_session.created_by IS '创建者';
--> statement-breakpoint
COMMENT ON COLUMN identity.revoked_session.version IS '版本号';
