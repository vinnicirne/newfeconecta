BEGIN;

CREATE OR REPLACE FUNCTION public.enqueue_admin_broadcast(
  p_campaign_id uuid, p_audience text, p_title text, p_body text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  title_input text := pg_catalog.btrim(p_title);
  body_input text := pg_catalog.btrim(p_body);
  queued_count integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = actor AND role IN ('admin', 'superadmin')
  ) THEN
    RAISE EXCEPTION 'Acesso restrito à administração' USING ERRCODE = '42501';
  END IF;

  IF p_campaign_id IS NULL OR p_audience IS NULL OR p_audience NOT IN ('all', 'members', 'leaders')
     OR title_input IS NULL OR pg_catalog.char_length(title_input) NOT BETWEEN 1 AND 60
     OR body_input IS NULL OR pg_catalog.char_length(body_input) NOT BETWEEN 1 AND 140 THEN
    RAISE EXCEPTION 'Parâmetros de notificação inválidos' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('admin_push_id:' || p_campaign_id::text, 0));
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'admin_push:' || p_audience || ':' || title_input || ':' || body_input, 0
  ));

  SELECT (metadata->>'users_count')::integer INTO queued_count
  FROM public.system_errors
  WHERE module = 'admin_push' AND metadata->>'dispatch_status' = 'queued'
    AND (
      metadata->>'campaign_id' = p_campaign_id::text
      OR (
        created_at >= now() - interval '60 seconds'
        AND metadata->>'audience_type' = p_audience
        AND metadata->>'title' = title_input
        AND metadata->>'snippet' = body_input
      )
    )
  LIMIT 1;
  IF FOUND THEN
    RETURN queued_count;
  END IF;

  INSERT INTO public.notifications (
    recipient_id, profile_id, user_id, sender_id, type, title, content, is_read, priority, metadata
  )
  SELECT p.id, p.id, p.id, actor, 'broadcast', title_input, body_input, false, 'high',
    pg_catalog.jsonb_build_object('push_banner', true, 'sound', 'default', 'campaign_id', p_campaign_id, 'segment', p_audience)
  FROM public.profiles AS p
  WHERE p_audience = 'all'
     OR (p_audience = 'members' AND p.role = 'user')
     OR (p_audience = 'leaders' AND p.role::text IN ('admin', 'superadmin', 'pastor', 'leader'));

  GET DIAGNOSTICS queued_count = ROW_COUNT;
  IF queued_count > 0 THEN
    INSERT INTO public.system_errors (module, error_message, metadata)
    VALUES ('admin_push', '[BROADCAST] ' || title_input, pg_catalog.jsonb_build_object(
      'title', title_input, 'snippet', body_input, 'users_count', queued_count,
      'audience_type', p_audience, 'campaign_id', p_campaign_id, 'dispatch_status', 'queued'
    ));
  END IF;
  RETURN queued_count;
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_admin_broadcast(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_admin_broadcast(uuid, text, text, text) TO authenticated;
NOTIFY pgrst, 'reload schema';

COMMIT;
