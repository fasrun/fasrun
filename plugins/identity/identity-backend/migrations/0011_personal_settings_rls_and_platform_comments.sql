-- Row-level security (ENABLE + FORCE) for personal settings tables and full table/column comments for all SF-8 T003 additions (D-3, R-identity-008, R-identity-009).
ALTER TABLE "identity"."member_preference" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."member_preference" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "member_preference_org_isolation" ON "identity"."member_preference"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "identity"."personal_access_token" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."personal_access_token" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "personal_access_token_org_isolation" ON "identity"."personal_access_token"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
ALTER TABLE "identity"."authorized_client" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity"."authorized_client" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "authorized_client_org_isolation" ON "identity"."authorized_client"
  USING (org_id = current_setting('fasrun.org_id', true))
  WITH CHECK (org_id = current_setting('fasrun.org_id', true));
--> statement-breakpoint
COMMENT ON COLUMN "identity"."organization"."archived_at" IS '归档时间（UTC），归档后业务数据保留至清理到期时间，审计与授权记录永不删除';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."organization"."retention_cleanup_after" IS '归档组织业务数据允许清理的最早时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."organization"."max_pat_days" IS '组织级个人访问令牌最大有效期（天，1-90，默认 90）';
--> statement-breakpoint
COMMENT ON TABLE "identity"."member_preference" IS '成员个人偏好表：存储时区、主题与默认范围，不回写身份系统';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member_preference"."id" IS '个人偏好标识，带 mpr_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member_preference"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member_preference"."member_id" IS '所属成员标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member_preference"."timezone" IS 'IANA 时区名称（默认 Asia/Shanghai）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member_preference"."theme" IS '界面主题偏好（light | dark | system）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member_preference"."default_org_id" IS '工作台默认进入的组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member_preference"."default_team_id" IS '工作台默认进入的团队标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member_preference"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member_preference"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member_preference"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."member_preference"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "identity"."personal_access_token" IS '个人访问令牌表：上限不超过 90 天，仅存 SHA-256 哈希与前缀，退出登录不吊销';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."id" IS '个人访问令牌标识，带 pat_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."member_id" IS '归属成员标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."name" IS '令牌可读名称';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."token_prefix" IS '令牌非敏感前缀（用于界面展示与排障）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."token_hash" IS '令牌明文的 SHA-256 十六进制哈希，严禁存储明文';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."scopes" IS '令牌限定权限点数组 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."expires_at" IS '令牌过期时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."revoked_at" IS '令牌吊销时间（UTC），非空即立即失效';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."last_used_at" IS '令牌最近一次鉴权使用时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."personal_access_token"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "identity"."authorized_client" IS '已授权客户端表：记录成员显式批准的 OAuth/MCP 客户端，退出登录不吊销，离职全量吊销';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorized_client"."id" IS '已授权客户端记录标识，带 acl_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorized_client"."org_id" IS '所属组织标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorized_client"."member_id" IS '授权成员标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorized_client"."client_id" IS '客户端标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorized_client"."client_name" IS '客户端展示名称';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorized_client"."scopes" IS '授予客户端的权限范围数组 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorized_client"."granted_at" IS '首次授权时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorized_client"."last_used_at" IS '最近使用时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorized_client"."revoked_at" IS '吊销时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorized_client"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorized_client"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorized_client"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."authorized_client"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "identity"."platform_setting" IS '平台级配置表（无 org_id 例外）：存储五类平台配置与已开通组织平台索引';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_setting"."id" IS '平台配置记录标识，带 pls_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_setting"."setting_key" IS '配置唯一键（如 platform_settings、organization_registry）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_setting"."payload" IS '结构化配置负载 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_setting"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_setting"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_setting"."created_by" IS '最后修改的平台管理员标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_setting"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "identity"."platform_release_record" IS '平台版本与升级放行记录表（无 org_id 例外）：记录组件版本、节点兼容范围与验证环境验收门禁';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."id" IS '版本记录标识，带 plr_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."component_version" IS '目标发布版本号（语义化版本）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."release_type" IS '版本类型（patch | minor | major），次/主版本放行需验证环境通过';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."min_node_version" IS '要求的最低执行节点版本';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."max_node_version" IS '允许的最高执行节点版本（可空）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."staging_acceptance_status" IS '验证环境验收状态（not_run | failed | passed）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."staging_acceptance_ref" IS '验证环境验收记录链接或摘要标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."staging_accepted_at" IS '验证环境验收通过时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."approval_status" IS '放行状态（draft | approved | rolled_out | rejected）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."approved_by" IS '放行操作的平台管理员标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."approved_at" IS '放行时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."notes" IS '版本发布说明与变更摘要';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."created_by" IS '创建者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_release_record"."version" IS '乐观锁版本号';
--> statement-breakpoint
COMMENT ON TABLE "identity"."platform_backup_status" IS '平台备份与恢复健康状态表（无 org_id 例外）：记录全量备份、WAL 归档失败计数、演练与离线主密钥保管人';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_backup_status"."id" IS '备份状态记录标识，带 pbs_ 前缀的 ULID';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_backup_status"."last_full_backup_at" IS '最近一次成功全量备份时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_backup_status"."wal_archive_healthy" IS 'WAL 归档通道是否健康';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_backup_status"."wal_archive_failed_count" IS 'WAL 归档累计失败计数，大于 0 触发顶部告警';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_backup_status"."object_storage_last_backup_at" IS '对象存储最近一次增量备份时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_backup_status"."last_drill_at" IS '最近一次恢复演练时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_backup_status"."last_drill_status" IS '最近一次恢复演练结果（not_run | passed | failed）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_backup_status"."offline_key_custodians" IS '离线主密钥保管人列表 JSONB';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_backup_status"."notes" IS '运维备注与备份策略说明';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_backup_status"."created_at" IS '创建时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_backup_status"."updated_at" IS '最后更新时间（UTC）';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_backup_status"."created_by" IS '最后更新者标识';
--> statement-breakpoint
COMMENT ON COLUMN "identity"."platform_backup_status"."version" IS '乐观锁版本号';
