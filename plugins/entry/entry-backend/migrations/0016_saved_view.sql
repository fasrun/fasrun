SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
CREATE TABLE entry.saved_view (
  id text NOT NULL CONSTRAINT pk_saved_view PRIMARY KEY CONSTRAINT ck_saved_view_id CHECK (id ~ '^svw_[0-9A-HJKMNP-TV-Z]{26}$'),
  org_id text NOT NULL CONSTRAINT ck_saved_view_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  team_id text NOT NULL DEFAULT '',
  owner_member_id text NOT NULL,
  scope text NOT NULL,
  target text NOT NULL,
  name text NOT NULL,
  filter_ast_json jsonb NOT NULL,
  sort_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  CONSTRAINT ck_saved_view_scope CHECK (scope in ('personal','team') and (scope <> 'team' or team_id <> '')),
  CONSTRAINT ck_saved_view_target CHECK (target in ('works','audit')),
  CONSTRAINT ck_saved_view_name CHECK (char_length(trim(name)) between 1 and 80),
  CONSTRAINT ck_saved_view_version_positive CHECK (version >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_saved_view_default_personal ON entry.saved_view (org_id, target, owner_member_id) WHERE scope = 'personal' AND is_default = true;
--> statement-breakpoint
CREATE UNIQUE INDEX uq_saved_view_default_team ON entry.saved_view (org_id, target, team_id) WHERE scope = 'team' AND is_default = true;
--> statement-breakpoint
CREATE INDEX ix_saved_view_org ON entry.saved_view (org_id,target,scope,team_id);
--> statement-breakpoint
ALTER TABLE entry.saved_view ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE entry.saved_view FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY saved_view_org_isolation ON entry.saved_view USING (org_id = current_setting('fasrun.org_id', true)) WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE entry.saved_view IS '个人与团队共享筛选视图';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.id IS '主键';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.team_id IS '团队编号，空串表示个人全局视图';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.owner_member_id IS '创建成员';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.scope IS '共享范围';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.target IS '目标列表';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.name IS '视图名';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.filter_ast_json IS '白名单筛选条件';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.sort_json IS '排序规则';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.is_default IS '是否默认';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.updated_at IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.created_by IS '创建主体';
--> statement-breakpoint
COMMENT ON COLUMN entry.saved_view.version IS '乐观锁版本';
