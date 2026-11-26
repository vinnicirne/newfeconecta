BEGIN;

ALTER TABLE public.rooms
  ADD COLUMN cover_path text,
  ADD CONSTRAINT rooms_cover_owned_path CHECK (
    cover_path IS NULL OR (
      split_part(cover_path, '/', 1) = creator_id::text
      AND cover_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    )
  );

CREATE UNIQUE INDEX rooms_cover_path_idx ON public.rooms (cover_path)
  WHERE cover_path IS NOT NULL;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('room-covers', 'room-covers', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']);

-- Match room visibility without granting anonymous access to participant records.
CREATE SCHEMA room_storage;

CREATE FUNCTION room_storage.can_read_room_cover(object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.rooms AS room
    WHERE room.cover_path = object_name AND (
      room.visibility = 'public'
      OR room.creator_id = (SELECT auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.participants AS participant
        WHERE participant.room_id = room.id AND participant.user_id = (SELECT auth.uid())
      )
      OR EXISTS (
        SELECT 1 FROM public.profiles AS profile
        WHERE profile.id = (SELECT auth.uid()) AND profile.role IN ('admin', 'superadmin')
      )
    )
  );
$$;

REVOKE ALL ON FUNCTION room_storage.can_read_room_cover(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION room_storage.can_read_room_cover(text) TO anon, authenticated;

CREATE POLICY room_covers_insert ON storage.objects
FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'room-covers'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
);

CREATE POLICY room_covers_select ON storage.objects
FOR SELECT TO anon, authenticated USING (
  bucket_id = 'room-covers'
  AND (
    (storage.foldername(name))[1] = (SELECT auth.uid())::text
    OR room_storage.can_read_room_cover(name)
  )
);

CREATE POLICY room_covers_delete_unattached ON storage.objects
FOR DELETE TO authenticated USING (
  bucket_id = 'room-covers'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND NOT EXISTS (SELECT 1 FROM public.rooms WHERE cover_path = storage.objects.name)
);

NOTIFY pgrst, 'reload schema';
COMMIT;
