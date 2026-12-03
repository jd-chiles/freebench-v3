-- An incomplete run can have valid grades for individual prompts or pillars.
-- Null means there is insufficient evidence for the aggregate.
alter table public.eval_runs
  alter column overall_score drop not null,
  alter column coding_score drop not null,
  alter column tools_score drop not null,
  alter column if_score drop not null,
  alter column reasoning_score drop not null,
  add column source_revision text,
  add column workflow_run_id bigint,
  add column workflow_run_attempt integer;

-- Keep history and the two published score representations in one transaction.
-- Lock the model row before checking its timestamp so concurrent evals cannot
-- replace a newer result with an older one.
create function public.record_fb_eval_run(p_run jsonb, p_agentic_score numeric default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_run public.eval_runs := jsonb_populate_record(null::public.eval_runs, p_run);
  v_latest timestamptz;
begin
  select fb_eval_measured_at into v_latest
  from public.models
  where canonical_id = v_run.canonical_id
  for update;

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

  if v_run.overall_score is null or v_latest >= v_run.evaluated_at then
    return;
  end if;

  insert into public.benchmark_scores (
    canonical_id, source, metric_key, score, release_tag, raw_model_name, measured_at
  )
  select v_run.canonical_id, 'freebench_eval', metric.key, metric.score,
    v_run.suite_version || ':' || v_run.seed_tag, v_run.provider_model_id, v_run.evaluated_at
  from (values
    ('fb_eval_score', v_run.overall_score),
    ('fb_eval_coding', v_run.coding_score),
    ('fb_eval_tools', v_run.tools_score),
    ('fb_eval_if', v_run.if_score),
    ('fb_eval_reasoning', v_run.reasoning_score)
  ) as metric(key, score)
  on conflict (canonical_id, source, metric_key) do update
  set score = excluded.score,
    release_tag = excluded.release_tag,
    raw_model_name = excluded.raw_model_name,
    measured_at = excluded.measured_at;

  update public.models set
    fb_eval_score = v_run.overall_score,
    fb_eval_coding = v_run.coding_score,
    fb_eval_tools = v_run.tools_score,
    fb_eval_if = v_run.if_score,
    fb_eval_reasoning = v_run.reasoning_score,
    fb_eval_version = v_run.suite_version || ':' || v_run.seed_tag,
    fb_eval_measured_at = v_run.evaluated_at,
    agentic_coding_score = coalesce(p_agentic_score, agentic_coding_score),
    updated_at = now()
  where canonical_id = v_run.canonical_id;
end;
$$;

revoke execute on function public.record_fb_eval_run(jsonb, numeric) from public, anon, authenticated;
grant execute on function public.record_fb_eval_run(jsonb, numeric) to service_role;
