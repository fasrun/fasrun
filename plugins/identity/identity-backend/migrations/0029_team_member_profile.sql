SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
ALTER TABLE identity.team_member
  ADD COLUMN company_name text,
  ADD COLUMN employee_number text;
--> statement-breakpoint
COMMENT ON COLUMN identity.team_member.company_name IS '当前团队内的成员公司名称';
--> statement-breakpoint
COMMENT ON COLUMN identity.team_member.employee_number IS '当前团队内的成员工号，不用于登录';
