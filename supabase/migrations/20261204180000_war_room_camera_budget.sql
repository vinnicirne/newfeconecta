BEGIN;

CREATE TABLE public.war_room_camera_budget (
  room_id uuid PRIMARY KEY REFERENCES public.rooms(id) ON DELETE CASCADE,
  remaining_ms integer NOT NULL DEFAULT 900000 CHECK (remaining_ms BETWEEN 0 AND 900000),
  lease_id uuid,
  started_at timestamptz,
  expires_at timestamptz,
  revoke_pending boolean NOT NULL DEFAULT false,
  extended boolean NOT NULL DEFAULT false,
  waiting_until timestamptz
);

CREATE INDEX war_room_camera_budget_due_idx
  ON public.war_room_camera_budget (expires_at)
  WHERE expires_at IS NOT NULL;

CREATE TABLE public.war_room_camera_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  max_active_cameras integer CHECK (max_active_cameras > 0)
);

INSERT INTO public.war_room_camera_settings (singleton) VALUES (true);

ALTER TABLE public.war_room_camera_budget ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.war_room_camera_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.war_room_camera_budget, public.war_room_camera_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.war_room_camera_budget TO service_role;
GRANT SELECT, UPDATE ON public.war_room_camera_settings TO service_role;

CREATE FUNCTION public.war_room_camera_transition(p_room uuid, p_host uuid, p_action text, p_lease uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  room public.rooms%ROWTYPE;
  state public.war_room_camera_budget%ROWTYPE;
  server_time timestamptz;
  room_start timestamptz;
  room_end timestamptz;
  active_limit integer;
  decision text;
BEGIN
  SELECT * INTO room FROM public.rooms WHERE id = p_room;
  IF NOT FOUND OR room.creator_id IS DISTINCT FROM p_host THEN
    RETURN jsonb_build_object('decision', 'forbidden');
  END IF;

  IF p_action IN ('start', 'extend') THEN
    PERFORM pg_advisory_xact_lock(52961, 2);
  END IF;
  INSERT INTO public.war_room_camera_budget (room_id) VALUES (p_room) ON CONFLICT DO NOTHING;
  SELECT * INTO state FROM public.war_room_camera_budget WHERE room_id = p_room FOR UPDATE;
  server_time := clock_timestamp();
  room_start := coalesce(room.scheduled_at, room.created_at);
  room_end := room_start + make_interval(mins => coalesce(nullif(room.duration_minutes, 0), 60));

  IF state.started_at IS NOT NULL AND (
    state.expires_at <= server_time OR room.status IS DISTINCT FROM 'active' OR room_end <= server_time
    OR (p_action = 'stop' AND state.lease_id = p_lease)
  ) THEN
    state.remaining_ms := greatest(0, state.remaining_ms
      - ceil(extract(epoch FROM (least(server_time, state.expires_at) - state.started_at)) * 1000)::integer);
    state.started_at := NULL;
    state.revoke_pending := true;
  END IF;

  IF p_action = 'ack' AND state.revoke_pending AND state.lease_id = p_lease THEN
    state.revoke_pending := false;
    state.expires_at := NULL;
    state.lease_id := NULL;
  END IF;

  IF p_action IN ('start', 'extend', 'renew') THEN
    IF room.status IS DISTINCT FROM 'active' OR server_time < room_start OR server_time >= room_end THEN
      decision := 'closed';
    ELSIF p_lease IS NULL OR state.revoke_pending
      OR (state.started_at IS NOT NULL AND state.lease_id IS DISTINCT FROM p_lease) THEN
      decision := 'busy';
    ELSIF p_action = 'renew' AND state.started_at IS NULL THEN
      decision := 'paused';
    ELSE
      IF p_action IN ('start', 'extend') AND state.started_at IS NULL THEN
        SELECT max_active_cameras INTO active_limit FROM public.war_room_camera_settings WHERE singleton;
        IF p_action = 'extend' AND (
          state.extended OR state.remaining_ms > 0 OR active_limit IS NULL
          OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_host AND is_verified IS TRUE)
        ) THEN
          decision := 'extension_unavailable';
        ELSIF p_action = 'extend' AND EXISTS (
          SELECT 1 FROM public.war_room_camera_budget AS waiting
          JOIN public.rooms AS waiting_room ON waiting_room.id = waiting.room_id
          WHERE waiting.room_id <> p_room AND waiting.waiting_until > server_time
            AND waiting_room.status = 'active'
        ) THEN
          decision := 'capacity';
        ELSIF active_limit IS NOT NULL AND (
          SELECT count(*) FROM public.war_room_camera_budget
          WHERE room_id <> p_room AND expires_at IS NOT NULL
        ) >= active_limit THEN
          decision := 'capacity';
          IF p_action = 'start' AND state.remaining_ms > 0 THEN
            state.waiting_until := server_time + interval '90 seconds';
          END IF;
        ELSIF p_action = 'extend' THEN
          state.remaining_ms := 900000;
          state.extended := true;
        END IF;
      END IF;

      IF decision IS NULL THEN
        IF state.remaining_ms = 0 THEN
          decision := 'exhausted';
        ELSE
          state.lease_id := p_lease;
          state.started_at := coalesce(state.started_at, server_time);
          state.expires_at := least(room_end, state.started_at + state.remaining_ms * interval '1 millisecond',
            server_time + interval '80 seconds');
          state.waiting_until := NULL;
          decision := 'active';
        END IF;
      END IF;
    END IF;
  END IF;

  UPDATE public.war_room_camera_budget SET
    remaining_ms = state.remaining_ms, lease_id = state.lease_id, started_at = state.started_at,
    expires_at = state.expires_at, revoke_pending = state.revoke_pending,
    extended = state.extended, waiting_until = state.waiting_until
  WHERE room_id = p_room;

  RETURN jsonb_build_object('decision', coalesce(decision, 'status'), 'revoke', state.revoke_pending,
    'leaseId', state.lease_id, 'remainingMs', greatest(0, state.remaining_ms - coalesce(
      ceil(extract(epoch FROM (server_time - state.started_at)) * 1000)::integer, 0)),
    'leaseMs', greatest(0, coalesce(floor(extract(epoch FROM (state.expires_at - server_time)) * 1000)::integer, 0)),
    'canExtend', NOT state.extended AND state.remaining_ms = 0
      AND EXISTS (SELECT 1 FROM public.profiles WHERE id = p_host AND is_verified IS TRUE)
      AND EXISTS (SELECT 1 FROM public.war_room_camera_settings WHERE singleton AND max_active_cameras IS NOT NULL)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.war_room_camera_transition(uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.war_room_camera_transition(uuid, uuid, text, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
