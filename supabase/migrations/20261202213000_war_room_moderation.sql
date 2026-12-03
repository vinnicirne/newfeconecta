BEGIN;

ALTER TABLE public.participants
  ADD COLUMN restriction text CHECK (restriction IN ('blocked', 'banned'));

UPDATE public.participants AS member SET role = 'listener'
WHERE member.role IN ('admin', 'speaker')
  AND EXISTS (SELECT 1 FROM public.rooms WHERE id = member.room_id AND status = 'active')
  AND (member.role = 'admin' OR NOT EXISTS (
    SELECT 1 FROM public.requests
    WHERE room_id = member.room_id AND user_id = member.user_id AND status = 'approved'
  ));

CREATE FUNCTION public.can_view_war_room_members(p_room_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.rooms WHERE id = p_room_id AND creator_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.participants
      WHERE room_id = p_room_id AND user_id = auth.uid() AND restriction IS NULL
    );
$$;

REVOKE ALL ON FUNCTION public.can_view_war_room_members(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_war_room_members(uuid) TO authenticated;

DROP POLICY IF EXISTS participants_select_scoped ON public.participants;
DROP POLICY IF EXISTS participants_select_policy ON public.participants;
CREATE POLICY participants_select_policy ON public.participants FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) OR public.can_view_war_room_members(room_id));

ALTER POLICY participants_insert_policy ON public.participants TO authenticated
WITH CHECK (
  user_id = (SELECT auth.uid()) AND restriction IS NULL AND EXISTS (
    SELECT 1 FROM public.rooms AS room WHERE room.id = participants.room_id AND room.status = 'active' AND (
      (room.creator_id = (SELECT auth.uid()) AND participants.role = 'creator')
      OR (room.visibility = 'public' AND participants.role = 'listener')
    )
  )
);

-- Clients only register the organizer and join as listeners. Moderation uses the server RPC.
DROP POLICY participants_update_policy ON public.participants;
CREATE POLICY participants_keep_organizer ON public.participants FOR UPDATE TO authenticated
USING (
  user_id = (SELECT auth.uid())
  AND EXISTS (SELECT 1 FROM public.rooms WHERE id = participants.room_id AND creator_id = (SELECT auth.uid()))
)
WITH CHECK (
  user_id = (SELECT auth.uid()) AND role = 'creator' AND restriction IS NULL
  AND EXISTS (SELECT 1 FROM public.rooms WHERE id = participants.room_id AND creator_id = (SELECT auth.uid()))
);
DROP POLICY IF EXISTS participants_delete_policy ON public.participants;
DROP POLICY IF EXISTS participants_delete_scoped ON public.participants;
DROP POLICY IF EXISTS requests_manage_logic ON public.requests;
DROP POLICY IF EXISTS "Moderators can update requests" ON public.requests;

ALTER POLICY messages_select_policy ON public.messages
USING (
  public.can_view_war_room_members(room_id)
  OR EXISTS (SELECT 1 FROM public.profiles WHERE id = (SELECT auth.uid()) AND role IN ('admin', 'superadmin'))
);

ALTER POLICY messages_insert_policy ON public.messages
WITH CHECK (
  user_id = (SELECT auth.uid()) AND public.can_view_war_room_members(room_id)
  AND EXISTS (SELECT 1 FROM public.rooms WHERE id = messages.room_id AND status = 'active')
);

ALTER POLICY requests_insert_listener ON public.requests
WITH CHECK (
  user_id = (SELECT auth.uid()) AND status = 'pending'
  AND EXISTS (SELECT 1 FROM public.rooms WHERE id = requests.room_id AND status = 'active')
  AND EXISTS (
    SELECT 1 FROM public.participants
    WHERE room_id = requests.room_id AND user_id = (SELECT auth.uid()) AND role = 'listener' AND restriction IS NULL
  )
);

CREATE FUNCTION public.invite_war_room_participants(p_room_id uuid, p_user_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  organizer uuid := auth.uid();
  room_name text;
  organizer_name text;
  invited_count integer;
BEGIN
  IF organizer IS NULL OR coalesce(cardinality(p_user_ids), 0) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Convite inválido.' USING ERRCODE = '22023';
  END IF;

  SELECT name INTO room_name FROM public.rooms
  WHERE id = p_room_id AND creator_id = organizer AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Você não pode convidar para esta sala.' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(nullif(full_name, ''), username, 'O anfitrião') INTO organizer_name
  FROM public.profiles WHERE id = organizer;

  WITH invited AS (
    INSERT INTO public.participants (room_id, user_id, role)
    SELECT p_room_id, id, 'listener' FROM public.profiles
    WHERE id = ANY(p_user_ids) AND id <> organizer
    ON CONFLICT (room_id, user_id) DO NOTHING
    RETURNING user_id
  )
  INSERT INTO public.notifications (recipient_id, profile_id, sender_id, user_id, type, title, content, is_read, priority, metadata)
  SELECT user_id, user_id, organizer, organizer, 'room_invite', 'Convite para a Sala de Guerra',
    organizer_name || ' convidou você para ' || room_name, false, 'high',
    jsonb_build_object('room_id', p_room_id, 'link', '/room/' || p_room_id, 'push_banner', true, 'sound', 'default')
  FROM invited;
  GET DIAGNOSTICS invited_count = ROW_COUNT;
  RETURN invited_count;
END;
$$;
REVOKE ALL ON FUNCTION public.invite_war_room_participants(uuid, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invite_war_room_participants(uuid, uuid[]) TO authenticated;

CREATE FUNCTION public.moderate_war_room(p_room_id uuid, p_organizer uuid, p_user_id uuid, p_action text, p_request_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  member public.participants%ROWTYPE;
  request_status text;
BEGIN
  IF p_user_id = p_organizer OR p_action NOT IN ('approve', 'deny', 'revoke', 'block', 'unblock', 'ban') THEN
    RAISE EXCEPTION 'Ação de moderação inválida.' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.rooms
  WHERE id = p_room_id AND creator_id = p_organizer AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Só o anfitrião pode moderar esta sala.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO member FROM public.participants WHERE room_id = p_room_id AND user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Participante não encontrado.' USING ERRCODE = 'P0002';
  END IF;
  IF p_action IN ('approve', 'deny') THEN
    SELECT status INTO request_status FROM public.requests
    WHERE id = p_request_id AND room_id = p_room_id AND user_id = p_user_id FOR UPDATE;
    IF NOT FOUND OR member.restriction IS NOT NULL
      OR NOT (request_status = 'pending' OR (p_action = 'approve' AND request_status = 'approved' AND member.role = 'speaker')) THEN
      RAISE EXCEPTION 'O pedido de fala já foi resolvido ou não está disponível.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.requests SET status = CASE WHEN p_action = 'approve' THEN 'approved' ELSE 'denied' END
    WHERE room_id = p_room_id AND user_id = p_user_id AND status = 'pending';
    IF p_action = 'approve' THEN
      UPDATE public.participants SET role = 'speaker' WHERE id = member.id;
    END IF;
  ELSIF p_action = 'unblock' THEN
    IF member.restriction IS DISTINCT FROM 'blocked' THEN
      RAISE EXCEPTION 'Somente um bloqueio pode ser retirado.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.participants SET restriction = NULL, role = 'listener' WHERE id = member.id;
  ELSE
    UPDATE public.participants SET role = 'listener', restriction = CASE
      WHEN member.restriction = 'banned' OR p_action = 'ban' THEN 'banned'
      WHEN p_action = 'block' THEN 'blocked'
      ELSE member.restriction
    END WHERE id = member.id;
    UPDATE public.requests SET status = 'denied' WHERE room_id = p_room_id AND user_id = p_user_id AND status = 'pending';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.moderate_war_room(uuid, uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.moderate_war_room(uuid, uuid, uuid, text, uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
