-- BarBenja cloud-sync: één tabel met alle records van de app, per gebruiker afgeschermd.
-- Eén keer uitvoeren in de SQL Editor van je Supabase-project (zie README.md hiernaast).

create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  store      text        not null check (store in ('instellingen', 'oefeningen', 'schema_dagen', 'sessies', 'sets')),
  id         text        not null,
  updated_at timestamptz not null,   -- tijdstempel van de app (wie het nieuwst is, wint)
  synced_at  timestamptz not null default now(),  -- servertijd van de laatste wijziging (voor ophalen)
  data       jsonb       not null,   -- het volledige record zoals de app het bewaart
  primary key (user_id, store, id)
);

create index if not exists records_synced_at on public.records (user_id, synced_at);

-- Alleen je eigen rijen, en nooit verwijderen: er is bewust geen delete-policy.
alter table public.records enable row level security;

drop policy if exists "eigen records lezen" on public.records;
create policy "eigen records lezen" on public.records
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "eigen records toevoegen" on public.records;
create policy "eigen records toevoegen" on public.records
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists "eigen records bijwerken" on public.records;
create policy "eigen records bijwerken" on public.records
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Een oudere versie van een record kan een nieuwere nooit overschrijven; elke echte wijziging krijgt
-- een nieuwe synced_at, zodat andere apparaten hem ophalen.
create or replace function public.records_bewaak()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at <= old.updated_at then
    return null;  -- overslaan: wat er staat is nieuwer of gelijk
  end if;
  new.synced_at := now();
  return new;
end
$$;

drop trigger if exists records_bewaak on public.records;
create trigger records_bewaak
  before insert or update on public.records
  for each row execute function public.records_bewaak();
