-- ──────────────────────────────────────────────────────────────
-- PHONE CONNECT — optional cloud connection history
-- Run this in Supabase → SQL Editor, then set SUPABASE_URL and
-- SUPABASE_ANON_KEY in AppJet → Settings → Environment variables.
-- The app is fully functional without this: history falls back to
-- localStorage on each device.
-- ──────────────────────────────────────────────────────────────

create extension if not exists pgcrypto;

create table if not exists public.connection_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  peer_name text not null default 'Unknown device',
  peer_type text not null default '',
  role text not null check (role in ('host', 'controller')),
  permissions text[] not null default '{}',
  started_at timestamptz not null default now(),
  ended_at timestamptz not null default now(),
  duration_seconds integer not null default 0,
  transport text not null default 'webrtc',
  created_at timestamptz not null default now()
);

create index if not exists connection_history_user_ended_idx
  on public.connection_history (user_id, ended_at desc);

alter table public.connection_history enable row level security;

-- Anonymous sign-in is enabled for this table, so every row belongs to
-- the anonymous auth user that created it. No cross-user reads possible.
drop policy if exists "history_select_own" on public.connection_history;
create policy "history_select_own"
  on public.connection_history for select
  using (auth.uid() = user_id);

drop policy if exists "history_insert_own" on public.connection_history;
create policy "history_insert_own"
  on public.connection_history for insert
  with check (auth.uid() = user_id);

drop policy if exists "history_delete_own" on public.connection_history;
create policy "history_delete_own"
  on public.connection_history for delete
  using (auth.uid() = user_id);

-- No update policy: history entries are append-only.
revoke all on public.connection_history from anon;
grant select, insert, delete on public.connection_history to authenticated;

-- Keep the table from growing without bound.
create or replace function public.prune_connection_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.connection_history
  where user_id = new.user_id
    and id not in (
      select id from public.connection_history
      where user_id = new.user_id
      order by ended_at desc
      limit 50
    );
  return new;
end;
$$;

drop trigger if exists connection_history_prune on public.connection_history;
create trigger connection_history_prune
  after insert on public.connection_history
  for each row execute function public.prune_connection_history();
