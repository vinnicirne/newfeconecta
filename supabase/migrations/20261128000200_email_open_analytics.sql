BEGIN;

ALTER TABLE public.email_logs
  ADD COLUMN IF NOT EXISTS opened_at timestamptz,
  ADD COLUMN IF NOT EXISTS subject text,
  ADD COLUMN IF NOT EXISTS open_tracking_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.email_logs DROP CONSTRAINT IF EXISTS email_logs_status_check;
ALTER TABLE public.email_logs ADD CONSTRAINT email_logs_status_check
  CHECK (status IN ('sending', 'success', 'sent', 'delivered', 'error', 'failed')) NOT VALID;

DROP POLICY IF EXISTS "Admins podem ver logs de emails" ON public.email_logs;
CREATE POLICY "Admins podem ver logs de emails" ON public.email_logs
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND role IN ('admin', 'superadmin'))
  );

GRANT SELECT ON public.email_logs TO authenticated;

CREATE INDEX IF NOT EXISTS email_logs_sent_at_id_idx ON public.email_logs (sent_at DESC, id DESC);

CREATE OR REPLACE FUNCTION public.email_open_summary(p_since timestamptz)
RETURNS TABLE (template_key text, sent bigint, tracked bigint, opened bigint, legacy_opened bigint, failed bigint)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT l.template_key,
    count(*) FILTER (WHERE l.status IN ('success', 'sent', 'delivered')),
    count(*) FILTER (WHERE l.status IN ('success', 'sent', 'delivered') AND l.open_tracking_enabled),
    count(*) FILTER (WHERE l.status IN ('success', 'sent', 'delivered') AND l.open_tracking_enabled AND l.opened_at IS NOT NULL),
    count(*) FILTER (WHERE l.status IN ('success', 'sent', 'delivered') AND NOT l.open_tracking_enabled AND l.opened_at IS NOT NULL),
    count(*) FILTER (WHERE l.status IN ('error', 'failed'))
  FROM public.email_logs AS l
  WHERE l.sent_at >= p_since
  GROUP BY l.template_key;
$$;

REVOKE ALL ON FUNCTION public.email_open_summary(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_open_summary(timestamptz) TO authenticated;
NOTIFY pgrst, 'reload schema';

COMMIT;
