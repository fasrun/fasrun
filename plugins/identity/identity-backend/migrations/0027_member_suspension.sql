ALTER TABLE identity.member
  ADD COLUMN suspended boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT ck_member_suspended CHECK (NOT suspended OR deactivated_at IS NOT NULL);
