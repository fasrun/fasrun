ALTER TABLE entry.user_search_history ADD COLUMN team_id text;
--> statement-breakpoint
COMMENT ON COLUMN entry.user_search_history.team_id IS 'Active team at query or visit time, null for organization scope';
--> statement-breakpoint
ALTER TABLE entry.search_document ADD COLUMN links jsonb NOT NULL DEFAULT '{}'::jsonb;
--> statement-breakpoint
COMMENT ON COLUMN entry.search_document.links IS 'Navigation references and searchable business identifiers only';
--> statement-breakpoint
-- squawk-ignore ban-drop-constraint
ALTER TABLE entry.search_document DROP CONSTRAINT ck_search_document_entity_type;
--> statement-breakpoint
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE entry.search_document ADD CONSTRAINT ck_search_document_entity_type CHECK (entity_type in ('work', 'execution', 'spec', 'repo', 'member', 'page', 'node', 'connector', 'template', 'drift', 'todo', 'observation', 'proposal', 'review'));
--> statement-breakpoint
-- squawk-ignore ban-drop-constraint
ALTER TABLE entry.user_search_history DROP CONSTRAINT ck_user_search_history_entity_type;
--> statement-breakpoint
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE entry.user_search_history ADD CONSTRAINT ck_user_search_history_entity_type CHECK (entity_type in ('work', 'execution', 'spec', 'repo', 'member', 'page', 'node', 'connector', 'template', 'drift', 'todo', 'observation', 'proposal', 'review'));
--> statement-breakpoint
-- The transaction and RLS context of the source write are retained. Only explicit metadata is projected.
CREATE FUNCTION entry.project_document(tenant text, kind text, entity text, label text, heading text, state text, team text, permission text, refs jsonb)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO entry.search_document AS d (id, org_id, entity_type, entity_id, code, title, status, team_id, required_permission, links, created_by)
  VALUES ('srd_' || upper(left(md5(tenant || ':' || kind || ':' || entity),26)), tenant, kind, entity,
          left(label,120), left(coalesce(nullif(heading,''),label),300), state, team, permission, refs, 'metadata-index')
  ON CONFLICT (org_id, entity_type, entity_id) DO UPDATE
  SET code=excluded.code, title=excluded.title, status=excluded.status, team_id=excluded.team_id,
      required_permission=excluded.required_permission, links=excluded.links || jsonb_strip_nulls(jsonb_build_object('ticket',d.links->'ticket')),
      updated_at=now(), version=d.version+1;
$$;
--> statement-breakpoint
CREATE FUNCTION entry.sync_display_document() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    DELETE FROM entry.search_document WHERE org_id=OLD.org_id AND entity_type=TG_ARGV[0] AND entity_id=OLD.id;
    RETURN OLD;
  END IF;
  CASE TG_TABLE_SCHEMA || '.' || TG_TABLE_NAME
    WHEN 'orchestration.work' THEN PERFORM entry.project_document(NEW.org_id, 'work', NEW.id, NEW.work_key, NEW.title, NEW.status, NEW.team_id, 'work.view', jsonb_build_object('repo',NEW.repo,'source',substring(NEW.source_event_key from '^(?:github:issue:|jira:issue:|gitlab:issue:)([a-zA-Z0-9_./-]+[#!-][0-9]+)$'),'provider',split_part(NEW.source_event_key,':',1)));
    WHEN 'environment.execution_run' THEN PERFORM entry.project_document(NEW.org_id, 'execution', NEW.id, NEW.execution_code, NEW.executor_key, NEW.status, NEW.team_id, 'work.view', jsonb_build_object('workId',NEW.work_id,'nodeId',NEW.node_id));
    WHEN 'environment.execution_node' THEN PERFORM entry.project_document(NEW.org_id, 'node', NEW.id, NEW.node_code, NEW.name, NEW.status, NULL, 'work.view', jsonb_build_object('teams',NEW.team_ids,'owner',NEW.owner_member_id));
    WHEN 'environment.execution_env_template' THEN PERFORM entry.project_document(NEW.org_id, 'template', NEW.id, NEW.template_code, NEW.name, 'active', NULL, 'env_template.manage', '{}'::jsonb);
    WHEN 'knowledge.repo_setting' THEN PERFORM entry.project_document(NEW.org_id, 'repo', NEW.id, NEW.repo, NEW.repo, 'active', NEW.team_id, 'work.view', jsonb_build_object('repo',NEW.repo));
    WHEN 'spec.drift_finding' THEN PERFORM entry.project_document(NEW.org_id, 'drift', NEW.id, NEW.drift_code, NEW.title, NEW.status, NULL, 'work.view', jsonb_build_object('repo',NEW.repo,'workId',NEW.linked_work_id));
    WHEN 'spec.current_spec_index' THEN PERFORM entry.project_document(NEW.org_id, 'spec', NEW.id, NEW.capability, NEW.capability, 'active', NULL, 'work.view', jsonb_build_object('repo',NEW.repo,'capability',NEW.capability,'codes',coalesce((select jsonb_agg(e->>'id') from jsonb_array_elements(NEW.search_entries) e where e->>'id' ~ '^(R|TC)-'),'[]'::jsonb)));
    WHEN 'entry.todo_item' THEN PERFORM entry.project_document(NEW.org_id, 'todo', NEW.id, NEW.todo_code, NEW.title, NEW.status, NEW.team_id, 'work.view', jsonb_build_object('workId',NEW.work_id,'assignees',NEW.assignee_member_ids));
    WHEN 'orchestration.proactive_observation' THEN PERFORM entry.project_document(NEW.org_id, 'observation', NEW.id, NEW.observation_code, NEW.title, NEW.status, NEW.team_id, 'automation.manage', jsonb_build_object('workId',NEW.converted_work_id));
    WHEN 'governance.plugin_review_request' THEN PERFORM entry.project_document(NEW.org_id, 'review', NEW.id, NEW.review_code, NEW.plugin_name, NEW.status, NULL, 'plugin.security_review', '{}'::jsonb);
    WHEN 'governance.security_policy_proposal' THEN PERFORM entry.project_document(NEW.org_id, 'proposal', NEW.id, NEW.proposal_code, NEW.name, NEW.status, NULL, 'policy.propose', '{}'::jsonb);
    WHEN 'knowledge.change_proposal' THEN PERFORM entry.project_document(NEW.org_id, 'proposal', NEW.id, NEW.proposal_code, NEW.title, NEW.status, NULL, 'knowledge.edit', '{}'::jsonb);
    WHEN 'connect.external_integration' THEN PERFORM entry.project_document(NEW.org_id, 'connector', NEW.id, NEW.connector_code, NEW.name, NEW.health_status, NULL, 'integration.manage', '{}'::jsonb);
  END CASE;
  RETURN NEW;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF to_regclass('orchestration.work') IS NOT NULL THEN
    CREATE TRIGGER index_display_metadata AFTER INSERT OR UPDATE OR DELETE ON orchestration.work
      FOR EACH ROW EXECUTE FUNCTION entry.sync_display_document('work');
    PERFORM entry.project_document(r.org_id, 'work', r.id, r.work_key, r.title, r.status, r.team_id, 'work.view', jsonb_build_object('repo',r.repo,'source',substring(r.source_event_key from '^(?:github:issue:|jira:issue:|gitlab:issue:)([a-zA-Z0-9_./-]+[#!-][0-9]+)$'),'provider',split_part(r.source_event_key,':',1))) FROM orchestration.work r;
  END IF;
  IF to_regclass('environment.execution_run') IS NOT NULL THEN
    CREATE TRIGGER index_display_metadata AFTER INSERT OR UPDATE OR DELETE ON environment.execution_run
      FOR EACH ROW EXECUTE FUNCTION entry.sync_display_document('execution');
    PERFORM entry.project_document(r.org_id, 'execution', r.id, r.execution_code, r.executor_key, r.status, r.team_id, 'work.view', jsonb_build_object('workId',r.work_id,'nodeId',r.node_id)) FROM environment.execution_run r;
  END IF;
  IF to_regclass('environment.execution_node') IS NOT NULL THEN
    CREATE TRIGGER index_display_metadata AFTER INSERT OR UPDATE OR DELETE ON environment.execution_node
      FOR EACH ROW EXECUTE FUNCTION entry.sync_display_document('node');
    PERFORM entry.project_document(r.org_id, 'node', r.id, r.node_code, r.name, r.status, NULL, 'work.view', jsonb_build_object('teams',r.team_ids,'owner',r.owner_member_id)) FROM environment.execution_node r;
  END IF;
  IF to_regclass('environment.execution_env_template') IS NOT NULL THEN
    CREATE TRIGGER index_display_metadata AFTER INSERT OR UPDATE OR DELETE ON environment.execution_env_template
      FOR EACH ROW EXECUTE FUNCTION entry.sync_display_document('template');
    PERFORM entry.project_document(r.org_id, 'template', r.id, r.template_code, r.name, 'active', NULL, 'env_template.manage', '{}'::jsonb) FROM environment.execution_env_template r;
  END IF;
  IF to_regclass('knowledge.repo_setting') IS NOT NULL THEN
    CREATE TRIGGER index_display_metadata AFTER INSERT OR UPDATE OR DELETE ON knowledge.repo_setting
      FOR EACH ROW EXECUTE FUNCTION entry.sync_display_document('repo');
    PERFORM entry.project_document(r.org_id, 'repo', r.id, r.repo, r.repo, 'active', r.team_id, 'work.view', jsonb_build_object('repo',r.repo)) FROM knowledge.repo_setting r;
  END IF;
  IF to_regclass('spec.drift_finding') IS NOT NULL THEN
    CREATE TRIGGER index_display_metadata AFTER INSERT OR UPDATE OR DELETE ON spec.drift_finding
      FOR EACH ROW EXECUTE FUNCTION entry.sync_display_document('drift');
    PERFORM entry.project_document(r.org_id, 'drift', r.id, r.drift_code, r.title, r.status, NULL, 'work.view', jsonb_build_object('repo',r.repo,'workId',r.linked_work_id)) FROM spec.drift_finding r;
  END IF;
  IF to_regclass('spec.current_spec_index') IS NOT NULL THEN
    CREATE TRIGGER index_display_metadata AFTER INSERT OR UPDATE OR DELETE ON spec.current_spec_index
      FOR EACH ROW EXECUTE FUNCTION entry.sync_display_document('spec');
    PERFORM entry.project_document(r.org_id, 'spec', r.id, r.capability, r.capability, 'active', NULL, 'work.view', jsonb_build_object('repo',r.repo,'capability',r.capability,'codes',coalesce((select jsonb_agg(e->>'id') from jsonb_array_elements(r.search_entries) e where e->>'id' ~ '^(R|TC)-'),'[]'::jsonb))) FROM spec.current_spec_index r;
  END IF;
  IF to_regclass('entry.todo_item') IS NOT NULL THEN
    CREATE TRIGGER index_display_metadata AFTER INSERT OR UPDATE OR DELETE ON entry.todo_item
      FOR EACH ROW EXECUTE FUNCTION entry.sync_display_document('todo');
    PERFORM entry.project_document(r.org_id, 'todo', r.id, r.todo_code, r.title, r.status, r.team_id, 'work.view', jsonb_build_object('workId',r.work_id,'assignees',r.assignee_member_ids)) FROM entry.todo_item r;
  END IF;
  IF to_regclass('orchestration.proactive_observation') IS NOT NULL THEN
    CREATE TRIGGER index_display_metadata AFTER INSERT OR UPDATE OR DELETE ON orchestration.proactive_observation
      FOR EACH ROW EXECUTE FUNCTION entry.sync_display_document('observation');
    PERFORM entry.project_document(r.org_id, 'observation', r.id, r.observation_code, r.title, r.status, r.team_id, 'automation.manage', jsonb_build_object('workId',r.converted_work_id)) FROM orchestration.proactive_observation r;
  END IF;
  IF to_regclass('governance.plugin_review_request') IS NOT NULL THEN
    CREATE TRIGGER index_display_metadata AFTER INSERT OR UPDATE OR DELETE ON governance.plugin_review_request
      FOR EACH ROW EXECUTE FUNCTION entry.sync_display_document('review');
    PERFORM entry.project_document(r.org_id, 'review', r.id, r.review_code, r.plugin_name, r.status, NULL, 'plugin.security_review', '{}'::jsonb) FROM governance.plugin_review_request r;
  END IF;
  IF to_regclass('governance.security_policy_proposal') IS NOT NULL THEN
    CREATE TRIGGER index_display_metadata AFTER INSERT OR UPDATE OR DELETE ON governance.security_policy_proposal
      FOR EACH ROW EXECUTE FUNCTION entry.sync_display_document('proposal');
    PERFORM entry.project_document(r.org_id, 'proposal', r.id, r.proposal_code, r.name, r.status, NULL, 'policy.propose', '{}'::jsonb) FROM governance.security_policy_proposal r;
  END IF;
  IF to_regclass('knowledge.change_proposal') IS NOT NULL THEN
    CREATE TRIGGER index_display_metadata AFTER INSERT OR UPDATE OR DELETE ON knowledge.change_proposal
      FOR EACH ROW EXECUTE FUNCTION entry.sync_display_document('proposal');
    PERFORM entry.project_document(r.org_id, 'proposal', r.id, r.proposal_code, r.title, r.status, NULL, 'knowledge.edit', '{}'::jsonb) FROM knowledge.change_proposal r;
  END IF;
END $$;
