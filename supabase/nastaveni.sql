-- Plánovač videí: databáze. Vlož celé do Supabase → SQL Editor → Run.
-- Všechno má předponu pl_, takže se to nepotká s jinou appkou ve stejném projektu.
-- Skript se dá pustit opakovaně.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ---------- tabulky ----------
create table if not exists public.pl_videa (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nazev text not null,
  cesta text not null,
  velikost bigint not null default 0,
  delka numeric,
  sirka int,
  vyska int,
  nahled text,
  vytvoreno timestamptz not null default now(),
  unique (id, user_id),
  check (split_part(cesta, '/', 1) = user_id::text),
  check (nahled is null or (nahled like 'data:image/%' and length(nahled) < 200000))
);

create table if not exists public.pl_posty (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  video_id uuid not null,
  popisek text not null default '',
  titulek text not null default '',
  kdy timestamptz,
  stav text not null default 'koncept' check (stav in ('koncept','naplanovano')),
  vytvoreno timestamptz not null default now(),
  unique (id, user_id),
  foreign key (video_id, user_id) references public.pl_videa(id, user_id),
  check (stav = 'koncept' or kdy is not null)
);

create table if not exists public.pl_cile (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  post_id uuid not null,
  sit text not null check (sit in ('instagram','tiktok','youtube','ig_story')),
  -- ceka → bezi/zpracovava → hotovo | dokonci (dodělat v aplikaci sítě) | chyba
  stav text not null default 'ceka' check (stav in ('ceka','bezi','zpracovava','dokonci','hotovo','chyba')),
  externi text,
  url text,
  chyba text,
  zamek timestamptz,
  zacatek timestamptz,
  upraveno timestamptz not null default now(),
  unique (post_id, sit),
  foreign key (post_id, user_id) references public.pl_posty(id, user_id) on delete cascade
);
-- Starší databáze: povolit i Instagram Stories.
alter table public.pl_cile drop constraint if exists pl_cile_sit_check;
alter table public.pl_cile add constraint pl_cile_sit_check check (sit in ('instagram','tiktok','youtube','ig_story'));
create index if not exists pl_cile_stav on public.pl_cile (stav);
create index if not exists pl_posty_kdy on public.pl_posty (kdy) where stav = 'naplanovano';

create table if not exists public.pl_kanaly (
  user_id uuid not null references auth.users(id) on delete cascade,
  sit text not null check (sit in ('instagram','tiktok','youtube')),
  jmeno text not null default '',
  rezim text not null default 'rucne' check (rezim in ('auto','rucne')),
  chyba text,
  pripojeno timestamptz not null default now(),
  primary key (user_id, sit)
);

-- Tokeny a tajný klíč plánovače: z appky nejdou přečíst, vidí je jen serverová funkce.
create table if not exists public.pl_tokeny (
  user_id uuid not null,
  sit text not null,
  externi_id text not null,
  pristup text not null,
  obnova text,
  plati_do timestamptz,
  primary key (user_id, sit),
  foreign key (user_id, sit) references public.pl_kanaly(user_id, sit) on delete cascade
);
create table if not exists public.pl_oauth (
  stav text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  sit text not null,
  vytvoreno timestamptz not null default now()
);
create table if not exists public.pl_nastaveni (
  id boolean primary key default true check (id),
  klic text not null default (gen_random_uuid()::text || gen_random_uuid()::text)
);
insert into public.pl_nastaveni default values on conflict do nothing;

-- ---------- práva ----------
alter table public.pl_videa enable row level security;
alter table public.pl_posty enable row level security;
alter table public.pl_cile enable row level security;
alter table public.pl_kanaly enable row level security;
alter table public.pl_tokeny enable row level security;
alter table public.pl_oauth enable row level security;
alter table public.pl_nastaveni enable row level security;

revoke all on public.pl_videa, public.pl_posty, public.pl_cile, public.pl_kanaly, public.pl_tokeny, public.pl_oauth, public.pl_nastaveni from anon, authenticated;
grant select, insert, update, delete on public.pl_videa, public.pl_posty, public.pl_cile to authenticated;
grant select on public.pl_kanaly to authenticated;
grant update (rezim) on public.pl_kanaly to authenticated;
grant all on public.pl_videa, public.pl_posty, public.pl_cile, public.pl_kanaly, public.pl_tokeny, public.pl_oauth, public.pl_nastaveni to service_role;

drop policy if exists "pl moje" on public.pl_videa;
create policy "pl moje" on public.pl_videa for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "pl moje" on public.pl_posty;
create policy "pl moje" on public.pl_posty for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "pl moje" on public.pl_cile;
create policy "pl moje" on public.pl_cile for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "pl moje" on public.pl_kanaly;
create policy "pl moje" on public.pl_kanaly for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------- úložiště videí (soukromé, max 50 MB na soubor) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pl-videa', 'pl-videa', false, 52428800, array['video/mp4','video/quicktime'])
on conflict (id) do update set public = false, file_size_limit = 52428800, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "pl videa moje" on storage.objects;
create policy "pl videa moje" on storage.objects for all to authenticated
  using (bucket_id = 'pl-videa' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'pl-videa' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------- uložení postu najednou (post i sítě v jedné transakci) ----------
create or replace function public.pl_uloz_post(
  p_id uuid, p_video uuid, p_popisek text, p_titulek text, p_kdy timestamptz, p_stav text, p_site text[]
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid := p_id;
begin
  if p_stav = 'naplanovano' and coalesce(array_length(p_site, 1), 0) = 0 then
    raise exception 'Vyber aspoň jednu síť.';
  end if;
  if 'ig_story' = any(p_site) and not ('instagram' = any(p_site)) then
    raise exception 'Do Stories jde poslat jen video, které vychází i jako Reel.';
  end if;
  if v_id is null then
    insert into public.pl_posty (video_id, popisek, titulek, kdy, stav)
    values (p_video, p_popisek, p_titulek, p_kdy, p_stav) returning id into v_id;
  else
    perform 1 from public.pl_cile where post_id = v_id for update;
    if exists (select 1 from public.pl_cile where post_id = v_id and stav in ('bezi','zpracovava','hotovo','dokonci')) then
      raise exception 'Post už se publikuje nebo je venku, změnit ho nejde.';
    end if;
    update public.pl_posty set video_id = p_video, popisek = p_popisek, titulek = p_titulek, kdy = p_kdy, stav = p_stav where id = v_id;
    if not found then raise exception 'Post neexistuje.'; end if;
    delete from public.pl_cile where post_id = v_id and not (sit = any(p_site));
    update public.pl_cile set stav = 'ceka', chyba = null, externi = null, zamek = null, zacatek = null, upraveno = now() where post_id = v_id;
  end if;
  insert into public.pl_cile (post_id, sit) select v_id, s from unnest(p_site) s on conflict (post_id, sit) do nothing;
  return v_id;
end $$;
revoke all on function public.pl_uloz_post(uuid, uuid, text, text, timestamptz, text, text[]) from public, anon;
grant execute on function public.pl_uloz_post(uuid, uuid, text, text, timestamptz, text, text[]) to authenticated;

-- ---------- kdy má cíl jít ven ----------
-- Stories čekají na Reel: jdou ven hodinu po tom, co je opravdu zveřejněný. Dokud venku není, termín nemají.
create or replace function public.pl_termin(p_post uuid, p_sit text, p_kdy timestamptz)
returns timestamptz language sql stable set search_path = '' as $$
  select case when p_sit <> 'ig_story' then p_kdy
    else (select r.upraveno + interval '1 hour' from public.pl_cile r where r.post_id = p_post and r.sit = 'instagram' and r.stav = 'hotovo') end
$$;
create or replace function public.pl_ucet(p_sit text) returns text language sql immutable set search_path = '' as $$
  select case when p_sit = 'ig_story' then 'instagram' else p_sit end
$$;
revoke all on function public.pl_termin(uuid, text, timestamptz), public.pl_ucet(text) from public, anon, authenticated;

-- ---------- převzetí práce plánovačem (každý cíl dostane právě jeden běh) ----------
create or replace function public.pl_prevezmi(p_limit int default 3)
returns setof public.pl_cile language plpgsql security definer set search_path = '' as $$
begin
  -- Běh spadl uprostřed. U Instagramu ještě nic venku není, zkusí se znovu.
  -- U TikToku a YouTube už video mohlo odejít, proto rozhodne člověk.
  update public.pl_cile set stav = 'ceka', zamek = null, upraveno = now()
   where stav = 'bezi' and sit in ('instagram','ig_story') and externi is null and zamek < now() - interval '6 minutes';
  update public.pl_cile set stav = 'chyba', zamek = null, upraveno = now(),
         chyba = 'Nahrávání se přerušilo. Než dáš zkusit znovu, podívej se na síť, jestli tam video už není.'
   where stav = 'bezi' and zamek < now() - interval '6 minutes';
  update public.pl_cile c set stav = 'chyba', upraveno = now(), chyba = 'Termín propadl o víc než 6 hodin, video jsem radši neposlal. Naplánuj ho znovu.'
    from public.pl_posty p, public.pl_kanaly k
   where p.id = c.post_id and k.user_id = c.user_id and k.sit = public.pl_ucet(c.sit) and k.rezim = 'auto'
     and c.stav = 'ceka' and p.stav = 'naplanovano' and public.pl_termin(p.id, c.sit, p.kdy) <= now()
     and greatest(public.pl_termin(p.id, c.sit, p.kdy), c.upraveno) < now() - interval '6 hours';

  return query
  update public.pl_cile c
     set stav = case when c.stav = 'ceka' then 'bezi' else c.stav end,
         zamek = now(), zacatek = coalesce(c.zacatek, now()), upraveno = now()
   where c.id in (
     select x.id from public.pl_cile x
       join public.pl_posty p on p.id = x.post_id
       join public.pl_kanaly k on k.user_id = x.user_id and k.sit = public.pl_ucet(x.sit)
      where p.stav = 'naplanovano' and public.pl_termin(p.id, x.sit, p.kdy) <= now()
        and ((x.stav = 'ceka' and k.rezim = 'auto')
          or (x.stav = 'zpracovava' and (x.zamek is null or x.zamek < now() - interval '40 seconds')))
      order by p.kdy limit p_limit
      for update of x skip locked)
  returning c.*;
end $$;
revoke all on function public.pl_prevezmi(int) from public, anon, authenticated;
grant execute on function public.pl_prevezmi(int) to service_role;

-- ---------- budík: každou minutu se podívá, jestli je co dělat ----------
create or replace function public.pl_budik() returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (
       select 1 from public.pl_cile c join public.pl_posty p on p.id = c.post_id
         join public.pl_kanaly k on k.user_id = c.user_id and k.sit = public.pl_ucet(c.sit)
        where p.stav = 'naplanovano' and public.pl_termin(p.id, c.sit, p.kdy) <= now()
          and ((c.stav = 'ceka' and k.rezim = 'auto') or c.stav in ('bezi','zpracovava')))
     or (extract(minute from now()) = 7 and exists (
       select 1 from public.pl_tokeny where sit = 'instagram' and plati_do < now() + interval '20 days'))
  then
    perform net.http_post(
      url := 'https://zxatoaekbanyzqynmcpd.supabase.co/functions/v1/planovac',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-planovac-klic', (select klic from public.pl_nastaveni)),
      body := '{"akce":"tick"}'::jsonb,
      timeout_milliseconds := 5000);
  end if;
end $$;
revoke all on function public.pl_budik() from public, anon, authenticated;
select cron.schedule('planovac-videi', '* * * * *', 'select public.pl_budik()');
