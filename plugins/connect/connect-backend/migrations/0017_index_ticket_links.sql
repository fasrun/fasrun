-- Keep only upstream identifying fields for the primary discussion. No body, author or credential data.
CREATE FUNCTION connect.ticket_reference(tenant text, discussion_ref text) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('provider',i.provider,'kind',i.kind,'repo',i.repo,'externalId',i.external_id,'externalNumber',i.external_number)
  FROM connect.discussion d JOIN connect.work_item i ON i.org_id=d.org_id AND i.id=d.work_item_id
  WHERE d.org_id=tenant AND d.id=discussion_ref;
$$;
--> statement-breakpoint
CREATE FUNCTION connect.refresh_ticket_reference(tenant text, work_ref text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE entry.search_document SET
    links=(links - 'ticket') || jsonb_strip_nulls(jsonb_build_object('ticket', (
      SELECT connect.ticket_reference(l.org_id,l.discussion_id)
      FROM orchestration.work_discussion_link l
      WHERE l.org_id=tenant AND l.work_id=work_ref AND l.role='primary'
      ORDER BY l.created_at DESC,l.id DESC LIMIT 1
    ))), updated_at=now(), version=version+1
  WHERE org_id=tenant AND entity_type='work' AND entity_id=work_ref;
END
$$;
--> statement-breakpoint
CREATE FUNCTION connect.index_ticket_reference() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='work_item' THEN
    PERFORM connect.refresh_ticket_reference(l.org_id,l.work_id)
      FROM connect.discussion d JOIN orchestration.work_discussion_link l
        ON d.org_id=l.org_id AND d.id=l.discussion_id
      WHERE d.org_id=NEW.org_id AND d.work_item_id=NEW.id AND l.role='primary';
    RETURN NEW;
  END IF;
  IF TG_OP<>'INSERT' AND OLD.role='primary' THEN
    PERFORM connect.refresh_ticket_reference(OLD.org_id,OLD.work_id);
  END IF;
  IF TG_OP<>'DELETE' AND NEW.role='primary' AND
     (TG_OP='INSERT' OR OLD.role<>'primary' OR (OLD.org_id,OLD.work_id)<>(NEW.org_id,NEW.work_id)) THEN
    PERFORM connect.refresh_ticket_reference(NEW.org_id,NEW.work_id);
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
DO $$
BEGIN
  IF to_regclass('entry.search_document') IS NULL THEN RETURN; END IF;
  IF to_regclass('connect.external_integration') IS NOT NULL THEN
    CREATE TRIGGER index_display_metadata AFTER INSERT OR UPDATE OR DELETE ON connect.external_integration
      FOR EACH ROW EXECUTE FUNCTION entry.sync_display_document('connector');
    PERFORM entry.project_document(r.org_id, 'connector', r.id, r.connector_code, r.name, r.health_status, NULL, 'integration.manage', '{}'::jsonb) FROM connect.external_integration r;
  END IF;
  IF to_regclass('orchestration.work_discussion_link') IS NOT NULL THEN
    CREATE TRIGGER index_ticket_reference AFTER INSERT OR UPDATE OR DELETE ON orchestration.work_discussion_link
      FOR EACH ROW EXECUTE FUNCTION connect.index_ticket_reference();
    CREATE TRIGGER reindex_ticket_reference AFTER UPDATE OF provider,repo,kind,external_id,external_number ON connect.work_item
      FOR EACH ROW EXECUTE FUNCTION connect.index_ticket_reference();
    PERFORM connect.refresh_ticket_reference(l.org_id,l.work_id)
      FROM (SELECT DISTINCT org_id,work_id FROM orchestration.work_discussion_link WHERE role='primary') l;
  END IF;
END $$;
