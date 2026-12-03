BEGIN;

-- Private rooms require an invitation. A listener may join a public room only as themselves.
DROP POLICY IF EXISTS participants_insert_scoped ON public.participants;
DROP POLICY IF EXISTS participants_insert_policy ON public.participants;
CREATE POLICY participants_insert_policy ON public.participants FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.rooms AS room
    WHERE room.id = participants.room_id AND room.status = 'active' AND (
      room.creator_id = (SELECT auth.uid())
      OR (room.visibility = 'public' AND participants.user_id = (SELECT auth.uid()) AND participants.role = 'listener')
    )
  )
  OR EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND role IN ('admin', 'superadmin'))
);

DROP POLICY IF EXISTS participants_update_scoped ON public.participants;
DROP POLICY IF EXISTS participants_update_policy ON public.participants;
CREATE POLICY participants_update_policy ON public.participants FOR UPDATE TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.rooms WHERE id = participants.room_id AND creator_id = (SELECT auth.uid()))
  OR EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND role IN ('admin', 'superadmin'))
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.rooms WHERE id = participants.room_id AND creator_id = (SELECT auth.uid()))
  OR EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND role IN ('admin', 'superadmin'))
);

-- Members receive each other's messages on initial load and through Realtime.
ALTER POLICY messages_select_policy ON public.messages
USING (
  user_id = (SELECT auth.uid())
  OR EXISTS (SELECT 1 FROM public.participants WHERE room_id = messages.room_id AND user_id = (SELECT auth.uid()))
  OR EXISTS (SELECT 1 FROM public.rooms WHERE id = messages.room_id AND creator_id = (SELECT auth.uid()))
  OR EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND role IN ('admin', 'superadmin'))
);

ALTER POLICY messages_insert_policy ON public.messages
WITH CHECK (
  user_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.rooms AS room WHERE room.id = messages.room_id AND room.status = 'active' AND (
      room.creator_id = (SELECT auth.uid())
      OR EXISTS (SELECT 1 FROM public.participants WHERE room_id = room.id AND user_id = (SELECT auth.uid()))
    )
  )
);

DROP POLICY IF EXISTS requests_select_public ON public.requests;
DROP POLICY IF EXISTS "Requests visibility" ON public.requests;
DROP POLICY IF EXISTS "Room requests are visible to participants" ON public.requests;
CREATE POLICY requests_select_members ON public.requests
FOR SELECT TO authenticated USING (
  user_id = (SELECT auth.uid())
  OR EXISTS (SELECT 1 FROM public.rooms WHERE id = requests.room_id AND creator_id = (SELECT auth.uid()))
);

DROP POLICY IF EXISTS requests_insert_auth ON public.requests;
DROP POLICY IF EXISTS "Anyone can request to speak" ON public.requests;
CREATE POLICY requests_insert_listener ON public.requests
FOR INSERT TO authenticated WITH CHECK (
  user_id = (SELECT auth.uid()) AND status = 'pending'
  AND EXISTS (SELECT 1 FROM public.rooms WHERE id = requests.room_id AND status = 'active')
  AND EXISTS (
    SELECT 1 FROM public.participants
    WHERE room_id = requests.room_id AND user_id = (SELECT auth.uid()) AND role = 'listener'
  )
);

DO $$
DECLARE
  room_table text;
BEGIN
  FOREACH room_table IN ARRAY ARRAY['participants', 'requests'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = room_table
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', room_table);
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
