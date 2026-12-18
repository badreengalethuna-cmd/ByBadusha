-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- It creates the places where your text, password and messages are kept,
-- and a folder (bucket) called "photos" for your pictures.

create table if not exists public.kv (
  key text primary key,
  value jsonb not null
);

create table if not exists public.messages (
  id text primary key,
  created_at timestamptz not null default now(),
  name text,
  contact text,
  message text
);

-- Lock both tables so the public can never read or change them.
-- Only your own backend (using the secret key) can.
alter table public.kv enable row level security;
alter table public.messages enable row level security;
grant all on public.kv, public.messages to service_role;

-- Public picture folder: visitors can see the photos, only your backend can add or delete them.
insert into storage.buckets (id, name, public)
values ('photos', 'photos', true)
on conflict (id) do nothing;
