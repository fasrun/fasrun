CREATE TABLE identity.team_user_group (
 id text NOT NULL CONSTRAINT pk_team_user_group PRIMARY KEY,
 org_id text NOT NULL, team_id text NOT NULL, name text NOT NULL,
 created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1,
 CONSTRAINT ck_team_user_group_id CHECK (id ~ '^tug_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT ck_team_user_group_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT ck_team_user_group_name CHECK (char_length(name) BETWEEN 1 AND 64),
 CONSTRAINT fk_tug_team FOREIGN KEY(org_id,team_id) REFERENCES identity.team(org_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_tug_team_id ON identity.team_user_group(org_id,team_id,id);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_tug_name ON identity.team_user_group(org_id,team_id,name);
--> statement-breakpoint
ALTER TABLE identity.team_user_group ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE identity.team_user_group FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY team_user_group_org_isolation ON identity.team_user_group USING(org_id = current_setting('fasrun.org_id', true)) WITH CHECK(org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE,DELETE ON identity.team_user_group TO fasrun_app;
--> statement-breakpoint
COMMENT ON TABLE identity.team_user_group IS '团队用户组，不参与权限求值';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group.id IS '记录标识';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group.team_id IS '所属团队';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group.name IS '组名';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group.created_by IS '创建者';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group.updated_at IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group.version IS '版本号';
--> statement-breakpoint
CREATE TABLE identity.team_user_group_member (
 id text NOT NULL CONSTRAINT pk_team_user_group_member PRIMARY KEY,
 org_id text NOT NULL, team_id text NOT NULL, group_id text NOT NULL, member_id text NOT NULL,
 created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 1,
 CONSTRAINT ck_team_user_group_member_id CHECK (id ~ '^tgm_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT ck_team_user_group_member_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT fk_tgm_group FOREIGN KEY(org_id,team_id,group_id) REFERENCES identity.team_user_group(org_id,team_id,id) ON DELETE CASCADE,
 CONSTRAINT fk_tgm_member FOREIGN KEY(org_id,team_id,member_id) REFERENCES identity.team_member(org_id,team_id,member_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_tgm_link ON identity.team_user_group_member(org_id,team_id,group_id,member_id);
--> statement-breakpoint
ALTER TABLE identity.team_user_group_member ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE identity.team_user_group_member FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY team_user_group_member_org_isolation ON identity.team_user_group_member USING(org_id = current_setting('fasrun.org_id', true)) WITH CHECK(org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE,DELETE ON identity.team_user_group_member TO fasrun_app;
--> statement-breakpoint
COMMENT ON TABLE identity.team_user_group_member IS '团队用户组成员关联，不参与权限求值';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_member.id IS '记录标识';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_member.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_member.team_id IS '所属团队';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_member.group_id IS '用户组标识';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_member.member_id IS '团队成员标识';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_member.created_by IS '创建者';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_member.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_member.updated_at IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_user_group_member.version IS '版本号';
