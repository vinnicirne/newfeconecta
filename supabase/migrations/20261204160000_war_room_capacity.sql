BEGIN;

CREATE TABLE public.war_room_capacity_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  max_concurrent_rooms integer CHECK (max_concurrent_rooms > 0)
);

-- Keep the existing behavior until an operator sets a measured limit.
INSERT INTO public.war_room_capacity_settings (singleton) VALUES (true);
ALTER TABLE public.war_room_capacity_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.war_room_capacity_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON public.war_room_capacity_settings TO service_role;

CREATE FUNCTION public.check_war_room_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  capacity integer;
  starts_at timestamptz;
  ends_at timestamptz;
  requested_length interval;
  available_at timestamptz;
BEGIN
  IF NEW.status IS DISTINCT FROM 'active' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF (NEW.status, NEW.created_at, NEW.scheduled_at, NEW.duration_minutes)
      IS NOT DISTINCT FROM (OLD.status, OLD.created_at, OLD.scheduled_at, OLD.duration_minutes) THEN
      RETURN NEW;
    END IF;
  END IF;

  SELECT settings.max_concurrent_rooms INTO capacity
  FROM public.war_room_capacity_settings AS settings
  WHERE settings.singleton
  FOR SHARE;

  IF capacity IS NULL THEN
    RETURN NEW;
  END IF;

  -- Serialize reservations so simultaneous submissions cannot claim the same slot.
  PERFORM pg_advisory_xact_lock(52961, 1);

  starts_at := greatest(clock_timestamp(), coalesce(NEW.scheduled_at, NEW.created_at));
  ends_at := coalesce(NEW.scheduled_at, NEW.created_at)
    + make_interval(mins => coalesce(nullif(NEW.duration_minutes, 0), 60));
  requested_length := ends_at - starts_at;
  IF requested_length <= interval '0 seconds' THEN
    RETURN NEW;
  END IF;

  WITH reservations AS (
    SELECT
      greatest(starts_at, coalesce(room.scheduled_at, room.created_at)) AS begins_at,
      coalesce(room.scheduled_at, room.created_at)
        + make_interval(mins => coalesce(nullif(room.duration_minutes, 0), 60)) AS finishes_at
    FROM public.rooms AS room
    WHERE room.status = 'active' AND room.id IS DISTINCT FROM NEW.id
  ), events AS (
    SELECT starts_at AS event_at, 0 AS delta
    UNION ALL
    SELECT begins_at, 1 FROM reservations WHERE finishes_at > begins_at
    UNION ALL
    SELECT finishes_at, -1 FROM reservations WHERE finishes_at > begins_at
  ), occupancy AS (
    SELECT event_at, sum(sum(delta)) OVER (ORDER BY event_at) AS room_count
    FROM events
    GROUP BY event_at
  ), slots AS (
    SELECT event_at, room_count,
      min(event_at) FILTER (WHERE room_count >= capacity) OVER (
        ORDER BY event_at ROWS BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING
      ) AS next_full_at
    FROM occupancy
  )
  SELECT min(event_at) INTO available_at
  FROM slots
  WHERE room_count < capacity
    AND (next_full_at IS NULL OR next_full_at >= event_at + requested_length);

  IF available_at IS DISTINCT FROM starts_at THEN
    RAISE EXCEPTION USING
      ERRCODE = 'P0001',
      MESSAGE = 'WAR_ROOM_CAPACITY_REACHED',
      DETAIL = json_build_object('available_at', available_at)::text;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.check_war_room_capacity() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER check_war_room_capacity
BEFORE INSERT OR UPDATE OF status, created_at, scheduled_at, duration_minutes ON public.rooms
FOR EACH ROW EXECUTE FUNCTION public.check_war_room_capacity();

NOTIFY pgrst, 'reload schema';
COMMIT;
