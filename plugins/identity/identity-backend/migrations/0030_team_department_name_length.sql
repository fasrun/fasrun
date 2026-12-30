SET LOCAL lock_timeout = '3s';
--> statement-breakpoint
-- Widen 1..80 to 1..255 atomically. Existing rows meet the stricter check.
-- squawk-ignore ban-drop-constraint
ALTER TABLE identity.team_department DROP CONSTRAINT ck_team_department_name,
  ADD CONSTRAINT ck_team_department_name CHECK (char_length(trim(name)) BETWEEN 1 AND 255) NOT VALID;
