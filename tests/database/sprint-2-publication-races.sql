-- Run after migrations 0001-0007 against an isolated Postgres database.
-- Everything is rolled back, including the fixture model and score rows.
begin;

-- Mirror the test-only grants normally supplied by Supabase service_role.
grant select, insert, update on public.models, public.benchmark_scores, public.eval_runs to service_role;
grant usage, select on sequence public.eval_runs_id_seq to service_role;
alter role service_role bypassrls;

do $$
begin
  if to_regprocedure('public.record_fb_eval_run(jsonb,numeric)') is null
    or to_regprocedure('public.calculate_agentic_coding_score(numeric,numeric,numeric,numeric,numeric,integer,boolean,numeric,numeric,numeric)') is null then
    raise exception 'Sprint 2 publication migrations are not applied';
  end if;
  if not has_function_privilege('service_role', 'public.upsert_benchmark_scores(jsonb)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.bulk_update_model_scores_guarded(jsonb)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.bulk_update_model_scores(jsonb)', 'EXECUTE')
    or not has_function_privilege('service_role', 'public.calculate_agentic_coding_score(numeric,numeric,numeric,numeric,numeric,integer,boolean,numeric,numeric,numeric)', 'EXECUTE')
    or has_function_privilege('anon', 'public.upsert_benchmark_scores(jsonb)', 'EXECUTE')
    or has_function_privilege('anon', 'public.bulk_update_model_scores_guarded(jsonb)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.upsert_benchmark_scores(jsonb)', 'EXECUTE') then
    raise exception 'Benchmark score RPC grants are not least-privilege';
  end if;
end;
$$;

insert into public.models (canonical_id, display_name, supports_tools, context_window)
values ('s2-regression-model', 'Sprint 2 regression fixture', true, 128000);

-- A newer LiveBench release must survive a subsequent older upsert.
set local role service_role;
select public.upsert_benchmark_scores(jsonb_build_array(jsonb_build_object(
  'canonical_id', 's2-regression-model', 'source', 'livebench', 'metric_key', 'livebench_coding',
  'score', 80, 'release_tag', '2026_06_25', 'raw_model_name', 'fixture', 'measured_at', now()
)));
reset role;
set local role service_role;
select public.upsert_benchmark_scores(jsonb_build_array(jsonb_build_object(
  'canonical_id', 's2-regression-model', 'source', 'livebench', 'metric_key', 'livebench_coding',
  'score', 20, 'release_tag', '2025_11_25', 'raw_model_name', 'fixture', 'measured_at', now()
)));
reset role;
do $$
declare v_accepted integer;
begin
  v_accepted := public.upsert_benchmark_scores(jsonb_build_array(jsonb_build_object(
    'canonical_id', 's2-regression-model', 'source', 'livebench', 'metric_key', 'livebench_coding',
    'score', 20, 'release_tag', '2025_11_25', 'raw_model_name', 'fixture', 'measured_at', now()
  )));
  if v_accepted <> 0 then raise exception 'Stale LiveBench row was counted as accepted'; end if;
end;
$$;
do $$
begin
  if (select score from public.benchmark_scores where canonical_id = 's2-regression-model' and metric_key = 'livebench_coding') is distinct from 80
    or (select release_tag from public.benchmark_scores where canonical_id = 's2-regression-model' and metric_key = 'livebench_coding') is distinct from '2026_06_25' then
    raise exception 'Older LiveBench release replaced the newer score';
  end if;
end;
$$;

-- Inputs published in benchmark_scores own the derived score, and a stale
-- client-computed value passed through either bulk RPC cannot publish a stale
-- model cohort.
set local role service_role;
select public.upsert_benchmark_scores(jsonb_build_array(jsonb_build_object(
  'canonical_id', 's2-regression-model', 'source', 'swebench', 'metric_key', 'swebench_verified',
  'score', 40, 'release_tag', 'fixture', 'raw_model_name', 'fixture', 'measured_at', now()
)));
reset role;
do $$
declare
  v_expected numeric;
  v_guarded_rejected boolean := false;
  v_legacy_rejected boolean := false;
begin
  select public.calculate_agentic_coding_score(40, null, 80, null, null, 128000, true, null, null, null)
    into v_expected;
  if v_expected is distinct from 59.09
    or public.calculate_agentic_coding_score(null, null, null, null, null, 128000, true, null, null, null) is not null
    or public.calculate_agentic_coding_score(40, null, 80, null, null, 128000, false, null, null, null) is not null then
    raise exception 'Agentic score SQL calculation diverges from expected TypeScript behavior';
  end if;
  begin
    perform public.bulk_update_model_scores_guarded('[{"canonical_id":"s2-regression-model","swebench_verified":40,"livebench_coding":20,"agentic_coding_score":1}]'::jsonb);
  exception when serialization_failure then
    v_guarded_rejected := true;
  end;
  if not v_guarded_rejected then raise exception 'Guarded bulk write did not reject stale scores'; end if;
  if (select livebench_coding from public.models where canonical_id = 's2-regression-model') is not null then
    raise exception 'Stale guarded bulk write changed a model score';
  end if;
  begin
    perform public.bulk_update_model_scores('[{"canonical_id":"s2-regression-model","swebench_verified":40,"livebench_coding":20,"agentic_coding_score":1}]'::jsonb);
  exception when serialization_failure then
    v_legacy_rejected := true;
  end;
  if not v_legacy_rejected then raise exception 'Compatibility bulk RPC did not reject stale scores'; end if;
  if (select agentic_coding_score from public.models where canonical_id = 's2-regression-model') is distinct from v_expected then
    raise exception 'Stale bulk score overwrote the derived agentic score';
  end if;
end;
$$;
set local role service_role;
select public.bulk_update_model_scores_guarded('[{"canonical_id":"s2-regression-model","swebench_verified":40,"livebench_coding":80,"agentic_coding_score":1,"eci_score":null,"livebench_global":null,"livebench_reasoning":null,"livebench_math":null,"livebench_if":null,"livebench_data":null,"bfcl_overall":null,"aider_polyglot":null,"freebench_score":null,"benchmark_coverage":0}]'::jsonb);
reset role;
do $$
begin
  if (select livebench_coding from public.models where canonical_id = 's2-regression-model') is distinct from 80 then
    raise exception 'Current score snapshot was not published';
  end if;
end;
$$;

insert into public.models (canonical_id, display_name, supports_tools, context_window)
values ('s2-eval-only-model', 'Sprint 2 eval-only fixture', true, 128000);

-- A newer completed eval publishes; an older completed eval and an incomplete
-- eval remain in history without replacing its public scores.
set local role service_role;
select public.record_fb_eval_run(jsonb_build_object(
  'canonical_id', 's2-eval-only-model', 'provider_slug', 'fixture', 'provider_model_id', 'fixture/model',
  'suite_version', 'v1', 'seed_tag', 'newer', 'overall_score', 70, 'coding_score', 72,
  'tools_score', 68, 'if_score', 65, 'reasoning_score', 75, 'passed_count', 5, 'total_count', 5,
  'prompt_results', '[]'::jsonb, 'evaluated_at', '2026-06-25T00:00:00Z'::timestamptz
));
select public.record_fb_eval_run(jsonb_build_object(
  'canonical_id', 's2-eval-only-model', 'provider_slug', 'fixture', 'provider_model_id', 'fixture/model',
  'suite_version', 'v1', 'seed_tag', 'older', 'overall_score', 10, 'coding_score', 10,
  'tools_score', 10, 'if_score', 10, 'reasoning_score', 10, 'passed_count', 1, 'total_count', 5,
  'prompt_results', '[]'::jsonb, 'evaluated_at', '2026-06-24T00:00:00Z'::timestamptz
), 99);
select public.record_fb_eval_run(jsonb_build_object(
  'canonical_id', 's2-eval-only-model', 'provider_slug', 'fixture', 'provider_model_id', 'fixture/model',
  'suite_version', 'v1', 'seed_tag', 'incomplete', 'overall_score', null, 'coding_score', 80,
  'tools_score', 80, 'if_score', 80, 'reasoning_score', 80, 'passed_count', 4, 'total_count', 5,
  'prompt_results', '[]'::jsonb, 'evaluated_at', '2026-06-26T00:00:00Z'::timestamptz
), 99);
reset role;
do $$
begin
  if (select fb_eval_score from public.models where canonical_id = 's2-eval-only-model') is distinct from 70
    or (select fb_eval_measured_at from public.models where canonical_id = 's2-eval-only-model') is distinct from '2026-06-25T00:00:00Z'::timestamptz
    or (select count(*) from public.eval_runs where canonical_id = 's2-eval-only-model') <> 3 then
    raise exception 'Older or incomplete eval changed publication state or history was lost';
  end if;
  if (select agentic_coding_score from public.models where canonical_id = 's2-eval-only-model') is distinct from 73.00 then
    raise exception 'FB-Eval publication did not recompute from latest benchmark inputs';
  end if;
end;
$$;

rollback;
