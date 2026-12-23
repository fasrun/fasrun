ALTER TABLE "environment"."execution_node" ADD COLUMN "settings_revision" integer NOT NULL DEFAULT 0;
--> statement-breakpoint
COMMENT ON COLUMN "environment"."execution_node"."settings_revision" IS '节点主人配置版本，0 时采用节点声明，保存后重连保留团队与调用方式';
