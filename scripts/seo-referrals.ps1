[CmdletBinding()]
param(
  [Parameter(Mandatory)] [string] $Since,
  [Parameter(Mandatory)] [string] $Until,
  [string] $InputFile,
  [string] $VercelCli
)

$ErrorActionPreference = 'Stop'
$culture = [Globalization.CultureInfo]::InvariantCulture
$start = [DateOnly]::ParseExact($Since, 'yyyy-MM-dd', $culture)
$end = [DateOnly]::ParseExact($Until, 'yyyy-MM-dd', $culture)
if ($start -gt $end) { throw 'Since must be on or before Until.' }

if ($InputFile) {
  $raw = Get-Content -Raw -LiteralPath $InputFile
} else {
  if (!$VercelCli) { $VercelCli = Join-Path $env:APPDATA 'npm/node_modules/vercel/dist/vc.js' }
  $linkPath = Join-Path (Split-Path -Parent $PSScriptRoot) '.vercel/project.json'
  $link = Get-Content -Raw -LiteralPath $linkPath | ConvertFrom-Json
  if ($link.projectId -notmatch '^prj_[A-Za-z0-9]+$' -or $link.orgId -notmatch '^team_[A-Za-z0-9]+$') {
    throw 'Expected the linked FreeBench Vercel team project.'
  }
  $query = "teamId=$($link.orgId)&projectId=$($link.projectId)&since=${Since}T00%3A00%3A00Z&until=${Until}T23%3A59%3A59Z&by=referrerHostname&limit=100"
  $raw = (node $VercelCli api "/v1/query/web-analytics/visits/aggregate?$query" --method GET --raw 2>$null) -join "`n"
  if ($LASTEXITCODE -ne 0) { throw 'Vercel production analytics request failed.' }
}

$payload = $raw | ConvertFrom-Json
if ($null -eq $payload.data) { throw 'The analytics response does not contain referrer rows.' }

$ai = [ordered]@{ ChatGPT = 0; Perplexity = 0; Claude = 0; Gemini = 0; Copilot = 0 }
$unattributed = 0
$otherGroup = 0
$otherNamed = 0
foreach ($row in $payload.data) {
  if (($row.pageviews -isnot [long] -and $row.pageviews -isnot [int]) -or $row.pageviews -lt 0) {
    throw 'A referrer row is missing a valid pageview count.'
  }
  $sourceHost = [string]$row.referrerHostname
  $views = $row.pageviews
  switch -Regex ($sourceHost) {
    '(^|\.)(chatgpt\.com|chat\.openai\.com)$' { $ai.ChatGPT += $views; break }
    '(^|\.)perplexity\.ai$' { $ai.Perplexity += $views; break }
    '(^|\.)claude\.ai$' { $ai.Claude += $views; break }
    '(^|\.)gemini\.google\.com$' { $ai.Gemini += $views; break }
    '(^|\.)copilot\.microsoft\.com$' { $ai.Copilot += $views; break }
    '^\s*$' { $unattributed += $views; break }
    '^Others$' { $otherGroup += $views; break }
    default { $otherNamed += $views }
  }
}

[pscustomobject]@{
  sinceUtc = $Since
  untilUtc = $Until
  source = 'Vercel production visits grouped by referrer hostname'
  referrerRows = @($payload.data).Count
  observedAiPageviews = $ai
  otherNamedPageviews = $otherNamed
  unattributedPageviews = $unattributed
  groupedOtherPageviews = $otherGroup
} | ConvertTo-Json -Depth 3
