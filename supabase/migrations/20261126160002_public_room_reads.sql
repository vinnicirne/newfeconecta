BEGIN;

-- Anonymous readers can see public rooms without access to participant records.
ALTER POLICY rooms_select_policy ON public.rooms TO authenticated;

CREATE POLICY rooms_select_public_anon ON public.rooms
FOR SELECT TO anon USING (visibility = 'public');

NOTIFY pgrst, 'reload schema';
COMMIT;
