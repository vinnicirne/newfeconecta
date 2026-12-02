BEGIN;

CREATE SCHEMA femusic_monitor;
REVOKE ALL ON SCHEMA femusic_monitor FROM PUBLIC, anon, authenticated;

CREATE TABLE femusic_monitor.playbacks (
    user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    playback_id uuid NOT NULL,
    provider text NOT NULL,
    provider_track_id text NOT NULL,
    title text NOT NULL,
    artist text NOT NULL,
    last_signal_at timestamptz NOT NULL,
    position_ms integer NOT NULL,
    listened_ms integer NOT NULL DEFAULT 0,
    counted_at timestamptz,
    active boolean NOT NULL DEFAULT true,
    PRIMARY KEY (user_id, playback_id)
);

CREATE INDEX femusic_active_signal_idx ON femusic_monitor.playbacks (last_signal_at DESC) WHERE active;
CREATE INDEX femusic_ranked_track_idx ON femusic_monitor.playbacks (provider, provider_track_id) WHERE counted_at IS NOT NULL;

CREATE FUNCTION public.signal_femusic_playback(
    p_playback uuid, p_provider text, p_track text, p_title text, p_artist text, p_position_ms integer
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_user uuid := auth.uid();
    v_now timestamptz := statement_timestamp();
    v_previous femusic_monitor.playbacks%ROWTYPE;
    v_elapsed integer;
    v_advanced integer;
    v_listened integer;
BEGIN
    IF v_user IS NULL THEN RAISE EXCEPTION 'Autenticação necessária' USING ERRCODE = '42501'; END IF;
    IF p_playback IS NULL OR p_provider IS NULL OR p_provider !~ '^[a-z0-9_-]{1,20}$'
        OR p_track IS NULL OR p_track !~ '^[A-Za-z0-9:_-]{1,128}$'
        OR p_position_ms IS NULL OR p_position_ms < 0 OR p_position_ms > 86400000 THEN
        RAISE EXCEPTION 'Sinal de reprodução inválido' USING ERRCODE = '22023';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text || ':femusic', 0));
    SELECT * INTO v_previous FROM femusic_monitor.playbacks
    WHERE user_id = v_user AND playback_id = p_playback;
    IF NOT FOUND THEN
        INSERT INTO femusic_monitor.playbacks (user_id, playback_id, provider, provider_track_id, title, artist, last_signal_at, position_ms)
        SELECT id, p_playback, p_provider, p_track, left(COALESCE(NULLIF(trim(p_title), ''), 'Louvor'), 200),
            left(COALESCE(NULLIF(trim(p_artist), ''), 'Artista'), 160), v_now, p_position_ms
        FROM public.profiles WHERE id = v_user;
        RETURN;
    END IF;
    IF v_previous.provider <> p_provider OR v_previous.provider_track_id <> p_track OR v_now <= v_previous.last_signal_at THEN
        RETURN;
    END IF;

    v_elapsed := LEAST(30000, extract(epoch FROM v_now - v_previous.last_signal_at) * 1000)::integer;
    v_advanced := p_position_ms - v_previous.position_ms;
    v_listened := v_previous.listened_ms;
    IF v_previous.active AND v_elapsed BETWEEN 1000 AND 25000 AND v_advanced BETWEEN 1 AND v_elapsed + 1200 THEN
        v_listened := LEAST(10000, v_listened + LEAST(v_advanced, v_elapsed));
    END IF;

    UPDATE femusic_monitor.playbacks
    SET active = true, position_ms = p_position_ms, last_signal_at = v_now, listened_ms = v_listened,
        counted_at = CASE WHEN v_listened >= 10000 THEN COALESCE(counted_at, v_now) ELSE counted_at END
    WHERE user_id = v_user AND playback_id = p_playback;
END;
$$;

CREATE FUNCTION public.stop_femusic_playback(p_playback uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    UPDATE femusic_monitor.playbacks SET active = false
    WHERE user_id = auth.uid() AND playback_id = p_playback AND active;
END;
$$;

CREATE FUNCTION public.admin_femusic_listeners()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    PERFORM feconecta_telemetry.require_admin();
    RETURN COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
            'userId', active.user_id, 'name', p.full_name, 'username', p.username,
            'trackId', active.provider_track_id, 'title', active.title, 'artist', active.artist,
            'positionMs', active.position_ms, 'lastSignalAt', active.last_signal_at
        ) ORDER BY active.last_signal_at DESC, active.user_id)
        FROM (
            SELECT DISTINCT ON (user_id) user_id, provider_track_id, title, artist, position_ms, last_signal_at
            FROM femusic_monitor.playbacks
            WHERE active AND last_signal_at > statement_timestamp() - interval '25 seconds'
            ORDER BY user_id, last_signal_at DESC, playback_id DESC
        ) AS active JOIN public.profiles AS p ON p.id = active.user_id
    ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.femusic_playback_rank(p_limit integer DEFAULT 10, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    WITH plays AS (
        SELECT provider, provider_track_id, count(*) AS play_count, count(DISTINCT user_id) AS listeners,
            max(counted_at) AS last_played_at
        FROM femusic_monitor.playbacks WHERE counted_at IS NOT NULL
        GROUP BY provider, provider_track_id
    ), ranked AS (
        SELECT p.*, t.title, t.artist, t.cover, t.duration,
            row_number() OVER (ORDER BY p.play_count DESC, p.listeners DESC, p.last_played_at DESC, p.provider, p.provider_track_id) AS place
        FROM plays AS p JOIN public.music_tracks AS t ON t.provider = p.provider AND t.provider_track_id = p.provider_track_id
    ), page AS (
        SELECT r.place, jsonb_build_object(
            'id', r.provider || ':' || r.provider_track_id, 'provider', r.provider, 'providerTrackId', r.provider_track_id,
            'title', COALESCE(r.title, 'Louvor'), 'artist', COALESCE(r.artist, 'Artista'), 'cover', r.cover,
            'duration', r.duration, 'playCount', r.play_count, 'listenerCount', r.listeners
        ) AS track
        FROM ranked AS r
        ORDER BY r.place LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 50) OFFSET GREATEST(COALESCE(p_offset, 0), 0)
    )
    SELECT jsonb_build_object('total', (SELECT count(*) FROM ranked),
        'tracks', COALESCE((SELECT jsonb_agg(track ORDER BY place) FROM page), '[]'::jsonb));
$$;

CREATE FUNCTION public.admin_femusic_catalog(
    p_source text DEFAULT 'all', p_status text DEFAULT 'all', p_search text DEFAULT '', p_offset integer DEFAULT 0
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    v_search text := lower(left(trim(COALESCE(p_search, '')), 120));
    v_sharing_prefix constant text := '🎵 Estou sendo abençoado por esse louvor!';
BEGIN
    PERFORM feconecta_telemetry.require_admin();
    RETURN (
        WITH sources AS (
            SELECT h.id::text AS id, COALESCE(h.provider_track_id, t.provider_track_id, h.track_id::text, h.id::text) AS provider_track_id,
                COALESCE(h.track_title, t.title, 'Louvor') AS title, COALESCE(h.track_artist, t.artist, 'Artista') AS artist,
                COALESCE(h.track_cover, t.cover) AS cover, COALESCE(h.track_duration, t.duration)::numeric AS duration,
                h.started_at AS created_at, h.user_id, NULL::uuid AS downloader_id, NULL::timestamptz AS first_downloaded_at,
                'playback'::text AS source_type
            FROM public.music_history h LEFT JOIN public.music_tracks t ON t.id = h.track_id
            UNION ALL
            SELECT c.youtube_id, c.youtube_id, COALESCE(c.title, t.title, 'Louvor em cache'),
                COALESCE(c.artist, t.artist, 'Artista'), COALESCE(c.cover, t.cover), COALESCE(c.duration, t.duration)::numeric,
                c.created_at, c.user_id, c.first_downloaded_by, c.first_downloaded_at, 'audio_cache'
            FROM public.femusic_cache c LEFT JOIN public.music_tracks t ON t.provider = 'youtube' AND t.provider_track_id = c.youtube_id
            UNION ALL
            SELECT pt.id::text, COALESCE(pt.track_data->>'providerTrackId', t.provider_track_id, pt.track_data->>'id', pt.track_id::text, pt.id::text),
                COALESCE(pt.track_data->>'title', t.title, 'Louvor'), COALESCE(pt.track_data->>'artist', t.artist, 'Artista'),
                COALESCE(pt.track_data->>'cover', t.cover),
                CASE WHEN jsonb_typeof(pt.track_data::jsonb->'duration') = 'number' THEN (pt.track_data->>'duration')::numeric ELSE t.duration::numeric END,
                pt.added_at, pl.user_id, NULL, NULL, 'playlist'
            FROM public.music_playlist_tracks pt LEFT JOIN public.music_playlists pl ON pl.id = pt.playlist_id
                LEFT JOIN public.music_tracks t ON pt.track_id::text = t.id::text
            UNION ALL
            SELECT p.id::text, COALESCE(p.metadata->>'providerTrackId', substring(p.content FROM 'youtube[.]com/watch[?]v=([A-Za-z0-9_-]{11})'), p.id::text),
                COALESCE(p.metadata->>'title', NULLIF(split_part(p.content, '**', 2), ''), 'Louvor no Feed'),
                COALESCE(p.metadata->>'artist', 'Comunidade FéConecta'), COALESCE(p.metadata->>'cover', p.media_url), NULL,
                p.created_at, COALESCE(p.author_id, p.user_id), NULL, NULL, 'feed_post'
            FROM public.posts p WHERE p.post_type = 'music' OR starts_with(p.content, v_sharing_prefix)
            UNION ALL
            SELECT t.id::text, COALESCE(t.provider_track_id, t.id::text), COALESCE(t.title, 'Louvor'), COALESCE(t.artist, 'Artista'),
                t.cover, t.duration::numeric, t.created_at, NULL, NULL, NULL, 'track'
            FROM public.music_tracks t
        ), candidates AS (
            SELECT s.*,
                NOT (lower(s.title || ' ' || s.artist) LIKE ANY (ARRAY[
                    '%gospel%', '%louvor%', '%adoração%', '%adoracao%', '%deus%', '%jesus%', '%cristo%', '%senhor%',
                    '%igreja%', '%culto%', '%harpa%', '%hino%', '%worship%', '%praise%', '%fé%', '%feconecta%',
                    '%santidade%', '%salvação%', '%salvacao%', '%glória%', '%gloria%', '%pastor%', '%ministério%',
                    '%ministerio%', '%cantor cristão%', '%cantora cristã%', '%gabriela rocha%', '%morada%', '%fernandinho%',
                    '%aline barros%', '%anderson freire%', '%isadora pompeo%', '%casa worship%', '%theo rubia%', '%kemuel%',
                    '%diante do trono%', '%midian lima%', '%davi sacer%', '%bruna karla%', '%cassiane%', '%laura souguellis%'
                ])) AS suspect,
                CASE WHEN u.id IS NOT NULL THEN jsonb_build_object('id', u.id, 'full_name', u.full_name, 'username', u.username,
                    'avatar_url', u.avatar_url, 'is_verified', u.is_verified, 'verification_label', u.verification_label) END AS profile,
                CASE WHEN d.id IS NOT NULL THEN jsonb_build_object('id', d.id, 'full_name', d.full_name, 'username', d.username,
                    'avatar_url', d.avatar_url) END AS downloader
            FROM sources s LEFT JOIN public.profiles u ON u.id = s.user_id LEFT JOIN public.profiles d ON d.id = s.downloader_id
            WHERE (p_source = 'all' OR p_source = s.source_type) AND (
                v_search = '' OR strpos(lower(s.title), v_search) > 0 OR strpos(lower(s.artist), v_search) > 0
                OR strpos(lower(u.full_name), v_search) > 0 OR strpos(lower(u.username), v_search) > 0
                OR strpos(lower(d.full_name), v_search) > 0 OR strpos(lower(d.username), v_search) > 0
            )
        ), filtered AS (
            SELECT * FROM candidates WHERE p_status = 'all' OR (p_status = 'suspect' AND suspect)
                OR (p_status = 'banned' AND profile->>'verification_label' = 'BANIDO')
        ), page AS (
            SELECT * FROM filtered ORDER BY created_at DESC NULLS LAST, source_type, id
            LIMIT 25 OFFSET GREATEST(COALESCE(p_offset, 0), 0)
        )
        SELECT jsonb_build_object('total', (SELECT count(*) FROM filtered),
            'suspectTotal', (SELECT count(*) FROM candidates WHERE suspect),
            'items', COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                    'id', id, 'provider_track_id', provider_track_id, 'title', title, 'artist', artist, 'cover', cover,
                    'duration', duration, 'source_type', source_type, 'created_at', created_at, 'user', profile,
                    'first_downloaded_by', downloader, 'first_downloaded_at', first_downloaded_at, 'isSecularSuspect', suspect
                ) ORDER BY created_at DESC NULLS LAST, source_type, id) FROM page
            ), '[]'::jsonb))
    );
END;
$$;

REVOKE ALL ON FUNCTION public.signal_femusic_playback(uuid, text, text, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.stop_femusic_playback(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_femusic_listeners() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_femusic_catalog(text, text, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.femusic_playback_rank(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.signal_femusic_playback(uuid, text, text, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stop_femusic_playback(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_femusic_listeners() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_femusic_catalog(text, text, text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.femusic_playback_rank(integer, integer) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
