-- Plugin migrations run in a transaction, so CONCURRENTLY is not available.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_budget_release_pending_execution
  ON governance.budget_release (org_id, work_id, execution_id)
  WHERE status = 'pending' AND execution_id IS NOT NULL;
