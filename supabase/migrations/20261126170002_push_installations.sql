BEGIN;

CREATE TABLE public.push_installations (
  installation_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_id uuid REFERENCES auth.sessions(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE CHECK (length(token) BETWEEN 1 AND 4096),
  platform text NOT NULL CHECK (platform IN ('web', 'android', 'legacy')),
  last_registered_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX push_installations_profile_idx ON public.push_installations (profile_id);
CREATE INDEX push_installations_session_idx ON public.push_installations (session_id) WHERE session_id IS NOT NULL;

ALTER TABLE public.push_installations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_installations FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.push_installations TO service_role;

INSERT INTO public.push_installations (profile_id, token, platform)
SELECT DISTINCT ON (fcm_token) id, fcm_token, 'legacy'
FROM public.profiles
WHERE fcm_token IS NOT NULL AND length(fcm_token) BETWEEN 1 AND 4096
ORDER BY fcm_token, last_seen DESC NULLS LAST, id;

-- Old clients can still refresh their profile token during the rollout.
CREATE FUNCTION public.sync_legacy_push_installation()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  current_session uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.fcm_token IS NOT DISTINCT FROM OLD.fcm_token THEN RETURN NEW; END IF;
  IF NEW.fcm_token IS NULL OR length(NEW.fcm_token) NOT BETWEEN 1 AND 4096 THEN RETURN NEW; END IF;
  IF auth.uid() IS DISTINCT FROM NEW.id THEN RETURN NEW; END IF;

  SELECT s.id INTO current_session FROM auth.sessions s
  WHERE s.id = nullif(auth.jwt()->>'session_id', '')::uuid AND s.user_id = NEW.id
    AND (s.not_after IS NULL OR s.not_after > now());
  IF current_session IS NULL THEN RETURN NEW; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.fcm_token, 7101));
  INSERT INTO public.push_installations AS installation (profile_id, session_id, token, platform)
  VALUES (NEW.id, current_session, NEW.fcm_token, 'legacy')
  ON CONFLICT (token) DO UPDATE SET
    profile_id = excluded.profile_id,
    session_id = excluded.session_id,
    last_registered_at = now()
  WHERE installation.platform = 'legacy';
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_legacy_push_installation() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER sync_legacy_push_installation
AFTER UPDATE OF fcm_token ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.sync_legacy_push_installation();

CREATE FUNCTION public.register_push_installation(
  p_installation_id uuid, p_token text, p_platform text, p_enable boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  profile uuid := auth.uid();
  current_session uuid;
BEGIN
  IF profile IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
  IF p_installation_id IS NULL OR p_platform IS NULL OR p_platform NOT IN ('web', 'android')
     OR p_token IS NULL OR length(p_token) NOT BETWEEN 1 AND 4096 OR p_token ~ '[[:space:]]' THEN
    RAISE EXCEPTION 'Invalid push installation' USING ERRCODE = '22023';
  END IF;
  SELECT s.id INTO current_session FROM auth.sessions s
  WHERE s.id = nullif(auth.jwt()->>'session_id', '')::uuid AND s.user_id = profile
    AND (s.not_after IS NULL OR s.not_after > now());
  IF current_session IS NULL THEN RAISE EXCEPTION 'Active session required' USING ERRCODE = '42501'; END IF;

  -- Serialize competing registrations for this browser or provider token.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_installation_id::text, 7100));
  PERFORM pg_advisory_xact_lock(hashtextextended(p_token, 7101));

  IF EXISTS (SELECT 1 FROM public.push_installations
    WHERE token = p_token AND installation_id <> p_installation_id AND profile_id <> profile AND platform <> 'legacy') THEN
    RAISE EXCEPTION 'Push token belongs to another installation' USING ERRCODE = '42501';
  END IF;

  -- The token may have been backfilled or may belong to the previous account on this installation.
  DELETE FROM public.push_installations
  WHERE token = p_token AND installation_id <> p_installation_id;

  IF p_enable THEN
    UPDATE public.profiles SET push_notifications_enabled = true
    WHERE id = profile AND push_notifications_enabled IS DISTINCT FROM true;
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = profile AND push_notifications_enabled IS FALSE) THEN
    DELETE FROM public.push_installations WHERE installation_id = p_installation_id;
    RETURN false;
  END IF;

  INSERT INTO public.push_installations (installation_id, profile_id, session_id, token, platform)
  VALUES (p_installation_id, profile, current_session, p_token, p_platform)
  ON CONFLICT (installation_id) DO UPDATE SET
    profile_id = excluded.profile_id,
    session_id = excluded.session_id,
    token = excluded.token,
    platform = excluded.platform,
    last_registered_at = now();
  RETURN true;
END;
$$;

CREATE FUNCTION public.unregister_push_installation(p_installation_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_installation_id::text, 7100));
  DELETE FROM public.push_installations
  WHERE installation_id = p_installation_id AND profile_id = auth.uid()
    AND session_id = nullif(auth.jwt()->>'session_id', '')::uuid;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.get_push_delivery_installations(p_profile_id uuid)
RETURNS TABLE (installation_id uuid, token text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT i.installation_id, i.token
  FROM public.push_installations i
  JOIN public.profiles p ON p.id = i.profile_id
  LEFT JOIN auth.sessions s ON s.id = i.session_id
  WHERE i.profile_id = p_profile_id AND p.push_notifications_enabled IS DISTINCT FROM false
    AND (i.session_id IS NULL OR (s.user_id = i.profile_id AND (s.not_after IS NULL OR s.not_after > now())));
$$;

CREATE FUNCTION public.get_push_audience(p_profile_id uuid DEFAULT NULL)
RETURNS TABLE (profile_id uuid, installation_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'superadmin')) THEN
    RAISE EXCEPTION 'Administrator required' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT i.profile_id, count(*)
    FROM public.push_installations i
    JOIN public.profiles p ON p.id = i.profile_id
    LEFT JOIN auth.sessions s ON s.id = i.session_id
    WHERE (p_profile_id IS NULL OR i.profile_id = p_profile_id)
      AND p.push_notifications_enabled IS DISTINCT FROM false
      AND (i.session_id IS NULL OR (s.user_id = i.profile_id AND (s.not_after IS NULL OR s.not_after > now())))
    GROUP BY i.profile_id;
END;
$$;

REVOKE ALL ON FUNCTION public.register_push_installation(uuid, text, text, boolean),
  public.unregister_push_installation(uuid), public.get_push_delivery_installations(uuid),
  public.get_push_audience(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_push_installation(uuid, text, text, boolean),
  public.unregister_push_installation(uuid), public.get_push_audience(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_push_delivery_installations(uuid) TO service_role;

CREATE TABLE public.push_installation_deliveries (
  notification_id uuid NOT NULL REFERENCES public.notifications(id) ON DELETE CASCADE,
  installation_id uuid NOT NULL REFERENCES public.push_installations(installation_id) ON DELETE CASCADE,
  claim_id uuid NOT NULL,
  claimed_until timestamptz NOT NULL,
  delivered_at timestamptz,
  PRIMARY KEY (notification_id, installation_id)
);

CREATE INDEX push_installation_deliveries_installation_idx ON public.push_installation_deliveries (installation_id);
ALTER TABLE public.push_installation_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_installation_deliveries FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.push_installation_deliveries TO service_role;

CREATE FUNCTION public.claim_push_installation_delivery(
  p_notification_id uuid, p_profile_id uuid, p_installation_id uuid, p_token text, p_claim_id uuid
)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.push_installations i
    JOIN public.profiles p ON p.id = i.profile_id
    LEFT JOIN auth.sessions s ON s.id = i.session_id
    WHERE i.profile_id = p_profile_id AND i.installation_id = p_installation_id AND i.token = p_token
      AND p.push_notifications_enabled IS DISTINCT FROM false
      AND (i.session_id IS NULL OR (s.user_id = i.profile_id AND (s.not_after IS NULL OR s.not_after > now())))
  ) THEN RETURN 'unavailable'; END IF;

  INSERT INTO public.push_installation_deliveries AS delivery (notification_id, installation_id, claim_id, claimed_until)
  VALUES (p_notification_id, p_installation_id, p_claim_id, now() + interval '90 seconds')
  ON CONFLICT (notification_id, installation_id) DO UPDATE SET
    claim_id = excluded.claim_id, claimed_until = excluded.claimed_until
  WHERE delivery.delivered_at IS NULL AND delivery.claimed_until < now();
  IF FOUND THEN RETURN 'claimed'; END IF;
  IF EXISTS (SELECT 1 FROM public.push_installation_deliveries
    WHERE notification_id = p_notification_id AND installation_id = p_installation_id AND delivered_at IS NOT NULL) THEN
    RETURN 'delivered';
  END IF;
  RETURN 'busy';
END;
$$;

REVOKE ALL ON FUNCTION public.claim_push_installation_delivery(uuid, uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_push_installation_delivery(uuid, uuid, uuid, text, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
