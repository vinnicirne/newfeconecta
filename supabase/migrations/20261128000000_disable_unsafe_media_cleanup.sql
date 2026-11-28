BEGIN;

-- Deactivate the legacy job before retiring its SQL deletion function.
DO $$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'cleanup-orphan-media' AND database = current_database();
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.cleanup_orphan_media();

COMMIT;
