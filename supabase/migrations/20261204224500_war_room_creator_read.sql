BEGIN;

-- The new row has not yet become visible to membership lookups during INSERT RETURNING.
DROP POLICY IF EXISTS rooms_select_own ON public.rooms;
CREATE POLICY rooms_select_own ON public.rooms
FOR SELECT TO authenticated
USING (creator_id = (SELECT auth.uid()));

NOTIFY pgrst, 'reload schema';
COMMIT;
