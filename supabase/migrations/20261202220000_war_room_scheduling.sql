BEGIN;

-- Active rooms with a future start are listed as scheduled until the meeting opens.
ALTER TABLE public.rooms
  ADD COLUMN scheduled_at timestamptz,
  ADD CONSTRAINT rooms_scheduled_start_check
    CHECK (scheduled_at IS NULL OR (isfinite(scheduled_at) AND scheduled_at > created_at));

CREATE INDEX rooms_active_scheduled_at_idx ON public.rooms (scheduled_at)
WHERE status = 'active' AND scheduled_at IS NOT NULL;

ALTER POLICY messages_insert_policy ON public.messages
WITH CHECK (
  user_id = (SELECT auth.uid()) AND public.can_view_war_room_members(room_id)
  AND EXISTS (
    SELECT 1 FROM public.rooms WHERE id = messages.room_id AND status = 'active'
    AND coalesce(scheduled_at, created_at) <= now()
    AND coalesce(scheduled_at, created_at) + make_interval(mins => coalesce(nullif(duration_minutes, 0), 60)) > now()
  )
);

ALTER POLICY requests_insert_listener ON public.requests
WITH CHECK (
  user_id = (SELECT auth.uid()) AND status = 'pending'
  AND EXISTS (
    SELECT 1 FROM public.rooms WHERE id = requests.room_id AND status = 'active'
    AND coalesce(scheduled_at, created_at) <= now()
    AND coalesce(scheduled_at, created_at) + make_interval(mins => coalesce(nullif(duration_minutes, 0), 60)) > now()
  )
  AND EXISTS (
    SELECT 1 FROM public.participants
    WHERE room_id = requests.room_id AND user_id = (SELECT auth.uid()) AND role = 'listener' AND restriction IS NULL
  )
);

NOTIFY pgrst, 'reload schema';
COMMIT;
