ALTER TABLE identity.member VALIDATE CONSTRAINT ck_member_title;
--> statement-breakpoint
ALTER TABLE identity.team_department VALIDATE CONSTRAINT ck_department_parent;
--> statement-breakpoint
ALTER TABLE identity.team_department VALIDATE CONSTRAINT ck_department_source;
--> statement-breakpoint
ALTER TABLE identity.team_department VALIDATE CONSTRAINT fk_department_parent;
--> statement-breakpoint
ALTER TABLE identity.team_department VALIDATE CONSTRAINT fk_department_lead;
--> statement-breakpoint
ALTER TABLE identity.invitation VALIDATE CONSTRAINT ck_invitation_role_codes;
--> statement-breakpoint
ALTER TABLE identity.team VALIDATE CONSTRAINT fk_team_lead;
