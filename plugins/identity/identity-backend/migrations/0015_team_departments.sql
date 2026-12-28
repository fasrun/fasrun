CREATE UNIQUE INDEX uq_team_org_id ON identity.team(org_id,id);
--> statement-breakpoint
CREATE TABLE identity.team_department (
 id text NOT NULL CONSTRAINT pk_team_department PRIMARY KEY,
 org_id text NOT NULL,
 team_id text NOT NULL,
 name text NOT NULL,
 created_by text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 version integer NOT NULL DEFAULT 1,
 CONSTRAINT ck_team_department_id CHECK (id ~ '^dep_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT ck_team_department_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT ck_team_department_team_id CHECK (team_id ~ '^tem_[0-9A-HJKMNP-TV-Z]{26}$'),
 CONSTRAINT ck_team_department_version_positive CHECK (version >= 1),
 CONSTRAINT ck_team_department_name CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
 CONSTRAINT fk_department_team FOREIGN KEY(org_id,team_id) REFERENCES identity.team(org_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_department_org_team_id ON identity.team_department(org_id,team_id,id);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_department_org_team_name ON identity.team_department(org_id,team_id,name);
--> statement-breakpoint
ALTER TABLE identity.team_member ADD COLUMN department_id text, ADD CONSTRAINT fk_team_member_department FOREIGN KEY(org_id,team_id,department_id) REFERENCES identity.team_department(org_id,team_id,id);
--> statement-breakpoint
ALTER TABLE identity.team_department ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE identity.team_department FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY team_department_org_isolation ON identity.team_department USING (org_id = current_setting('fasrun.org_id', true)) WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE identity.team_department IS 'Single-level team departments, independent of authorization';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_member.department_id IS 'Primary department in this team, null until assigned';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.id IS 'Department identifier';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.org_id IS 'Owning organization';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.team_id IS 'Owning team';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.name IS 'Department name within team';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.created_by IS 'Creator';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.created_at IS 'Creation timestamp';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.updated_at IS 'Last modification timestamp';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_department.version IS 'Revision';
