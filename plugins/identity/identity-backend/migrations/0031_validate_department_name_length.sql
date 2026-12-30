SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
ALTER TABLE identity.team_department VALIDATE CONSTRAINT ck_team_department_name;
