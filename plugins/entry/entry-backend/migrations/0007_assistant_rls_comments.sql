-- Row-level security (ENABLE + FORCE) and full comments for context-aware assistant tables (SF-8 T009, D-9, R-entry-008).
ALTER TABLE "entry"."assistant_conversation" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "entry"."assistant_conversation" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "assistant_conversation_org_isolation" ON "entry"."assistant_conversation"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "entry"."assistant_message" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "entry"."assistant_message" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "assistant_message_org_isolation" ON "entry"."assistant_message"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE "entry"."assistant_conversation" IS '情境感知助手（B7）个人对话会话表：按组织 RLS 与 owner_member_id 严格本人隔离，默认保留 30 天';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_conversation"."id" IS '对话会话标识，带 asc_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_conversation"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_conversation"."owner_member_id" IS '对话所属成员标识（仅本人可见，不跨成员共享）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_conversation"."surface" IS '发起界面情境（workbench 个人工作台 | admin 管理控制台）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_conversation"."title" IS '对话摘要标题';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_conversation"."context_ref" IS '当前页面与对象情境引用（JSONB）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_conversation"."retention_expires_at" IS '对话保留到期时间（UTC，默认创建后 30 天）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_conversation"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_conversation"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_conversation"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_conversation"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "entry"."assistant_message" IS '情境感知助手消息与操作确认卡片记录表：保存只读来源、待确认操作卡片与团队 API 计费用量';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."id" IS '助手消息标识，带 asm_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."conversation_id" IS '所属对话会话标识（关联 entry.assistant_conversation.id）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."owner_member_id" IS '消息所属成员标识（仅本人可见）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."role" IS '消息角色（user 用户 | assistant 助手）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."content" IS '消息正文内容';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."sources" IS '回答引用的数据来源链接列表（JSONB）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."pending_action_card" IS '修改类或双人确认操作生成的结构化确认/草拟提议卡片（JSONB，可空）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."untrusted_context_blocked" IS '是否检出并阻断了来自不可信工单或外部数据的注入指令';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."model_provider" IS '本次助手调用使用的模型厂商标识（经 TokenHub）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."model_id" IS '本次助手调用使用的模型标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."prompt_tokens" IS '输入提示词 token 消耗数';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."completion_tokens" IS '输出补全 token 消耗数';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."estimated_cost_usd" IS '按团队 API 计费估算成本（美元，numeric(18,6)）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "entry"."assistant_message"."version" IS '乐观锁版本号';
