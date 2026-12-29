ALTER TABLE identity.team ADD COLUMN logo_png text;
--> statement-breakpoint
ALTER TABLE identity.team ADD CONSTRAINT ck_team_logo_png_size CHECK (octet_length(logo_png) <= 174764) NOT VALID;
--> statement-breakpoint
COMMENT ON COLUMN identity.team.logo_png IS '团队自定义 PNG 标志的 Base64 编码，未设置时使用默认品牌标志';
