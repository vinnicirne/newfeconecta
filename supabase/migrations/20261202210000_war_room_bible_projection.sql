BEGIN;

-- Projection follows the existing read and write policies for the room.
ALTER TABLE public.rooms
  ADD COLUMN bible_projection jsonb,
  ADD COLUMN bible_projection_revision integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT rooms_bible_projection_shape CHECK (
    bible_projection IS NULL OR (
      jsonb_typeof(bible_projection) = 'object'
      AND bible_projection ?& ARRAY['reference', 'text']
      AND bible_projection - ARRAY['reference', 'text'] = '{}'::jsonb
      AND jsonb_typeof(bible_projection -> 'reference') = 'string'
      AND jsonb_typeof(bible_projection -> 'text') = 'string'
      AND char_length(btrim(bible_projection ->> 'reference')) BETWEEN 1 AND 64
      AND char_length(btrim(bible_projection ->> 'text')) BETWEEN 1 AND 30000
    )
  );

CREATE FUNCTION public.set_room_bible_projection_revision()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'ended' THEN
    NEW.bible_projection := NULL;
  END IF;

  NEW.bible_projection_revision := CASE
    WHEN TG_OP = 'INSERT' THEN 0
    WHEN NEW.bible_projection IS DISTINCT FROM OLD.bible_projection THEN OLD.bible_projection_revision + 1
    ELSE OLD.bible_projection_revision
  END;
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_room_bible_projection_revision
BEFORE INSERT OR UPDATE ON public.rooms
FOR EACH ROW EXECUTE FUNCTION public.set_room_bible_projection_revision();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'rooms'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
