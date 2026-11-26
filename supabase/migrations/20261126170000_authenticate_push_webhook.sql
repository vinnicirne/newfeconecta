BEGIN;

SELECT vault.create_secret(
  encode(extensions.gen_random_bytes(32), 'hex'),
  'send_push_webhook_token',
  'Private token used by the notifications INSERT trigger'
)
WHERE NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'send_push_webhook_token');

CREATE OR REPLACE FUNCTION public.check_push_webhook_token(candidate text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name = 'send_push_webhook_token' AND decrypted_secret = candidate
  );
$$;

REVOKE ALL ON FUNCTION public.check_push_webhook_token(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_push_webhook_token(text) TO service_role;

-- Preserve the existing gateway URL and Authorization header on self-hosted installs.
DO $$
DECLARE
  trigger_function regprocedure := to_regprocedure('public.invoke_send_push()');
  definition text;
  updated text;
BEGIN
  IF trigger_function IS NULL THEN RETURN; END IF;
  definition := pg_get_functiondef(trigger_function);
  IF position('x-feconecta-push-token' IN definition) > 0 THEN RETURN; END IF;

  updated := regexp_replace(definition, '(?m)^( *headers := .*::jsonb), *$',
    $replacement$\1 || jsonb_build_object('x-feconecta-push-token', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'send_push_webhook_token')),$replacement$);

  IF updated = definition THEN
    RAISE EXCEPTION 'The existing send-push trigger header needs to be configured for the private token';
  END IF;
  EXECUTE updated;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
