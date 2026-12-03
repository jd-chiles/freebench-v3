-- Serialize LiveBench release ordering and derived agentic-score publication
-- at the database row that owns the current score.

create or replace function public.guard_livebench_score_release()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
    and old.source = 'livebench'
    and new.source = 'livebench'
    and old.release_tag is not null
    and (new.release_tag is null or new.release_tag < old.release_tag)
  then
    -- A BEFORE UPDATE trigger returning NULL skips the conflicting row, so
    -- the batch RPC's affected-row count excludes stale release candidates.
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists benchmark_scores_livebench_release_guard on public.benchmark_scores;
create trigger benchmark_scores_livebench_release_guard
before update on public.benchmark_scores
for each row execute function public.guard_livebench_score_release();

-- Keep this calculation in step with lib/scoring/composite.ts. It runs while
-- the model row is locked, so both sync and FB-Eval publication use the latest
-- committed benchmark inputs.
create or replace function public.calculate_agentic_coding_score(
  p_swebench numeric,
  p_aider numeric,
  p_livebench_coding numeric,
  p_bfcl numeric,
  p_livebench_reasoning numeric,
  p_context_window integer,
  p_supports_tools boolean,
  p_fb_eval_coding numeric,
  p_fb_eval_tools numeric,
  p_fb_eval_reasoning numeric
)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_external boolean := coalesce((
    (p_swebench between 0 and 100)
    or (p_aider between 0 and 100)
    or (p_livebench_coding between 0 and 100)
    or (p_bfcl between 0 and 100)
  ), false);
  v_has_eval boolean := coalesce((
    (p_fb_eval_coding between 0 and 100)
    or (p_fb_eval_tools between 0 and 100)
  ), false);
  v_weight numeric := 0;
  v_sum numeric := 0;
  v_value numeric;
  v_headroom numeric;
begin
  if p_supports_tools is false then
    return null;
  end if;
  if not v_external and not v_has_eval then
    return null;
  end if;

  if v_external then
    if p_swebench between 0 and 100 then v_sum := v_sum + p_swebench * 0.30; v_weight := v_weight + 0.30; end if;
    if p_aider between 0 and 100 then v_sum := v_sum + p_aider * 0.25; v_weight := v_weight + 0.25; end if;
    if p_livebench_coding between 0 and 100 then v_sum := v_sum + p_livebench_coding * 0.20; v_weight := v_weight + 0.20; end if;
    if p_bfcl between 0 and 100 then v_sum := v_sum + p_bfcl * 0.15; v_weight := v_weight + 0.15; end if;
    if p_livebench_reasoning between 0 and 100 then v_sum := v_sum + p_livebench_reasoning * 0.05; v_weight := v_weight + 0.05; end if;
  else
    if p_fb_eval_coding between 0 and 100 then v_sum := v_sum + p_fb_eval_coding * 0.20; v_weight := v_weight + 0.20; end if;
    if p_fb_eval_tools between 0 and 100 then v_sum := v_sum + p_fb_eval_tools * 0.15; v_weight := v_weight + 0.15; end if;
    v_value := case
      when p_livebench_reasoning between 0 and 100 then p_livebench_reasoning
      when p_fb_eval_reasoning between 0 and 100 then p_fb_eval_reasoning
      else null
    end;
    if v_value is not null then v_sum := v_sum + v_value * 0.05; v_weight := v_weight + 0.05; end if;
  end if;

  if p_context_window > 0 then
    v_headroom := case
      when p_context_window >= 200000 then 100
      when p_context_window >= 128000 then 90
      when p_context_window >= 64000 then 75
      when p_context_window >= 32000 then 55
      else 35
    end;
    v_sum := v_sum + v_headroom * 0.05;
    v_weight := v_weight + 0.05;
  end if;
  if v_weight <= 0 then return null; end if;
  if v_external and v_weight < 0.5 then
    return round((v_sum + 0.15 * (1 - v_weight) * 50) / (v_weight + 0.15 * (1 - v_weight)), 2);
  end if;
  return round(v_sum / v_weight, 2);
end;
$$;

create or replace function public.recompute_agentic_coding_score(p_canonical_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_model public.models;
begin
  select * into v_model from public.models where canonical_id = p_canonical_id;
  if not found then return; end if;

  update public.models set agentic_coding_score = public.calculate_agentic_coding_score(
    (select score from public.benchmark_scores where canonical_id = p_canonical_id and source = 'swebench' and metric_key = 'swebench_verified'),
    (select score from public.benchmark_scores where canonical_id = p_canonical_id and source = 'aider' and metric_key = 'aider_polyglot'),
    (select score from public.benchmark_scores where canonical_id = p_canonical_id and source = 'livebench' and metric_key = 'livebench_coding'),
    (select score from public.benchmark_scores where canonical_id = p_canonical_id and source = 'bfcl' and metric_key = 'bfcl_overall'),
    (select score from public.benchmark_scores where canonical_id = p_canonical_id and source = 'livebench' and metric_key = 'livebench_reasoning'),
    v_model.context_window, v_model.supports_tools,
    (select score from public.benchmark_scores where canonical_id = p_canonical_id and source = 'freebench_eval' and metric_key = 'fb_eval_coding'),
    (select score from public.benchmark_scores where canonical_id = p_canonical_id and source = 'freebench_eval' and metric_key = 'fb_eval_tools'),
    (select score from public.benchmark_scores where canonical_id = p_canonical_id and source = 'freebench_eval' and metric_key = 'fb_eval_reasoning')
  ), updated_at = now() where canonical_id = p_canonical_id;
end;
$$;

-- Sync and FB-Eval both lock models before touching benchmark_scores. This
-- batch RPC takes those locks in a stable order, writes all source metrics,
-- then recomputes each affected derived score once.
drop function if exists public.upsert_benchmark_scores(jsonb);
create or replace function public.upsert_benchmark_scores(p_scores jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_accepted integer;
begin
  for v_id in
    select distinct r.canonical_id
    from jsonb_to_recordset(p_scores) as r(canonical_id text)
    order by r.canonical_id
  loop
    perform 1 from public.models where canonical_id = v_id for update;
  end loop;

  insert into public.benchmark_scores (
    canonical_id, source, metric_key, score, release_tag, raw_model_name, measured_at
  )
  select r.canonical_id, r.source, r.metric_key, r.score, r.release_tag, r.raw_model_name, r.measured_at
  from jsonb_to_recordset(p_scores) as r(
    canonical_id text, source text, metric_key text, score numeric(6, 2),
    release_tag text, raw_model_name text, measured_at timestamptz
  )
  on conflict (canonical_id, source, metric_key) do update set
    score = excluded.score,
    release_tag = excluded.release_tag,
    raw_model_name = excluded.raw_model_name,
    measured_at = excluded.measured_at;
  get diagnostics v_accepted = row_count;

  for v_id in
    select distinct r.canonical_id
    from jsonb_to_recordset(p_scores) as r(canonical_id text)
    order by r.canonical_id
  loop
    perform public.recompute_agentic_coding_score(v_id);
  end loop;
  return v_accepted;
end;
$$;

revoke execute on function public.guard_livebench_score_release() from public, anon, authenticated;
revoke execute on function public.calculate_agentic_coding_score(numeric,numeric,numeric,numeric,numeric,integer,boolean,numeric,numeric,numeric) from public, anon, authenticated;
revoke execute on function public.recompute_agentic_coding_score(text) from public, anon, authenticated;
revoke execute on function public.upsert_benchmark_scores(jsonb) from public, anon, authenticated;
grant execute on function public.calculate_agentic_coding_score(numeric,numeric,numeric,numeric,numeric,integer,boolean,numeric,numeric,numeric) to service_role;
grant execute on function public.upsert_benchmark_scores(jsonb) to service_role;

-- Existing rows gain a current derived score as part of the migration.
do $$
declare v_id text;
begin
  for v_id in select canonical_id from public.models loop
    perform public.recompute_agentic_coding_score(v_id);
  end loop;
end;
$$;

create or replace function public.bulk_update_model_scores_guarded(p_scores jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Freeze the model set and external score evidence while this cohort
  -- publishes. This blocks model-first RPC writers before they can take
  -- score-row locks, and lets pre-RPC REST writers finish before validation.
  lock table public.models in exclusive mode;
  lock table public.benchmark_scores in share mode;

  if exists (
    select 1 from public.models m
    where not exists (
      select 1 from jsonb_to_recordset(p_scores) as s(canonical_id text)
      where s.canonical_id = m.canonical_id
    )
  ) or exists (
    select 1 from jsonb_to_recordset(p_scores) as s(canonical_id text)
    where not exists (select 1 from public.models m where m.canonical_id = s.canonical_id)
  ) or (
    select count(*) <> count(distinct s.canonical_id)
    from jsonb_to_recordset(p_scores) as s(canonical_id text)
  ) then
    raise exception using errcode = '40001', message = 'stale benchmark model cohort; retry sync';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_scores) as s(
      canonical_id text,
      eci_score numeric(6, 2), livebench_global numeric(6, 2), livebench_coding numeric(6, 2),
      livebench_reasoning numeric(6, 2), livebench_math numeric(6, 2), livebench_if numeric(6, 2),
      livebench_data numeric(6, 2), bfcl_overall numeric(6, 2), aider_polyglot numeric(6, 2),
      swebench_verified numeric(6, 2)
    )
    cross join lateral (values
      ('epoch', 'eci_score', s.eci_score),
      ('livebench', 'livebench_global', s.livebench_global),
      ('livebench', 'livebench_coding', s.livebench_coding),
      ('livebench', 'livebench_reasoning', s.livebench_reasoning),
      ('livebench', 'livebench_math', s.livebench_math),
      ('livebench', 'livebench_if', s.livebench_if),
      ('livebench', 'livebench_data', s.livebench_data),
      ('bfcl', 'bfcl_overall', s.bfcl_overall),
      ('aider', 'aider_polyglot', s.aider_polyglot),
      ('swebench', 'swebench_verified', s.swebench_verified)
    ) as metric(source, metric_key, score)
    left join public.benchmark_scores b
      on b.canonical_id = s.canonical_id
      and b.source = metric.source
      and b.metric_key = metric.metric_key
    where metric.score is distinct from b.score
  ) then
    raise exception using errcode = '40001', message = 'stale benchmark score snapshot; retry sync';
  end if;

  update public.models m
  set
    eci_score = s.eci_score,
    livebench_global = s.livebench_global,
    livebench_coding = s.livebench_coding,
    livebench_reasoning = s.livebench_reasoning,
    livebench_math = s.livebench_math,
    livebench_if = s.livebench_if,
    livebench_data = s.livebench_data,
    bfcl_overall = s.bfcl_overall,
    aider_polyglot = s.aider_polyglot,
    swebench_verified = s.swebench_verified,
    freebench_score = s.freebench_score,
    -- The benchmark-score batch RPC owns this derived score; never overwrite
    -- it from this stale JS snapshot.
    agentic_coding_score = m.agentic_coding_score,
    benchmark_coverage = coalesce(s.benchmark_coverage, 0),
    updated_at = now()
  from jsonb_to_recordset(p_scores) as s(
    canonical_id text,
    eci_score numeric(6, 2), livebench_global numeric(6, 2), livebench_coding numeric(6, 2),
    livebench_reasoning numeric(6, 2), livebench_math numeric(6, 2), livebench_if numeric(6, 2),
    livebench_data numeric(6, 2), bfcl_overall numeric(6, 2), aider_polyglot numeric(6, 2),
    swebench_verified numeric(6, 2), freebench_score numeric(6, 2),
    agentic_coding_score numeric(6, 2), benchmark_coverage smallint
  )
  where m.canonical_id = s.canonical_id;
end;
$$;

-- Keep the pre-existing RPC available to deployed sync workers while routing
-- them through the same stale-snapshot validation during rollout.
create or replace function public.bulk_update_model_scores(p_scores jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.bulk_update_model_scores_guarded(p_scores);
end;
$$;

revoke execute on function public.bulk_update_model_scores_guarded(jsonb) from public, anon, authenticated;
grant execute on function public.bulk_update_model_scores_guarded(jsonb) to service_role;
revoke execute on function public.bulk_update_model_scores(jsonb) from public, anon, authenticated;
grant execute on function public.bulk_update_model_scores(jsonb) to service_role;

create or replace function public.record_fb_eval_run(p_run jsonb, p_agentic_score numeric default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_run public.eval_runs := jsonb_populate_record(null::public.eval_runs, p_run);
  v_latest timestamptz;
  v_model public.models;
begin
  select * into v_model from public.models where canonical_id = v_run.canonical_id for update;
  v_latest := v_model.fb_eval_measured_at;

  insert into public.eval_runs (
    canonical_id, provider_slug, provider_model_id, suite_version, seed_tag,
    overall_score, coding_score, tools_score, if_score, reasoning_score,
    passed_count, total_count, avg_latency_ms, prompt_results, evaluated_at,
    source_revision, workflow_run_id, workflow_run_attempt
  ) values (
    v_run.canonical_id, v_run.provider_slug, v_run.provider_model_id, v_run.suite_version, v_run.seed_tag,
    v_run.overall_score, v_run.coding_score, v_run.tools_score, v_run.if_score, v_run.reasoning_score,
    v_run.passed_count, v_run.total_count, v_run.avg_latency_ms, v_run.prompt_results, v_run.evaluated_at,
    v_run.source_revision, v_run.workflow_run_id, v_run.workflow_run_attempt
  );

  if v_run.overall_score is null or v_latest >= v_run.evaluated_at then return; end if;

  insert into public.benchmark_scores (canonical_id, source, metric_key, score, release_tag, raw_model_name, measured_at)
  select v_run.canonical_id, 'freebench_eval', metric.key, metric.score,
    v_run.suite_version || ':' || v_run.seed_tag, v_run.provider_model_id, v_run.evaluated_at
  from (values
    ('fb_eval_score', v_run.overall_score), ('fb_eval_coding', v_run.coding_score),
    ('fb_eval_tools', v_run.tools_score), ('fb_eval_if', v_run.if_score),
    ('fb_eval_reasoning', v_run.reasoning_score)
  ) as metric(key, score)
  on conflict (canonical_id, source, metric_key) do update set
    score = excluded.score, release_tag = excluded.release_tag,
    raw_model_name = excluded.raw_model_name, measured_at = excluded.measured_at;

  update public.models set
    fb_eval_score = v_run.overall_score, fb_eval_coding = v_run.coding_score,
    fb_eval_tools = v_run.tools_score, fb_eval_if = v_run.if_score,
    fb_eval_reasoning = v_run.reasoning_score,
    fb_eval_version = v_run.suite_version || ':' || v_run.seed_tag,
    fb_eval_measured_at = v_run.evaluated_at,
    agentic_coding_score = public.calculate_agentic_coding_score(
      (select score from public.benchmark_scores where canonical_id = v_run.canonical_id and source = 'swebench' and metric_key = 'swebench_verified'),
      (select score from public.benchmark_scores where canonical_id = v_run.canonical_id and source = 'aider' and metric_key = 'aider_polyglot'),
      (select score from public.benchmark_scores where canonical_id = v_run.canonical_id and source = 'livebench' and metric_key = 'livebench_coding'),
      (select score from public.benchmark_scores where canonical_id = v_run.canonical_id and source = 'bfcl' and metric_key = 'bfcl_overall'),
      (select score from public.benchmark_scores where canonical_id = v_run.canonical_id and source = 'livebench' and metric_key = 'livebench_reasoning'), v_model.context_window,
      v_model.supports_tools, v_run.coding_score, v_run.tools_score, v_run.reasoning_score
    ),
    updated_at = now()
  where canonical_id = v_run.canonical_id;
end;
$$;

revoke execute on function public.record_fb_eval_run(jsonb, numeric) from public, anon, authenticated;
grant execute on function public.record_fb_eval_run(jsonb, numeric) to service_role;
