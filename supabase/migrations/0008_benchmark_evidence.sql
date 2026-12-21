-- Additive provenance-aware evidence store for public benchmark observations.
-- Legacy benchmark_scores and public score materialization remain unchanged.
create table if not exists public.benchmark_evidence (
  id bigint generated always as identity primary key,
  source_slug text not null,
  evaluator text not null,
  provenance_class text not null check (
    provenance_class in (
      'benchmark_run',
      'independent_run',
      'lab_reported',
      'third_party_aggregate',
      'unclear'
    )
  ),
  benchmark_family text not null,
  benchmark_version text not null,
  category text not null,
  metric_key text not null,
  raw_model_id text not null,
  -- Deliberately not a foreign key to public.models: benchmark evidence must
  -- remain independent of provider availability and route catalog lifecycle.
  canonical_id text,
  model_match_status text not null check (
    model_match_status in ('matched', 'unmatched', 'ambiguous')
  ),
  model_match_confidence numeric(4, 3) check (
    model_match_confidence is null or (model_match_confidence >= 0 and model_match_confidence <= 1)
  ),
  score numeric(12, 5) not null,
  score_unit text not null,
  source_url text not null,
  published_at timestamptz,
  retrieved_at timestamptz not null,
  protocol_metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint benchmark_evidence_model_match_consistent check (
    (canonical_id is not null and model_match_status = 'matched')
    or (canonical_id is null and model_match_status in ('unmatched', 'ambiguous'))
  ),
  constraint benchmark_evidence_source_record_unique unique (
    source_slug,
    benchmark_version,
    raw_model_id,
    metric_key
  )
);

create index if not exists benchmark_evidence_model_category_idx
  on public.benchmark_evidence (canonical_id, category, benchmark_family);

create index if not exists benchmark_evidence_source_release_idx
  on public.benchmark_evidence (source_slug, benchmark_version, retrieved_at desc);

alter table public.benchmark_evidence enable row level security;

drop policy if exists "Public read benchmark_evidence" on public.benchmark_evidence;
create policy "Public read benchmark_evidence" on public.benchmark_evidence
  for select using (true);

grant select on public.benchmark_evidence to anon, authenticated;
grant select, insert, update, delete on public.benchmark_evidence to service_role;
grant usage, select on sequence public.benchmark_evidence_id_seq to service_role;
