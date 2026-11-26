BEGIN;

ALTER TABLE public.stories
  ADD COLUMN shared_post_id uuid REFERENCES public.posts(id) ON DELETE SET NULL;

CREATE INDEX stories_shared_post_id_idx ON public.stories (shared_post_id)
  WHERE shared_post_id IS NOT NULL;

NOTIFY pgrst, 'reload schema';
COMMIT;
