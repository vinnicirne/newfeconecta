BEGIN;

-- Avoid re-entering participant policies while registering a room member.
ALTER POLICY rooms_select_policy ON public.rooms TO authenticated
USING (
  visibility = 'public'
  OR public.can_view_war_room_members(id)
  OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid()) AND role IN ('admin', 'superadmin')
  )
);

NOTIFY pgrst, 'reload schema';

COMMIT;
