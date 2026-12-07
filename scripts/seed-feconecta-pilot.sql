-- Conteúdo fictício para uma demonstração em homologação.
-- psql "$PILOT_DATABASE_URL" -v pilot_owner_id='<UUID do perfil em homologação>' -f scripts/seed-feconecta-pilot.sql
\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE pilot_context (owner_id uuid NOT NULL) ON COMMIT DROP;
INSERT INTO pilot_context VALUES (:'pilot_owner_id'::uuid);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles p JOIN pilot_context c ON c.owner_id = p.id) THEN
    RAISE EXCEPTION 'O perfil informado para o piloto não existe.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.churches ch CROSS JOIN pilot_context c
    WHERE ch.slug IN ('piloto-comunidade-esperanca', 'piloto-comunidade-caminho')
      AND ch.pastor_id IS DISTINCT FROM c.owner_id
  ) THEN
    RAISE EXCEPTION 'Uma das igrejas de demonstração pertence a outro perfil.';
  END IF;
END;
$$;

INSERT INTO public.churches (slug, name, pastor_id, slogan, description)
SELECT seed.slug, seed.name, c.owner_id, seed.slogan, seed.description
FROM pilot_context c CROSS JOIN (VALUES
  ('piloto-comunidade-esperanca', 'Comunidade Esperança · Demonstração', 'Fé e cuidado no bairro',
   'Igreja fictícia para testar eventos, comunicação e integração de membros no FéConecta.'),
  ('piloto-comunidade-caminho', 'Comunidade do Caminho · Demonstração', 'Comunhão durante a semana',
   'Igreja fictícia para testar células, pedidos de oração e encontros da comunidade.')
) AS seed(slug, name, slogan, description)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.church_members (church_id, user_id, role, approved)
SELECT ch.id, c.owner_id, 'pastor', true
FROM pilot_context c JOIN public.churches ch ON ch.pastor_id = c.owner_id
WHERE ch.slug IN ('piloto-comunidade-esperanca', 'piloto-comunidade-caminho')
ON CONFLICT (church_id, user_id) DO NOTHING;

INSERT INTO public.events (id, author_id, church_id, title, description, location, starts_at, ends_at, is_public)
SELECT seed.id::uuid, c.owner_id, ch.id, seed.title, seed.description, 'Ambiente de demonstração',
       now() + seed.starts_in, now() + seed.starts_in + interval '90 minutes', true
FROM pilot_context c CROSS JOIN (VALUES
  ('6c1a1000-0000-4000-8000-000000000001', 'piloto-comunidade-esperanca', interval '2 days',
   'Encontro de acolhimento · Demonstração', 'Agenda fictícia para testar a confirmação de presença e conhecer o fluxo de recepção.'),
  ('6c1a1000-0000-4000-8000-000000000002', 'piloto-comunidade-caminho', interval '5 days',
   'Mutirão solidário · Demonstração', 'Agenda fictícia para apresentar como a igreja pode organizar uma ação comunitária.')
) AS seed(id, slug, starts_in, title, description)
JOIN public.churches ch ON ch.slug = seed.slug AND ch.pastor_id = c.owner_id
ON CONFLICT (id) DO UPDATE SET starts_at = EXCLUDED.starts_at, ends_at = EXCLUDED.ends_at
WHERE events.author_id = EXCLUDED.author_id AND events.ends_at < now();

INSERT INTO public.polls (id, author_id, question, options, expires_at, is_public)
SELECT '6c1a1000-0000-4000-8000-000000000003', owner_id,
       'Demonstração · Qual horário facilita sua participação na reunião de oração?',
       '[{"id":"morning","text":"Manhã"},{"id":"afternoon","text":"Tarde"},{"id":"evening","text":"Noite"}]'::jsonb,
       now() + interval '14 days', true
FROM pilot_context
ON CONFLICT (id) DO UPDATE SET expires_at = EXCLUDED.expires_at
WHERE polls.author_id = EXCLUDED.author_id AND polls.expires_at < now();

INSERT INTO public.rooms (id, creator_id, name, scheduled_at, duration_minutes, status, visibility)
SELECT '6c1a1000-0000-4000-8000-000000000004', owner_id,
       'Oração pela comunidade · Demonstração', now() + interval '1 day', 15, 'active', 'public'
FROM pilot_context
ON CONFLICT (id) DO UPDATE SET scheduled_at = EXCLUDED.scheduled_at, status = 'active', ended_at = NULL
WHERE rooms.creator_id = EXCLUDED.creator_id
  AND (rooms.status = 'ended' OR rooms.scheduled_at + interval '15 minutes' < now());

INSERT INTO public.participants (room_id, user_id, role)
SELECT r.id, c.owner_id, 'creator'
FROM public.rooms r JOIN pilot_context c ON c.owner_id = r.creator_id
WHERE r.id = '6c1a1000-0000-4000-8000-000000000004'
ON CONFLICT (room_id, user_id) DO NOTHING;

COMMIT;
