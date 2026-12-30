SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
COMMENT ON COLUMN identity.member.suspended IS '成员是否被禁用。禁用时 deactivated_at 必须非空，不可参与自动工作预授权或计入团队活跃人数';
