SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
CREATE TABLE identity.team_user_group_role (
 id text NOT NULL CONSTRAINT pk_team_user_group_role PRIMARY KEY,
 org_id text NOT NULL, team_id text NOT NULL, group_id text NOT NULL, role_code text NOT NULL,
 created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1,
 CONSTRAINT ck_team_user_group_role_id CHECK (id ~ '^tgr_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT ck_team_user_group_role_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT fk_tgr_group FOREIGN KEY(org_id,team_id,group_id) REFERENCES identity.team_user_group(org_id,team_id,id) ON DELETE CASCADE,
 CONSTRAINT ck_tgr_role CHECK (role_code IN ('team_lead', 'member', 'viewer', 'requirement_reviewer', 'design_reviewer', 'merge_approver'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_tgr_link ON identity.team_user_group_role(org_id,team_id,group_id,role_code);
--> statement-breakpoint
ALTER TABLE identity.team_user_group_role ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE identity.team_user_group_role FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY team_user_group_role_org_isolation ON identity.team_user_group_role USING(org_id = current_setting('fasrun.org_id', true)) WITH CHECK(org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE,DELETE ON identity.team_user_group_role TO fasrun_app;
--> statement-breakpoint
COMMENT ON TABLE identity.team_user_group_role IS '团队用户组授予的团队角色';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_role.id IS '记录标识';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_role.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_role.team_id IS '所属团队';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_role.group_id IS '用户组标识';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_role.role_code IS '团队角色编码';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_role.created_by IS '创建者';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_role.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_role.updated_at IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_role.version IS '版本号';
--> statement-breakpoint
COMMENT ON TABLE identity.team_user_group IS '团队用户组，可绑定团队角色';
--> statement-breakpoint
COMMENT ON TABLE identity.team_user_group_member IS '团队用户组成员，按活跃团队成员关系继承组角色';
