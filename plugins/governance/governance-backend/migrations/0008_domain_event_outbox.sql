SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
CREATE TABLE governance.domain_event_outbox (
  id text NOT NULL CONSTRAINT pk_domain_event_outbox PRIMARY KEY CONSTRAINT ck_domain_event_outbox_id CHECK (id ~ '^deo_[0-9A-HJKMNP-TV-Z]{26}$'),
  org_id text NOT NULL CONSTRAINT ck_domain_event_outbox_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  event_id text NOT NULL,
  topic text NOT NULL,
  payload_json jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  CONSTRAINT ck_domain_event_outbox_status CHECK (status in ('pending','delivered','dead')),
  CONSTRAINT ck_domain_event_outbox_attempts CHECK (attempts >= 0),
  CONSTRAINT ck_domain_event_outbox_payload CHECK (jsonb_typeof(payload_json) in ('object','array','string','number','boolean','null')),
  CONSTRAINT ck_domain_event_outbox_version_positive CHECK (version >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX uq_domain_event_org_id ON governance.domain_event_outbox (org_id, event_id);
--> statement-breakpoint
CREATE INDEX ix_domain_event_pending ON governance.domain_event_outbox (status,next_attempt_at) WHERE status = 'pending';
--> statement-breakpoint
CREATE INDEX ix_domain_event_org ON governance.domain_event_outbox (org_id,status,created_at desc NULLS LAST);
--> statement-breakpoint
ALTER TABLE governance.domain_event_outbox ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE governance.domain_event_outbox FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY domain_event_outbox_org_isolation ON governance.domain_event_outbox USING (org_id = current_setting('fasrun.org_id', true)) WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE governance.domain_event_outbox IS '可重试域事件发件箱';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.id IS '主键';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.org_id IS '所属组织';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.event_id IS '事件幂等编号';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.topic IS '主题';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.payload_json IS '事件数据';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.status IS '投递状态';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.attempts IS '已失败次数';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.next_attempt_at IS '下次投递或租约截止时间';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.last_error IS '脱敏错误分类';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.delivered_at IS '送达时间';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.created_at IS '创建时间';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.updated_at IS '更新时间';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.created_by IS '创建主体';
--> statement-breakpoint
COMMENT ON COLUMN governance.domain_event_outbox.version IS '乐观锁版本';
