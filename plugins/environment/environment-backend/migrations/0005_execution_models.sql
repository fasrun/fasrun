ALTER TABLE environment.execution_env_template ADD COLUMN IF NOT EXISTS model_routing jsonb;
--> statement-breakpoint
ALTER TABLE environment.execution_run
  ADD COLUMN IF NOT EXISTS requested_model text,
  ADD COLUMN IF NOT EXISTS resolved_model text,
  ADD COLUMN IF NOT EXISTS actual_model text,
  ADD COLUMN IF NOT EXISTS reasoning_effort text,
  ADD COLUMN IF NOT EXISTS model_tier text,
  ADD COLUMN IF NOT EXISTS model_routing_reason text;
--> statement-breakpoint
COMMENT ON COLUMN environment.execution_env_template.model_routing IS '执行环境模板的模型路由策略与各复杂度档位映射配置';
--> statement-breakpoint
COMMENT ON COLUMN environment.execution_run.requested_model IS '工作发起或模板显式指定的目标模型标识';
--> statement-breakpoint
COMMENT ON COLUMN environment.execution_run.resolved_model IS '调度路由器最终解析下发给执行器的模型标识';
--> statement-breakpoint
COMMENT ON COLUMN environment.execution_run.actual_model IS '执行器流事件或模型网关实际回报的生效模型标识';
--> statement-breakpoint
COMMENT ON COLUMN environment.execution_run.reasoning_effort IS '本次执行生效的推理强度档位（low | medium | high | xhigh）';
--> statement-breakpoint
COMMENT ON COLUMN environment.execution_run.model_tier IS '本次执行命中的模型路由档位（fast | balanced | frontier | explicit | cli_default）';
--> statement-breakpoint
COMMENT ON COLUMN environment.execution_run.model_routing_reason IS '人类可读的模型选择与路由决策依据说明';
