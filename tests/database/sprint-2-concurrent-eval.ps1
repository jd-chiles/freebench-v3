param(
  [string]$Container = 'freebench-s2-pg17-test',
  [string]$Database = 'freebench_test'
)

if ($Container -notmatch '^freebench-s2-' -or $Database -ne 'freebench_test') {
  throw 'This concurrency check only accepts the named Sprint 2 temporary container and freebench_test database.'
}

$setup = @'
grant select, insert, update on public.models, public.benchmark_scores, public.eval_runs to service_role;
grant usage, select on sequence public.eval_runs_id_seq to service_role;
alter role service_role bypassrls;
insert into public.models (canonical_id, display_name, supports_tools, context_window)
values ('s2-concurrent-eval-model', 'Sprint 2 concurrent eval fixture', true, 128000)
on conflict (canonical_id) do nothing;
'@
$setup | docker exec -i $Container psql -U postgres -d $Database -v ON_ERROR_STOP=1
if ($LASTEXITCODE -ne 0) { throw 'Could not create concurrent eval fixture' }

$newerApp = 's2-eval-' + [guid]::NewGuid().ToString('N')
$newer = @'
begin;
set local role service_role;
select 1 from public.models where canonical_id = 's2-concurrent-eval-model' for update;
select pg_sleep(2);
select public.record_fb_eval_run(jsonb_build_object(
  'canonical_id', 's2-concurrent-eval-model', 'provider_slug', 'fixture', 'provider_model_id', 'fixture/model',
  'suite_version', 'v1', 'seed_tag', 'newer', 'overall_score', 70, 'coding_score', 72,
  'tools_score', 68, 'if_score', 65, 'reasoning_score', 75, 'passed_count', 5, 'total_count', 5,
  'prompt_results', '[]'::jsonb, 'evaluated_at', '2026-12-02T00:00:00Z'::timestamptz
), 1);
commit;
'@
& docker exec -d -e "PGAPPNAME=$newerApp" $Container psql -U postgres -d $Database -v ON_ERROR_STOP=1 -c $newer | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not start the newer eval transaction' }
$evalLockQuery = "select count(*) from pg_stat_activity where application_name = '$newerApp' and wait_event = 'PgSleep'"
$evalLockHeld = 0
for ($attempt = 0; $attempt -lt 50 -and $evalLockHeld -eq 0; $attempt++) {
  $evalLockHeld = [int]((& docker exec $Container psql -U postgres -d $Database -At -c $evalLockQuery) -join '').Trim()
  if ($evalLockHeld -eq 0) { Start-Sleep -Milliseconds 100 }
}
if ($evalLockHeld -eq 0) { throw 'Newer eval transaction never reached its locked sleep state' }

$older = @'
select public.record_fb_eval_run(jsonb_build_object(
  'canonical_id', 's2-concurrent-eval-model', 'provider_slug', 'fixture', 'provider_model_id', 'fixture/model',
  'suite_version', 'v1', 'seed_tag', 'older', 'overall_score', 10, 'coding_score', 10,
  'tools_score', 10, 'if_score', 10, 'reasoning_score', 10, 'passed_count', 1, 'total_count', 5,
  'prompt_results', '[]'::jsonb, 'evaluated_at', '2026-12-01T00:00:00Z'::timestamptz
), 99);
'@
$older = "set role service_role;`n$older`nreset role;"
& docker exec $Container psql -U postgres -d $Database -v ON_ERROR_STOP=1 -c $older
if ($LASTEXITCODE -ne 0) { throw 'Concurrent older eval call failed' }

$assertion = @'
do $$ begin
  if (select fb_eval_score from public.models where canonical_id = 's2-concurrent-eval-model') is distinct from 70
    or (select fb_eval_measured_at from public.models where canonical_id = 's2-concurrent-eval-model') is distinct from '2026-12-02T00:00:00Z'::timestamptz
    or (select count(*) from public.eval_runs where canonical_id = 's2-concurrent-eval-model') <> 2 then
    raise exception 'Concurrent older FB-Eval publication replaced the newer result';
  end if;
end $$;
delete from public.models where canonical_id = 's2-concurrent-eval-model';
'@
& docker exec -i $Container psql -U postgres -d $Database -v ON_ERROR_STOP=1 -c $assertion
if ($LASTEXITCODE -ne 0) { throw 'Concurrent eval assertion failed' }

$livebenchSetup = @'
insert into public.models (canonical_id, display_name, supports_tools, context_window)
values ('s2-concurrent-livebench-model', 'Sprint 2 concurrent LiveBench fixture', true, 128000)
on conflict (canonical_id) do nothing;
'@
$livebenchSetup | docker exec -i $Container psql -U postgres -d $Database -v ON_ERROR_STOP=1
if ($LASTEXITCODE -ne 0) { throw 'Could not create concurrent LiveBench fixture' }

$newerLiveApp = 's2-live-' + [guid]::NewGuid().ToString('N')
$newerLiveBench = @'
begin;
set local role service_role;
select 1 from public.models where canonical_id = 's2-concurrent-livebench-model' for update;
select pg_sleep(2);
select public.upsert_benchmark_scores(jsonb_build_array(jsonb_build_object(
  'canonical_id', 's2-concurrent-livebench-model', 'source', 'livebench',
  'metric_key', 'livebench_coding', 'score', 80, 'release_tag', '2026_06_25',
  'raw_model_name', 'fixture', 'measured_at', now()
)));
commit;
'@
& docker exec -d -e "PGAPPNAME=$newerLiveApp" $Container psql -U postgres -d $Database -v ON_ERROR_STOP=1 -c $newerLiveBench | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not start the newer LiveBench transaction' }
$liveLockQuery = "select count(*) from pg_stat_activity where application_name = '$newerLiveApp' and wait_event = 'PgSleep'"
$liveLockHeld = 0
for ($attempt = 0; $attempt -lt 50 -and $liveLockHeld -eq 0; $attempt++) {
  $liveLockHeld = [int]((& docker exec $Container psql -U postgres -d $Database -At -c $liveLockQuery) -join '').Trim()
  if ($liveLockHeld -eq 0) { Start-Sleep -Milliseconds 100 }
}
if ($liveLockHeld -eq 0) { throw 'Newer LiveBench transaction never reached its locked sleep state' }

$olderLiveBench = @'
select public.upsert_benchmark_scores(jsonb_build_array(jsonb_build_object(
  'canonical_id', 's2-concurrent-livebench-model', 'source', 'livebench',
  'metric_key', 'livebench_coding', 'score', 20, 'release_tag', '2025_11_25',
  'raw_model_name', 'fixture', 'measured_at', now()
)));
'@
$olderLiveBench = "set role service_role;`n$olderLiveBench`nreset role;"
& docker exec $Container psql -U postgres -d $Database -v ON_ERROR_STOP=1 -c $olderLiveBench
if ($LASTEXITCODE -ne 0) { throw 'Concurrent older LiveBench call failed' }

$livebenchAssertion = @'
do $$ begin
  if (select score from public.benchmark_scores where canonical_id = 's2-concurrent-livebench-model' and metric_key = 'livebench_coding') is distinct from 80
    or (select release_tag from public.benchmark_scores where canonical_id = 's2-concurrent-livebench-model' and metric_key = 'livebench_coding') is distinct from '2026_06_25' then
    raise exception 'Concurrent older LiveBench release replaced the newer result';
  end if;
end $$;
delete from public.models where canonical_id = 's2-concurrent-livebench-model';
'@
& docker exec -i $Container psql -U postgres -d $Database -v ON_ERROR_STOP=1 -c $livebenchAssertion
if ($LASTEXITCODE -ne 0) { throw 'Concurrent LiveBench assertion failed' }
Write-Output 'PASS: concurrent older FB-Eval remained history-only; older LiveBench release was ignored.'
