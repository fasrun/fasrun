ALTER TABLE identity.organization ADD COLUMN logo_png text, ADD COLUMN timezone text NOT NULL DEFAULT 'Asia/Shanghai';
--> statement-breakpoint
ALTER TABLE identity.organization ADD CONSTRAINT ck_organization_logo_png_size CHECK (octet_length(logo_png) <= 174764) NOT VALID,
 ADD CONSTRAINT ck_organization_timezone_length CHECK (char_length(timezone) BETWEEN 1 AND 80) NOT VALID;
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.logo_png IS '组织自定义 PNG 标志的 Base64 编码';
--> statement-breakpoint
COMMENT ON COLUMN identity.organization.timezone IS '尚未设置个人偏好时默认使用的 IANA 时区';
