create table public.profile_registration_details (
    profile_id uuid primary key references public.profiles(id) on delete cascade,
    birthdate date not null,
    gender text not null check (gender in ('masculino', 'feminino')),
    phone text not null check (char_length(phone) between 10 and 20),
    country text not null check (char_length(btrim(country)) between 1 and 50),
    state text not null check (char_length(btrim(state)) between 1 and 50),
    city text not null check (char_length(btrim(city)) between 1 and 100),
    church text not null default '' check (char_length(church) <= 100),
    guardian_email text
);

alter table public.profile_registration_details enable row level security;
revoke all on public.profile_registration_details from public, anon, authenticated;
grant select, insert, update on public.profile_registration_details to authenticated;
grant all on public.profile_registration_details to service_role;

create policy "Account or administrators read registration details"
on public.profile_registration_details for select to authenticated
using (
    profile_id = (select auth.uid())
    or exists (
        select 1 from public.profiles p
        where p.id = (select auth.uid()) and p.role in ('admin', 'superadmin')
    )
);

create policy "Accounts insert their registration details"
on public.profile_registration_details for insert to authenticated
with check (profile_id = (select auth.uid()));

create policy "Accounts update their registration details"
on public.profile_registration_details for update to authenticated
using (profile_id = (select auth.uid()))
with check (profile_id = (select auth.uid()));

create table public.profile_registration_guardian_tokens (
    profile_id uuid primary key references public.profile_registration_details(profile_id) on delete cascade,
    token text not null unique,
    guardian_email text not null,
    expires_at timestamptz not null
);

alter table public.profile_registration_guardian_tokens enable row level security;
revoke all on public.profile_registration_guardian_tokens from public, anon, authenticated;
grant all on public.profile_registration_guardian_tokens to service_role;

create function public.save_google_registration(registration jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
    account_id uuid := auth.uid();
    date_of_birth date := (registration->>'birthdate')::date;
    guardian_address text := nullif(lower(btrim(registration->>'guardian_email')), '');
    under_18 boolean;
    previous_guardian_address text;
begin
    if account_id is null or date_of_birth is null or date_of_birth > current_date - interval '13 years' then
        raise exception 'Data de nascimento inválida para cadastro';
    end if;
    if coalesce(registration->>'accepted_terms', '') <> 'true'
       or coalesce(registration->>'username', '') !~ '^[a-z0-9_]{3,30}$' then
        raise exception 'Confira o nome de usuário e o aceite dos termos';
    end if;
    under_18 := date_of_birth > current_date - interval '18 years';
    if under_18 and (guardian_address is null or guardian_address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
        raise exception 'Informe o e-mail do responsável';
    end if;

    select coalesce(d.guardian_email, p.guardian_email) into previous_guardian_address
    from public.profiles p
    left join public.profile_registration_details d on d.profile_id = p.id
    where p.id = account_id
    for update of p;

    update public.profiles
    set username = registration->>'username',
        accepted_terms = true,
        accepted_terms_at = coalesce(accepted_terms_at, now()),
        is_minor = under_18,
        guardian_approved = case
            when under_18 and previous_guardian_address is distinct from guardian_address then false
            else guardian_approved
        end
    where id = account_id;

    if not found then
        insert into public.profiles (id, username, full_name, email, role, accepted_terms, accepted_terms_at, is_minor)
        values (
            account_id, registration->>'username',
            coalesce(auth.jwt()->'user_metadata'->>'full_name', registration->>'username'),
            auth.jwt()->>'email', 'user', true, now(), under_18
        );
    end if;

    insert into public.profile_registration_details (
        profile_id, birthdate, gender, phone, country, state, city, church, guardian_email
    ) values (
        account_id, date_of_birth, registration->>'gender', registration->>'phone',
        registration->>'country', registration->>'state', registration->>'city',
        coalesce(registration->>'church', ''), case when under_18 then guardian_address end
    )
    on conflict (profile_id) do update set
        birthdate = excluded.birthdate,
        gender = excluded.gender,
        phone = excluded.phone,
        country = excluded.country,
        state = excluded.state,
        city = excluded.city,
        church = excluded.church,
        guardian_email = excluded.guardian_email;
end;
$$;

revoke all on function public.save_google_registration(jsonb) from public, anon;
grant execute on function public.save_google_registration(jsonb) to authenticated;
create function public.approve_registration_guardian(approval_token text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
    account_id uuid;
    approved_name text;
begin
    delete from public.profile_registration_guardian_tokens
    where token = approval_token and expires_at > now()
      and exists (
          select 1 from public.profile_registration_details d
          where d.profile_id = profile_registration_guardian_tokens.profile_id
            and d.guardian_email = profile_registration_guardian_tokens.guardian_email
      )
    returning profile_id into account_id;

    if account_id is null then
        if exists (select 1 from public.profile_registration_guardian_tokens where token = approval_token) then
            return jsonb_build_object('status', 'expired');
        end if;
        return null;
    end if;

    update public.profiles
    set guardian_approved = true, guardian_approved_at = now()
    where id = account_id and is_minor = true and guardian_approved is distinct from true
    returning full_name into approved_name;

    if not found then
        return jsonb_build_object('status', 'already_approved');
    end if;
    return jsonb_build_object('status', 'approved', 'name', approved_name);
end;
$$;

revoke all on function public.approve_registration_guardian(text) from public, anon, authenticated;
grant execute on function public.approve_registration_guardian(text) to service_role;

notify pgrst, 'reload schema';
