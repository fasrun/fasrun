SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
ALTER TABLE entry.assistant_conversation
  ADD COLUMN scope_kind TEXT NOT NULL DEFAULT 'personal' CONSTRAINT ck_assistant_conversation_scope_kind CHECK (scope_kind IN ('personal','work_session')),
  ADD COLUMN team_id TEXT,
  ADD COLUMN work_id TEXT CONSTRAINT ck_assistant_conversation_scope_work CHECK (
    (scope_kind = 'personal' AND work_id IS NULL) OR
    (scope_kind = 'work_session' AND work_id IS NOT NULL AND team_id IS NOT NULL)
  ),
  ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CONSTRAINT ck_assistant_conversation_status CHECK (status IN ('active','archived')),
  ADD COLUMN pinned_gate_id TEXT;
--> statement-breakpoint
COMMENT ON TABLE entry.assistant_conversation IS '助手个人对话与工作协同会话';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_conversation.scope_kind IS '助手个人对话与工作协同会话 · scope_kind (personal|work_session)';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_conversation.team_id IS '助手个人对话与工作协同会话 · team_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_conversation.work_id IS '助手个人对话与工作协同会话 · work_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_conversation.status IS '助手个人对话与工作协同会话 · status (active|archived)';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_conversation.pinned_gate_id IS '助手个人对话与工作协同会话 · pinned_gate_id';
--> statement-breakpoint
-- Transactional Drizzle migrations cannot use CONCURRENTLY. The ALTER already holds the table lock.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_assistant_conv_work_session ON entry.assistant_conversation (org_id,work_id) WHERE scope_kind = 'work_session' AND status = 'active';
--> statement-breakpoint
-- Transactional Drizzle migrations cannot use CONCURRENTLY. The ALTER already holds the table lock.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_assistant_conv_team_scope ON entry.assistant_conversation (org_id,team_id,scope_kind,updated_at);
--> statement-breakpoint
ALTER TABLE entry.assistant_message
  ADD COLUMN author_kind TEXT NOT NULL DEFAULT 'human' CONSTRAINT ck_assistant_message_author_kind CHECK (author_kind IN ('human','main_bot','persona','employee','system_event')),
  ADD COLUMN author_member_id TEXT,
  ADD COLUMN author_persona_id TEXT,
  ADD COLUMN author_employee_id TEXT,
  ADD COLUMN message_kind TEXT NOT NULL DEFAULT 'chat' CONSTRAINT ck_assistant_message_message_kind CHECK (message_kind IN ('chat','tool_trace','action_card','gate_card','gate_decision','execution_event','artifact_ref')),
  ADD COLUMN visibility TEXT NOT NULL DEFAULT 'session' CONSTRAINT ck_assistant_message_visibility CHECK (visibility IN ('session','private_only')),
  ADD COLUMN attachments JSONB NOT NULL DEFAULT '[]'::jsonb CONSTRAINT ck_assistant_message_attachments CHECK (jsonb_typeof(attachments) = 'array'),
  ADD COLUMN tool_calls JSONB NOT NULL DEFAULT '[]'::jsonb CONSTRAINT ck_assistant_message_tool_calls CHECK (jsonb_typeof(tool_calls) = 'array'),
  ADD COLUMN mentions JSONB NOT NULL DEFAULT '[]'::jsonb CONSTRAINT ck_assistant_message_mentions CHECK (jsonb_typeof(mentions) = 'array'),
  ADD COLUMN linked_todo_id TEXT,
  ADD COLUMN linked_gate_id TEXT,
  ADD COLUMN linked_step_run_id TEXT,
  ADD COLUMN reply_to_message_id TEXT;
--> statement-breakpoint
COMMENT ON TABLE entry.assistant_message IS '助手消息与协同时间线';
--> statement-breakpoint
UPDATE entry.assistant_message SET author_kind = 'main_bot'
WHERE role = 'assistant' AND author_kind = 'human' AND author_member_id IS NULL;
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_message.author_kind IS '助手消息与协同时间线 · author_kind (human|main_bot|persona|employee|system_event)';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_message.author_member_id IS '助手消息与协同时间线 · author_member_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_message.author_persona_id IS '助手消息与协同时间线 · author_persona_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_message.author_employee_id IS '助手消息与协同时间线 · author_employee_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_message.message_kind IS '助手消息与协同时间线 · message_kind (chat|tool_trace|action_card|gate_card|gate_decision|execution_event|artifact_ref)';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_message.visibility IS '助手消息与协同时间线 · visibility (session|private_only)';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_message.attachments IS '助手消息与协同时间线 · attachments';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_message.tool_calls IS '助手消息与协同时间线 · tool_calls';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_message.mentions IS '助手消息与协同时间线 · mentions';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_message.linked_todo_id IS '助手消息与协同时间线 · linked_todo_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_message.linked_gate_id IS '助手消息与协同时间线 · linked_gate_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_message.linked_step_run_id IS '助手消息与协同时间线 · linked_step_run_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_message.reply_to_message_id IS '助手消息与协同时间线 · reply_to_message_id';
--> statement-breakpoint
-- Transactional Drizzle migrations cannot use CONCURRENTLY. The ALTER already holds the table lock.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_assistant_msg_linked_todo ON entry.assistant_message (org_id,linked_todo_id) WHERE linked_todo_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE entry.session_participant (
  id TEXT NOT NULL CONSTRAINT pk_session_participant PRIMARY KEY CONSTRAINT ck_session_participant_id CHECK (id ~ '^spt_[0-9A-HJKMNP-TV-Z]{26}$'),
  org_id TEXT NOT NULL CONSTRAINT ck_session_participant_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  conversation_id TEXT NOT NULL CONSTRAINT ck_session_participant_conversation_id CHECK (conversation_id ~ '^asc_[0-9A-HJKMNP-TV-Z]{26}$') CONSTRAINT fk_session_participant_conversation REFERENCES entry.assistant_conversation(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'collaborator' CONSTRAINT ck_session_participant_role CHECK (role IN ('collaborator','owner','watcher')),
  last_read_message_id TEXT,
  last_seen_at TIMESTAMPTZ,
  muted BOOLEAN NOT NULL DEFAULT false,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CONSTRAINT ck_session_participant_version_positive CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE entry.session_participant ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE entry.session_participant FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY session_participant_org ON entry.session_participant USING (org_id = current_setting('fasrun.org_id', true)) WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE entry.session_participant IS '协同成员阅读状态，不作为访问授权';
--> statement-breakpoint
COMMENT ON COLUMN entry.session_participant.id IS '协同成员阅读状态，不作为访问授权 · id';
--> statement-breakpoint
COMMENT ON COLUMN entry.session_participant.org_id IS '协同成员阅读状态，不作为访问授权 · org_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.session_participant.conversation_id IS '协同成员阅读状态，不作为访问授权 · conversation_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.session_participant.member_id IS '协同成员阅读状态，不作为访问授权 · member_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.session_participant.role IS '协同成员阅读状态，不作为访问授权 · role (collaborator|owner|watcher)';
--> statement-breakpoint
COMMENT ON COLUMN entry.session_participant.last_read_message_id IS '协同成员阅读状态，不作为访问授权 · last_read_message_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.session_participant.last_seen_at IS '协同成员阅读状态，不作为访问授权 · last_seen_at';
--> statement-breakpoint
COMMENT ON COLUMN entry.session_participant.muted IS '协同成员阅读状态，不作为访问授权 · muted';
--> statement-breakpoint
COMMENT ON COLUMN entry.session_participant.joined_at IS '协同成员阅读状态，不作为访问授权 · joined_at';
--> statement-breakpoint
COMMENT ON COLUMN entry.session_participant.created_by IS '协同成员阅读状态，不作为访问授权 · created_by';
--> statement-breakpoint
COMMENT ON COLUMN entry.session_participant.version IS '协同成员阅读状态，不作为访问授权 · version';
--> statement-breakpoint
COMMENT ON COLUMN entry.session_participant.created_at IS '协同成员阅读状态，不作为访问授权 · created_at';
--> statement-breakpoint
COMMENT ON COLUMN entry.session_participant.updated_at IS '协同成员阅读状态，不作为访问授权 · updated_at';
--> statement-breakpoint
CREATE UNIQUE INDEX uq_session_participant_member ON entry.session_participant (org_id,conversation_id,member_id);
--> statement-breakpoint
CREATE TABLE entry.assistant_pending_action (
  id TEXT NOT NULL CONSTRAINT pk_assistant_pending_action PRIMARY KEY CONSTRAINT ck_assistant_pending_action_id CHECK (id ~ '^apa_[0-9A-HJKMNP-TV-Z]{26}$'),
  org_id TEXT NOT NULL CONSTRAINT ck_assistant_pending_action_org_id CHECK (org_id ~ '^org_[0-9A-HJKMNP-TV-Z]{26}$'),
  conversation_id TEXT NOT NULL CONSTRAINT ck_assistant_pending_action_conversation_id CHECK (conversation_id ~ '^asc_[0-9A-HJKMNP-TV-Z]{26}$') CONSTRAINT fk_assistant_pending_action_conversation REFERENCES entry.assistant_conversation(id) ON DELETE CASCADE,
  message_id TEXT NOT NULL CONSTRAINT ck_assistant_pending_action_message_id CHECK (message_id ~ '^asm_[0-9A-HJKMNP-TV-Z]{26}$') CONSTRAINT fk_assistant_pending_action_message REFERENCES entry.assistant_message(id) ON DELETE CASCADE,
  work_id TEXT,
  team_id TEXT,
  initiated_by_member_id TEXT NOT NULL,
  confirmer_policy TEXT NOT NULL DEFAULT 'initiator_only' CONSTRAINT ck_assistant_pending_action_confirmer_policy CHECK (confirmer_policy IN ('initiator_only','eligible_gate_approver')),
  kind TEXT NOT NULL DEFAULT 'confirm_action' CONSTRAINT ck_assistant_pending_action_kind CHECK (kind IN ('confirm_action','draft_proposal')),
  source TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  tool_version TEXT,
  persona_id TEXT,
  employee_id TEXT,
  target_object TEXT NOT NULL,
  parameters JSONB NOT NULL DEFAULT '{}'::jsonb CONSTRAINT ck_assistant_pending_action_parameters CHECK (jsonb_typeof(parameters) = 'object'),
  confirmation_token_hash TEXT NOT NULL,
  requires_second_approver BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'pending' CONSTRAINT ck_assistant_pending_action_status CHECK (status IN ('pending','claimed','confirmed','rejected','drafted','expired')),
  resolved_by_member_id TEXT,
  audit_actor_display TEXT,
  proposal_id TEXT,
  result JSONB NOT NULL DEFAULT '{}'::jsonb CONSTRAINT ck_assistant_pending_action_result CHECK (jsonb_typeof(result) = 'object'),
  expires_at TIMESTAMPTZ NOT NULL,
  created_by TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CONSTRAINT ck_assistant_pending_action_version_positive CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE entry.assistant_pending_action ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE entry.assistant_pending_action FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY assistant_pending_action_org ON entry.assistant_pending_action USING (org_id = current_setting('fasrun.org_id', true)) WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON TABLE entry.assistant_pending_action IS '助手操作确认与一次性认领凭证摘要';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.id IS '助手操作确认与一次性认领凭证摘要 · id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.org_id IS '助手操作确认与一次性认领凭证摘要 · org_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.conversation_id IS '助手操作确认与一次性认领凭证摘要 · conversation_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.message_id IS '助手操作确认与一次性认领凭证摘要 · message_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.work_id IS '助手操作确认与一次性认领凭证摘要 · work_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.team_id IS '助手操作确认与一次性认领凭证摘要 · team_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.initiated_by_member_id IS '助手操作确认与一次性认领凭证摘要 · initiated_by_member_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.confirmer_policy IS '助手操作确认与一次性认领凭证摘要 · confirmer_policy (initiator_only|eligible_gate_approver)';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.kind IS '助手操作确认与一次性认领凭证摘要 · kind (confirm_action|draft_proposal)';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.source IS '助手操作确认与一次性认领凭证摘要 · source';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.tool_name IS '助手操作确认与一次性认领凭证摘要 · tool_name';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.tool_version IS '助手操作确认与一次性认领凭证摘要 · tool_version';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.persona_id IS '助手操作确认与一次性认领凭证摘要 · persona_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.employee_id IS '助手操作确认与一次性认领凭证摘要 · employee_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.target_object IS '助手操作确认与一次性认领凭证摘要 · target_object';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.parameters IS '助手操作确认与一次性认领凭证摘要 · parameters';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.confirmation_token_hash IS '助手操作确认与一次性认领凭证摘要 · confirmation_token_hash';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.requires_second_approver IS '助手操作确认与一次性认领凭证摘要 · requires_second_approver';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.status IS '助手操作确认与一次性认领凭证摘要 · status (pending|claimed|confirmed|rejected|drafted|expired)';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.resolved_by_member_id IS '助手操作确认与一次性认领凭证摘要 · resolved_by_member_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.audit_actor_display IS '助手操作确认与一次性认领凭证摘要 · audit_actor_display';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.proposal_id IS '助手操作确认与一次性认领凭证摘要 · proposal_id';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.result IS '助手操作确认与一次性认领凭证摘要 · result';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.expires_at IS '助手操作确认与一次性认领凭证摘要 · expires_at';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.created_by IS '助手操作确认与一次性认领凭证摘要 · created_by';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.version IS '助手操作确认与一次性认领凭证摘要 · version';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.created_at IS '助手操作确认与一次性认领凭证摘要 · created_at';
--> statement-breakpoint
COMMENT ON COLUMN entry.assistant_pending_action.updated_at IS '助手操作确认与一次性认领凭证摘要 · updated_at';
--> statement-breakpoint
CREATE INDEX ix_assistant_action_conversation ON entry.assistant_pending_action (org_id,conversation_id,status);
--> statement-breakpoint
CREATE INDEX ix_assistant_action_work ON entry.assistant_pending_action (org_id,work_id,status);
