$ErrorActionPreference = 'Stop'
$container = 'freebench-s2-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
$database = 'freebench_test'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$postgresImage = if ($env:FREEBENCH_TEST_POSTGRES_IMAGE) { $env:FREEBENCH_TEST_POSTGRES_IMAGE } else { 'postgres:17-alpine' }
$psqlOptions = @('-U', 'postgres', '-d', $database, '-X', '-q', '-v', 'ON_ERROR_STOP=1')

docker run --pull=never --rm -d --network none --name $container `
  -e POSTGRES_HOST_AUTH_METHOD=trust -e "POSTGRES_DB=$database" $postgresImage | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not start the isolated local Postgres fixture.' }

try {
  $ready = $false
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    docker exec $container pg_isready -h 127.0.0.1 -U postgres -d $database | Out-Null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    Start-Sleep -Milliseconds 500
  }
  if (-not $ready) { throw 'The isolated local Postgres fixture did not become ready.' }

  'create role anon; create role authenticated; create role service_role bypassrls;' |
    docker exec -i $container psql @psqlOptions
  if ($LASTEXITCODE -ne 0) { throw 'Could not create fixture database roles.' }

  foreach ($file in (Get-ChildItem (Join-Path $root 'supabase/migrations/*.sql') | Sort-Object Name)) {
    Get-Content -LiteralPath $file.FullName -Raw | docker exec -i $container psql @psqlOptions
    if ($LASTEXITCODE -ne 0) { throw "Failed to apply migration $($file.Name)." }
    Write-Output "Applied $($file.Name)"
  }

  Get-Content -LiteralPath (Join-Path $PSScriptRoot 'production-polish-newsletter-rls.sql') -Raw |
    docker exec -i $container psql @psqlOptions
  if ($LASTEXITCODE -ne 0) { throw 'Newsletter insert-only RLS fixture failed.' }

  Get-Content -LiteralPath (Join-Path $PSScriptRoot 'sprint-2-publication-races.sql') -Raw |
    docker exec -i $container psql @psqlOptions
  if ($LASTEXITCODE -ne 0) { throw 'Publication regression fixture failed.' }

  & (Join-Path $PSScriptRoot 'sprint-2-concurrent-eval.ps1') -Container $container -Database $database
  if ($LASTEXITCODE -ne 0) { throw 'Concurrent publication checks failed.' }
} finally {
  docker stop $container | Out-Null
}

