-- FreeBench Social Draft Queue Migration (Idempotent)
-- Stores deduplicated auto-generated social drafts with optional X/Bluesky publish tracking.

create table if not exists public.social_queue (
  id bigint generated always as identity primary key,
  event_key text not null unique,
  category text not null,
  title text not null,
  draft_text text not null,
  source_url text not null,
  og_image_url text,
  status text not null default 'draft' check (status in ('draft', 'posted', 'skipped')),
  x_tweet_id text,
  bluesky_uri text,
  created_at timestamptz not null default now(),
  posted_at timestamptz
);

create index if not exists idx_social_queue_status_created
  on public.social_queue (status, created_at desc);

alter table public.social_queue enable row level security;

drop policy if exists "Public read social_queue" on public.social_queue;
create policy "Public read social_queue" on public.social_queue
  for select to anon, authenticated using (true);
