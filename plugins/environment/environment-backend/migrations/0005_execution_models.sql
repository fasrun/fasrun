ALTER TABLE environment.execution_env_template ADD COLUMN IF NOT EXISTS model_routing jsonb;
--> statement-breakpoint
ALTER TABLE environment.execution_run
  ADD COLUMN IF NOT EXISTS requested_model text,
  ADD COLUMN IF NOT EXISTS resolved_model text,
  ADD COLUMN IF NOT EXISTS actual_model text,
  ADD COLUMN IF NOT EXISTS reasoning_effort text,
  ADD COLUMN IF NOT EXISTS model_tier text,
  ADD COLUMN IF NOT EXISTS model_routing_reason text;
