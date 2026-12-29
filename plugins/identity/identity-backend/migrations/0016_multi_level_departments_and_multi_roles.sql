-- The migration runner wraps DDL in one transaction, so concurrent indexing is unavailable.
-- Bound lock acquisition and keep the old uniqueness guarantee until the replacement is ready.
SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_member_org_id ON identity.member(org_id,id);
--> statement-breakpoint
ALTER TABLE identity.member ADD COLUMN last_active_at timestamptz, ADD COLUMN title text,
 ADD CONSTRAINT ck_member_title CHECK (char_length(title) BETWEEN 1 AND 120) NOT VALID;
--> statement-breakpoint
ALTER TABLE identity.team_department ADD COLUMN parent_id text, ADD COLUMN lead_member_id text,
 ADD COLUMN sort_order integer NOT NULL DEFAULT 0, ADD COLUMN sync_source text NOT NULL DEFAULT 'manual',
 ADD COLUMN external_dept_id text, ADD COLUMN archived_at timestamptz,
 ADD CONSTRAINT ck_department_parent CHECK(parent_id<>id) NOT VALID,
 ADD CONSTRAINT ck_department_source CHECK(sync_source IN ('manual','feishu','slack','wecom','dingtalk','scim')) NOT VALID,
 ADD CONSTRAINT fk_department_parent FOREIGN KEY(org_id,team_id,parent_id) REFERENCES identity.team_department(org_id,team_id,id) ON DELETE RESTRICT NOT VALID,
 ADD CONSTRAINT fk_department_lead FOREIGN KEY(org_id,lead_member_id) REFERENCES identity.member(org_id,id) NOT VALID;
--> statement-breakpoint
-- squawk-ignore require-concurrent-index-deletion
DROP INDEX identity.uq_department_org_team_name;
--> statement-breakpoint
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_active_department_sibling ON identity.team_department(org_id,team_id,parent_id,name) NULLS NOT DISTINCT WHERE archived_at IS NULL;
--> statement-breakpoint
CREATE TABLE identity.team_member_department(
 id text NOT NULL CONSTRAINT pk_team_member_department PRIMARY KEY,
 org_id text NOT NULL, team_id text NOT NULL, member_id text NOT NULL, department_id text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now(),version integer NOT NULL DEFAULT 1,
 is_primary boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), created_by text NOT NULL,
 CONSTRAINT ck_team_member_department_id CHECK(id ~ '^tmd_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT ck_team_member_department_org_id CHECK(org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT fk_tmd_membership FOREIGN KEY(org_id,team_id,member_id) REFERENCES identity.team_member(org_id,team_id,member_id) ON DELETE CASCADE,
 CONSTRAINT fk_tmd_department FOREIGN KEY(org_id,team_id,department_id) REFERENCES identity.team_department(org_id,team_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_tmd_link ON identity.team_member_department(org_id,team_id,member_id,department_id);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_tmd_primary ON identity.team_member_department(org_id,team_id,member_id) WHERE is_primary;
--> statement-breakpoint
ALTER TABLE identity.team_member_department ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE identity.team_member_department FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY team_member_department_org_isolation ON identity.team_member_department USING(org_id = current_setting('fasrun.org_id', true)) WITH CHECK(org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE,DELETE ON identity.team_member_department TO fasrun_app;
--> statement-breakpoint
INSERT INTO identity.team_member_department(id,org_id,team_id,member_id,department_id,is_primary,created_at,created_by)
 SELECT 'tmd_'||substr(id,5),org_id,team_id,member_id,department_id,true,created_at,created_by FROM identity.team_member WHERE department_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE identity.invitation ADD COLUMN department_id text, ADD COLUMN role_codes jsonb NOT NULL DEFAULT '[]'::jsonb,
 ADD CONSTRAINT ck_invitation_role_codes CHECK(jsonb_typeof(role_codes)='array') NOT VALID;
--> statement-breakpoint
UPDATE identity.invitation SET role_codes=jsonb_build_array(role_code);
--> statement-breakpoint
COMMENT ON TABLE identity.team_department IS '团队下的部门树，不参与权限求值';
--> statement-breakpoint
COMMENT ON TABLE identity.team_member_department IS '团队成员主部门与兼职部门';
--> statement-breakpoint
COMMENT ON COLUMN identity.member.last_active_at IS '最近一次认证活动';
--> statement-breakpoint
COMMENT ON COLUMN identity.member.title IS '职位';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.parent_id IS '上级部门';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.lead_member_id IS '部门负责人';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.sort_order IS '同层排序';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.sync_source IS '同步来源';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.external_dept_id IS '外部部门标识';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.archived_at IS '归档时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_member_department.id IS '关联标识';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_member_department.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_member_department.team_id IS '所属团队';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_member_department.member_id IS '成员标识';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_member_department.department_id IS '部门标识';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_member_department.is_primary IS '是否主部门';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_member_department.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_member_department.created_by IS '创建者';
--> statement-breakpoint
COMMENT ON COLUMN identity.invitation.department_id IS '预分配主部门';
--> statement-breakpoint
COMMENT ON COLUMN identity.invitation.role_codes IS '受邀角色列表';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_member_department.updated_at IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_member_department.version IS '版本号';
--> statement-breakpoint
-- The designated contact can change independently of the set of RBAC team leads.
ALTER TABLE identity.team ADD COLUMN lead_member_id text,
 ADD CONSTRAINT fk_team_lead FOREIGN KEY(org_id,lead_member_id) REFERENCES identity.member(org_id,id) NOT VALID;
--> statement-breakpoint
COMMENT ON COLUMN identity.team.lead_member_id IS '指定团队负责人，权限仍由有效角色决定';
