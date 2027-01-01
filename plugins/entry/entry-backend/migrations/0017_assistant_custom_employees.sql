SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
CREATE TABLE entry.assistant_employee (
  id text NOT NULL,
  org_id text NOT NULL,
  slug text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  enabled boolean NOT NULL DEFAULT true,
  read_only_only boolean NOT NULL DEFAULT false,
  model_json jsonb,
  allowed_tool_names_json jsonb NOT NULL DEFAULT '[]',
  skill_policies_json jsonb NOT NULL DEFAULT '{}',
  recommended_pages_json jsonb NOT NULL DEFAULT '[]',
  shortcut_tasks_json jsonb NOT NULL DEFAULT '[]',
  visible_team_ids_json jsonb NOT NULL DEFAULT '[]',
  instructions text NOT NULL DEFAULT '',
  created_by text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_assistant_employee_id CHECK (id ~ '^aem_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT ck_assistant_employee_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  CONSTRAINT pk_assistant_employee PRIMARY KEY (id),
  CONSTRAINT ck_assistant_employee_model_json CHECK (jsonb_typeof(model_json) = 'object'),
  CONSTRAINT ck_assistant_employee_allowed_tool_names_json CHECK (jsonb_typeof(allowed_tool_names_json) = 'array'),
  CONSTRAINT ck_assistant_employee_skill_policies_json CHECK (jsonb_typeof(skill_policies_json) = 'object'),
  CONSTRAINT ck_assistant_employee_recommended_pages_json CHECK (jsonb_typeof(recommended_pages_json) = 'array'),
  CONSTRAINT ck_assistant_employee_shortcut_tasks_json CHECK (jsonb_typeof(shortcut_tasks_json) = 'array'),
  CONSTRAINT ck_assistant_employee_visible_team_ids_json CHECK (jsonb_typeof(visible_team_ids_json) = 'array'),
  CONSTRAINT ck_assistant_employee_version CHECK (version >= 1)
);
--> statement-breakpoint
ALTER TABLE entry.assistant_employee ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE entry.assistant_employee FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY assistant_employee_org ON entry.assistant_employee USING (org_id = current_setting('fasrun.org_id', true)) WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE entry.assistant_employee IS '组织自定义助手员工';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.id IS '标识';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.slug IS '组织内唯一别名';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.name IS '员工名称';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.description IS '职责描述';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.enabled IS '是否启用';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.read_only_only IS '仅可读取';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.model_json IS '模型路由';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.allowed_tool_names_json IS '工具白名单';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.skill_policies_json IS '工具确认策略';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.recommended_pages_json IS '推荐页面';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.shortcut_tasks_json IS '快捷任务';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.visible_team_ids_json IS '可见团队';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.instructions IS '岗位说明';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.created_by IS '创建成员';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.version IS '记录版本';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_employee.updated_at IS '更新时间';
--> statement-breakpoint
CREATE UNIQUE INDEX uq_employee_slug ON entry.assistant_employee(org_id,slug);
