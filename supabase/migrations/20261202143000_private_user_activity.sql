BEGIN;

CREATE SCHEMA feconecta_telemetry;
REVOKE ALL ON SCHEMA feconecta_telemetry FROM PUBLIC, anon, authenticated;

CREATE TABLE feconecta_telemetry.presence (
    profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    last_signal_at timestamptz NOT NULL,
    page text NOT NULL,
    session_id uuid NOT NULL,
    visit_id uuid NOT NULL
);

CREATE INDEX presence_last_signal_idx ON feconecta_telemetry.presence (last_signal_at);

CREATE TABLE feconecta_telemetry.sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    started_at timestamptz NOT NULL,
    last_signal_at timestamptz NOT NULL
);

CREATE INDEX sessions_profile_recency_idx ON feconecta_telemetry.sessions (profile_id, last_signal_at DESC);
CREATE INDEX sessions_recency_idx ON feconecta_telemetry.sessions (last_signal_at);

CREATE TABLE feconecta_telemetry.visits (
    session_id uuid NOT NULL REFERENCES feconecta_telemetry.sessions(id) ON DELETE CASCADE,
    visit_id uuid NOT NULL,
    page text NOT NULL,
    entered_at timestamptz NOT NULL,
    last_signal_at timestamptz NOT NULL,
    PRIMARY KEY (session_id, visit_id)
);

CREATE INDEX visits_session_order_idx ON feconecta_telemetry.visits (session_id, entered_at);

CREATE TABLE feconecta_telemetry.daily_activity (
    profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    activity_day date NOT NULL,
    section text NOT NULL,
    PRIMARY KEY (activity_day, profile_id, section)
);

CREATE TABLE feconecta_telemetry.collection (
    started_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
INSERT INTO feconecta_telemetry.collection DEFAULT VALUES;

-- Preserve the previous snapshot privately during the transition to the new clients.
-- Keep the legacy columns nullable for old clients and existing wildcard reads.
LOCK TABLE public.profiles IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE feconecta_telemetry.legacy_navigation AS
SELECT id AS profile_id, current_page, page_title, page_entered_at
FROM public.profiles
WHERE current_page IS NOT NULL OR page_title IS NOT NULL OR page_entered_at IS NOT NULL;

ALTER TABLE feconecta_telemetry.legacy_navigation
    ADD PRIMARY KEY (profile_id),
    ADD FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

CREATE FUNCTION feconecta_telemetry.clear_public_navigation()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    NEW.current_page := NULL;
    NEW.page_title := NULL;
    NEW.page_entered_at := NULL;
    RETURN NEW;
END;
$$;

CREATE TRIGGER clear_public_profile_navigation
BEFORE INSERT OR UPDATE OF current_page, page_title, page_entered_at ON public.profiles
FOR EACH ROW EXECUTE FUNCTION feconecta_telemetry.clear_public_navigation();

UPDATE public.profiles SET current_page = NULL, page_title = NULL, page_entered_at = NULL
WHERE current_page IS NOT NULL OR page_title IS NOT NULL OR page_entered_at IS NOT NULL;

CREATE FUNCTION public.record_user_activity(p_page text, p_visit uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_profile_id uuid := auth.uid();
    v_now timestamptz := statement_timestamp();
    v_previous feconecta_telemetry.presence%ROWTYPE;
    v_session uuid;
BEGIN
    IF v_profile_id IS NULL THEN
        RAISE EXCEPTION 'Autenticação necessária' USING ERRCODE = '42501';
    END IF;
    IF p_visit IS NULL OR p_page IS NULL OR p_page NOT IN (
        'feed', 'biblia', 'biblia:livro', 'biblia:capitulo', 'biblia:versiculo',
        'biblia:dia', 'biblia:estudos', 'biblia:estudo', 'biblia:leitor', 'biblia:busca',
        'fe_music', 'fe_music:player', 'fe_music:buscar', 'fe_music:biblioteca', 'fe_music:descobrir',
        'igrejas', 'igrejas:pagina', 'igrejas:culto', 'tribo', 'chat', 'perfil', 'perfil:publico',
        'eventos', 'enquetes', 'jogos', 'salas', 'santuario', 'outros'
    ) THEN
        RAISE EXCEPTION 'Seção de atividade inválida' USING ERRCODE = '22023';
    END IF;

    -- Serialize signals from concurrent tabs for the same profile.
    PERFORM pg_advisory_xact_lock(hashtextextended(v_profile_id::text, 0));
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_profile_id) THEN RETURN; END IF;
    SELECT * INTO v_previous FROM feconecta_telemetry.presence WHERE profile_id = v_profile_id;

    IF v_previous.last_signal_at IS NOT NULL THEN
        IF v_now < v_previous.last_signal_at + interval '1 second'
            OR (v_previous.visit_id = p_visit AND v_now < v_previous.last_signal_at + interval '55 seconds') THEN
            RETURN;
        END IF;
        IF v_now < v_previous.last_signal_at + interval '30 minutes' THEN
            v_session := v_previous.session_id;
        END IF;
    END IF;
    IF v_session IS NULL THEN
        INSERT INTO feconecta_telemetry.sessions (profile_id, started_at, last_signal_at)
        VALUES (v_profile_id, v_now, v_now) RETURNING id INTO v_session;
    ELSE
        UPDATE feconecta_telemetry.sessions SET last_signal_at = v_now WHERE id = v_session;
    END IF;

    INSERT INTO feconecta_telemetry.visits (session_id, visit_id, page, entered_at, last_signal_at)
    VALUES (v_session, p_visit, p_page, v_now, v_now)
    ON CONFLICT (session_id, visit_id) DO UPDATE SET last_signal_at = excluded.last_signal_at
        WHERE feconecta_telemetry.visits.page = excluded.page;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Página alterada para uma visita existente' USING ERRCODE = '22023';
    END IF;

    INSERT INTO feconecta_telemetry.presence (profile_id, last_signal_at, page, session_id, visit_id)
    VALUES (v_profile_id, v_now, p_page, v_session, p_visit)
    ON CONFLICT (profile_id) DO UPDATE
    SET last_signal_at = excluded.last_signal_at, page = excluded.page,
        session_id = excluded.session_id, visit_id = excluded.visit_id;

    INSERT INTO feconecta_telemetry.daily_activity (profile_id, activity_day, section)
    VALUES (v_profile_id, (v_now AT TIME ZONE 'America/Sao_Paulo')::date, split_part(p_page, ':', 1))
    ON CONFLICT DO NOTHING;
END;
$$;

CREATE FUNCTION feconecta_telemetry.require_admin()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin', 'superadmin')
    ) THEN
        RAISE EXCEPTION 'Acesso administrativo necessário' USING ERRCODE = '42501';
    END IF;
END;
$$;

CREATE FUNCTION feconecta_telemetry.protect_admin_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    IF NEW.role IN ('admin', 'superadmin') AND auth.uid() IS NOT NULL AND auth.role() IS DISTINCT FROM 'service_role'
        AND (TG_OP = 'INSERT' OR NEW.role IS DISTINCT FROM OLD.role) THEN
        PERFORM feconecta_telemetry.require_admin();
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER protect_telemetry_admin_role
BEFORE INSERT OR UPDATE OF role ON public.profiles
FOR EACH ROW EXECUTE FUNCTION feconecta_telemetry.protect_admin_role();

CREATE FUNCTION public.admin_profiles_by_activity(p_filter text)
RETURNS SETOF public.profiles LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    PERFORM feconecta_telemetry.require_admin();
    RETURN QUERY
    SELECT p.*
    FROM public.profiles AS p
    JOIN feconecta_telemetry.presence AS s ON s.profile_id = p.id
    WHERE (p_filter = 'online' AND s.last_signal_at >= statement_timestamp() - interval '5 minutes')
       OR (p_filter = 'offline_7d' AND s.last_signal_at < statement_timestamp() - interval '7 days')
       OR (p_filter = 'offline_30d' AND s.last_signal_at < statement_timestamp() - interval '30 days');
END;
$$;

CREATE FUNCTION public.admin_read_user_activity(p_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_now timestamptz := statement_timestamp();
    v_day date := (v_now AT TIME ZONE 'America/Sao_Paulo')::date;
    v_start timestamptz;
BEGIN
    PERFORM feconecta_telemetry.require_admin();
    IF COALESCE(cardinality(p_ids), 0) > 25 THEN
        RAISE EXCEPTION 'Muitos perfis por consulta' USING ERRCODE = '22023';
    END IF;
    SELECT started_at INTO v_start FROM feconecta_telemetry.collection;

    RETURN (
        WITH recent AS (
            SELECT profile_id, activity_day, section
            FROM feconecta_telemetry.daily_activity
            WHERE activity_day BETWEEN v_day - 29 AND v_day
        ), returning_profiles AS (
            SELECT count(DISTINCT p.id) AS count
            FROM recent AS a
            JOIN public.profiles AS p ON p.id = a.profile_id
            WHERE p.created_at >= GREATEST(v_start, (v_day - 29)::timestamp AT TIME ZONE 'America/Sao_Paulo')
              AND a.activity_day > (p.created_at AT TIME ZONE 'America/Sao_Paulo')::date
        ), sections AS (
            SELECT section, count(DISTINCT profile_id) AS users
            FROM recent GROUP BY section ORDER BY users DESC, section LIMIT 5
        ), recent_sessions AS (
            SELECT id FROM feconecta_telemetry.sessions
            WHERE last_signal_at >= (v_day - 29)::timestamp AT TIME ZONE 'America/Sao_Paulo'
        ), sequence AS (
            SELECT v.page, lag(v.page) OVER (PARTITION BY v.session_id ORDER BY v.entered_at, v.visit_id) AS previous_page
            FROM feconecta_telemetry.visits AS v JOIN recent_sessions AS s ON s.id = v.session_id
        ), flows AS (
            SELECT previous_page AS "from", page AS "to", count(*) AS transitions FROM sequence
            WHERE previous_page IS NOT NULL AND previous_page <> page
            GROUP BY previous_page, page ORDER BY transitions DESC, previous_page, page LIMIT 5
        )
        SELECT jsonb_build_object(
            'startedAt', v_start,
            'recentCount', (SELECT count(*) FROM feconecta_telemetry.presence WHERE last_signal_at >= v_now - interval '5 minutes'),
            'active7d', (SELECT count(DISTINCT profile_id) FROM recent WHERE activity_day >= v_day - 6),
            'active30d', (SELECT count(DISTINCT profile_id) FROM recent),
            'returned30d', (SELECT count FROM returning_profiles),
            'sessions30d', (SELECT count(*) FROM recent_sessions),
            'sections', COALESCE((SELECT jsonb_agg(to_jsonb(sections) ORDER BY users DESC, section) FROM sections), '[]'::jsonb),
            'flows', COALESCE((SELECT jsonb_agg(to_jsonb(flows) ORDER BY transitions DESC, "from", "to") FROM flows), '[]'::jsonb),
            'profiles', COALESCE((
                SELECT jsonb_object_agg(s.profile_id, jsonb_build_object(
                    'page', s.page, 'lastSignalAt', s.last_signal_at, 'recent', s.last_signal_at >= v_now - interval '5 minutes'
                ))
                FROM feconecta_telemetry.presence AS s WHERE s.profile_id = ANY(p_ids)
            ), '{}'::jsonb)
        )
    );
END;
$$;

CREATE FUNCTION public.admin_user_navigation(p_profile uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    PERFORM feconecta_telemetry.require_admin();
    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
            'id', s.id, 'startedAt', s.started_at, 'lastSignalAt', s.last_signal_at,
            'visitCount', (SELECT count(*) FROM feconecta_telemetry.visits WHERE session_id = s.id),
            'visits', (
                SELECT jsonb_agg(jsonb_build_object(
                    'id', v.visit_id, 'page', v.page, 'enteredAt', v.entered_at, 'lastSignalAt', v.last_signal_at
                ) ORDER BY v.entered_at, v.visit_id)
                FROM (SELECT * FROM feconecta_telemetry.visits WHERE session_id = s.id
                      ORDER BY entered_at DESC, visit_id DESC LIMIT 20) AS v
            )
        ) ORDER BY s.last_signal_at DESC, s.id)
        FROM (
            SELECT id, started_at, last_signal_at FROM feconecta_telemetry.sessions
            WHERE profile_id = p_profile AND last_signal_at >= statement_timestamp() - interval '30 days'
            ORDER BY last_signal_at DESC, id LIMIT 3
        ) AS s
    ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.record_user_activity(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_read_user_activity(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_profiles_by_activity(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_user_navigation(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_user_activity(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_read_user_activity(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_profiles_by_activity(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_user_navigation(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
