BEGIN;

REVOKE EXECUTE ON FUNCTION public.get_my_notifications(uuid, integer) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.mark_all_notifications_as_read() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_notifications(uuid, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mark_all_notifications_as_read() TO authenticated, service_role;

-- The Vault reader is provisioned separately on self-hosted installations.
DO $$
BEGIN
  IF to_regprocedure('public.get_firebase_secret()') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.get_firebase_secret() FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.get_firebase_secret() TO service_role;
  END IF;
  IF has_function_privilege('anon', 'public.get_my_notifications(uuid, integer)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.mark_all_notifications_as_read()', 'EXECUTE')
     OR coalesce(has_function_privilege('authenticated', to_regprocedure('public.get_firebase_secret()'), 'EXECUTE'), false) THEN
    RAISE EXCEPTION 'Apply this migration as the function owner or database administrator';
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
