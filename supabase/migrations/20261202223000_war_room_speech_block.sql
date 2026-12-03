BEGIN;

-- A speech block keeps room membership and chat access. Only a ban revokes them.
CREATE OR REPLACE FUNCTION public.can_view_war_room_members(p_room_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.rooms WHERE id = p_room_id AND creator_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.participants
      WHERE room_id = p_room_id AND user_id = auth.uid() AND restriction IS DISTINCT FROM 'banned'
    );
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
