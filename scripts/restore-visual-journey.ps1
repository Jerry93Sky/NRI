param([Parameter(Mandatory)][guid]$CampaignId)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$repo = Split-Path -Parent $PSScriptRoot
$project = 'nri-acceptance-product-review'
$source = "$project-db-1"
$run = [guid]::NewGuid().ToString('N')
$name = "journey-$run"
$target = "nri-journey-restore-$run"
$envFile = Join-Path $repo '.data/product-alpha-test/review.env'

function Read-State([string]$container) {
  $tables = @(docker exec $container psql -XAt -U nri -d nri_alpha -c "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename")
  $hashes = foreach ($table in $tables) {
    if ($table -notmatch '^[a-z_]+$') { throw 'Unexpected public table identifier' }
    "SELECT '$table', count(*), md5(coalesce(string_agg(to_jsonb(t)::text,'' ORDER BY to_jsonb(t)::text COLLATE `"C`"),'')) FROM public.$table t"
  }
  docker exec $container psql -XAt -v ON_ERROR_STOP=1 -U nri -d nri_alpha -c (($hashes -join ' UNION ALL ') + ' ORDER BY 1')
}

Push-Location $repo
try {
  $found = docker exec $source psql -XAt -U nri -d nri_alpha -c "SELECT count(*) FROM campaigns WHERE id='$CampaignId'"
  if ($found -ne '1') { throw 'Scenario campaign absent on isolated review project' }
  try {
    & ./scripts/acceptance-compose.ps1 backup -Project $project -EnvFile $envFile -BackupName $name
    $baseline = @(Read-State $source)
  } finally { docker start "$project-api-1" "$project-proxy-1" | Out-Null }
  $image = docker inspect --format '{{.Image}}' $source
  $backup = (Resolve-Path ".backups/$name").Path
  docker run -d --name $target --network none -e POSTGRES_USER=nri -e POSTGRES_DB=nri_alpha -e POSTGRES_HOST_AUTH_METHOD=trust $image | Out-Null
  try {
    for ($i=0; $i -lt 50; $i++) {
      $ready = docker inspect --format '{{.State.Status}}' $target
      if ($ready -ne 'running') { throw 'Isolated PostgreSQL exited' }
      $logs = docker logs $target 2>&1 | Out-String
      if ($logs -match 'PostgreSQL init process complete') { break }
      Start-Sleep -Milliseconds 400
    }
    docker cp "$backup/database.dump" "${target}:/tmp/journey.dump"
    docker exec $target pg_restore -U nri -d nri_alpha --no-owner --no-acl --exit-on-error --single-transaction /tmp/journey.dump
    if (Compare-Object $baseline @(Read-State $target)) { throw 'Restored public rows differ' }
    docker cp "$backup/uploads" "${target}:/tmp/restored-media"
    $files = @(Get-ChildItem -LiteralPath "$backup/uploads" -File -Recurse)
    $expectedMedia = foreach ($file in $files) {
      $relative = [IO.Path]::GetRelativePath("$backup/uploads", $file.FullName).Replace('\','/')
      (Get-FileHash -LiteralPath $file.FullName).Hash.ToLowerInvariant() + '  /tmp/restored-media/' + $relative
    }
    $restoredMedia = @(docker exec $target find /tmp/restored-media -type f -exec sha256sum '{}' '+')
    if (Compare-Object @($expectedMedia | Sort-Object) @($restoredMedia | Sort-Object)) { throw 'Restored media inventory differs' }
    Write-Output "P11.1 backup $name restored on isolated PostgreSQL: $($baseline.Count) table fingerprints and $($files.Count) media hashes matched."
  } finally { docker rm -f -v $target | Out-Null }
} finally { Pop-Location }
