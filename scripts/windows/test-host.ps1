# Disposable GitHub-hosted Windows runner only. Uses a dedicated local database and media directory.
$ErrorActionPreference = "Stop"
if ($env:GITHUB_ACTIONS -ne "true" -or ((Test-Path ".env") -or (Test-Path ".env.admin") -or (Test-Path ".env.monitor"))) { throw "A clean CI runner is required." }
if (Test-Path ".env.tasks") { throw "Disposable runner must not contain task registration credentials." }
& "$PSScriptRoot\test-proxy-config.ps1"
$proxyTestNodeEnv = $env:NODE_ENV
try {
    $env:NODE_ENV = 'test'
    & node scripts/test-proxy-loopback.mjs
    if ($LASTEXITCODE) { throw 'Real loopback proxy-header contract failed.' }
} finally { $env:NODE_ENV = $proxyTestNodeEnv }
& "$PSScriptRoot\test-monitor-evidence.ps1"
$identityNames = @("ShahooWorker", "ShahooDbBackup", "ShahooMediaBackup", "ShahooMonitor")
foreach ($name in $identityNames) { if (Get-LocalUser -Name $name -ErrorAction SilentlyContinue) { throw "Disposable runner must not contain SHAHOO task accounts." } }
if (Test-Path "C:\shahoo-backups") { throw "Disposable runner must not contain SHAHOO backups." }
& node --test scripts/windows-spawn.test.mjs
if ($LASTEXITCODE) { throw "Windows command-argument regression failed." }
$taskNames = @("SHAHOO_Release_Expired_Holds", "SHAHOO_Daily_Database_Backup", "SHAHOO_Daily_Media_Backup", "SHAHOO_Health_Monitor_5min")
if (Get-Service -Name ShahooStore, ShahooCaddy -ErrorAction SilentlyContinue) { throw "Disposable runner must not contain existing SHAHOO services." }
foreach ($taskName in $taskNames) {
    if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) { throw "Disposable runner must not contain existing SHAHOO tasks." }
}
$bin = (Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\pg_ctl.exe" | Sort-Object FullName -Descending | Select-Object -First 1).DirectoryName
if (-not $bin) { throw "Install PostgreSQL on the runner." }
$env:Path = "$bin;$env:Path"
$root = Join-Path $env:RUNNER_TEMP ("shahoo-" + [guid]::NewGuid())
$pgdata = Join-Path $root "postgres"
$media = Join-Path $root "media"
$backup = Join-Path $root "backup"
New-Item -ItemType Directory -Path $media -Force | Out-Null
& initdb.exe -D $pgdata -U shahoo_admin -A trust -E UTF8
if ($LASTEXITCODE) { throw "initdb failed" }
& pg_ctl.exe -D $pgdata -l "$root\postgres.log" -o "-h 127.0.0.1 -p 5439" -w start
if ($LASTEXITCODE) { throw "Local PostgreSQL startup failed" }
try {
    & "$PSScriptRoot\test-create-database.ps1" -PgData $pgdata
    & createdb.exe -h 127.0.0.1 -p 5439 -U shahoo_admin shahoo_ci
    if ($LASTEXITCODE) { throw "createdb failed" }
    $env:DATABASE_URL = "postgresql://shahoo_app:ci_only@127.0.0.1:5439/shahoo_ci"
    @(
        "DATABASE_URL=$env:DATABASE_URL"
        "STORAGE_PROVIDER=local"
        "STORAGE_LOCAL_DIR=$media"
        "ALLOW_LOCAL_STORAGE=true"
        "APP_URL=https://localhost"
        "APP_DOMAIN=localhost"
    ) | Set-Content -Encoding ascii .env
    @(
        "DATABASE_URL=$env:DATABASE_URL"
        "RESTORE_DATABASE_URL=postgresql://shahoo_admin:restore_ci_only@127.0.0.1:5439/shahoo_ci"
        "MIGRATION_DB_USER=shahoo_migrator"
        "APP_DB_USER=shahoo_app"
        "APP_DB_PASSWORD=ci_only"
    ) | Set-Content -Encoding ascii .env.admin
    "# Synthetic monitor, no outbound credentials" | Set-Content -Encoding ascii .env.monitor
    . "$PSScriptRoot\runtime-env.ps1"
    function Assert-Rejected([scriptblock]$Action, [string]$Context) {
        $rejected = $false
        try { & $Action | Out-Null } catch { $rejected = $true }
        if (-not $rejected) { throw "Expected configuration rejection: $Context" }
    }
    Assert-Rejected { Read-ShahooAdminEnv ".env.missing-admin" } "missing admin file"
    Assert-Rejected { Read-ShahooAdminEnv ".env.admin" } "unprotected admin ACL"
    Assert-Rejected { Read-ShahooRuntimeEnv ".env.admin" } "admin file passed to runtime"
    Assert-Rejected { Get-ShahooLocalMediaPath @{ STORAGE_LOCAL_DIR="/app/storage/media" } } "Docker media path on Windows"
    Assert-Rejected { Get-ShahooLocalMediaPath @{ STORAGE_PROVIDER="s3"; STORAGE_LOCAL_DIR=$media } } "S3 media uses no local fallback"
    $duplicateEnv = Join-Path $root "duplicate.env"
    @("DATABASE_URL=synthetic-one", "DATABASE_URL=synthetic-two") | Set-Content -Encoding ascii $duplicateEnv
    Assert-Rejected { Read-ShahooRuntimeEnv $duplicateEnv } "duplicate runtime key"
    Remove-Item -LiteralPath $duplicateEnv
    & "$PSScriptRoot\protect-admin-env.ps1"
    & "$PSScriptRoot\protect-admin-env.ps1" -EnvFile .env.monitor
    $null = Read-ShahooMonitorEnv ".env.monitor"
    Assert-Rejected { Read-ShahooMonitorEnv ".env.admin" } "database credentials passed to monitor"
    $null = Read-ShahooAdminEnv ".env.admin"
    $adminLines = Get-Content .env.admin
    try {
        $adminLines -replace '^DATABASE_URL=.*$', 'DATABASE_URL=postgresql://shahoo_app:ci_only@127.0.0.1:5439/wrong_ci_database' | Set-Content -Encoding ascii .env.admin
        Assert-Rejected { Read-ShahooAdminEnv ".env.admin" } "different database targets"
        $adminLines -replace '^DATABASE_URL=.*$', 'DATABASE_URL=postgresql://shahoo_admin:ci_only@127.0.0.1:5439/shahoo_ci' | Set-Content -Encoding ascii .env.admin
        Assert-Rejected { Read-ShahooAdminEnv ".env.admin" } "administrator reused as runtime role"
    } finally { $adminLines | Set-Content -Encoding ascii .env.admin }
    # Exercise the actual NTFS denial with a temporary non-administrator identity.
    $probeDir = Join-Path $root "acl-probe"
    New-Item -ItemType Directory -Path $probeDir -Force | Out-Null
    $localService = [Security.Principal.SecurityIdentifier]::new("S-1-5-19")
    $probeAcl = Get-Acl -LiteralPath $probeDir
    $probeAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($localService, "Modify", "ContainerInherit,ObjectInherit", "None", "Allow"))
    Set-Acl -LiteralPath $probeDir -AclObject $probeAcl
    $probeFile = Join-Path $probeDir "read-admin.ps1"
    $probeResult = Join-Path $probeDir "result.txt"
    $adminPath = (Resolve-Path .env.admin).Path.Replace("'", "''")
    $resultPath = $probeResult.Replace("'", "''")
    @"
`$state = 'ERROR'
try { `$handle = [IO.File]::OpenRead('$adminPath'); `$handle.Dispose(); `$state = 'READABLE' }
catch { if (`$_.Exception -is [UnauthorizedAccessException] -or `$_.Exception.InnerException -is [UnauthorizedAccessException]) { `$state = 'DENIED' } }
[IO.File]::WriteAllLines('$resultPath.tmp', [string[]]@([Security.Principal.WindowsIdentity]::GetCurrent().User.Value, `$state))
[IO.File]::Move('$resultPath.tmp', '$resultPath')
"@ | Set-Content -Encoding ascii $probeFile
    $probeTask = "SHAHOO_EnvAcl_" + [guid]::NewGuid().ToString("N")
    try {
        $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$probeFile`""
        $principal = New-ScheduledTaskPrincipal -UserId "S-1-5-19" -LogonType ServiceAccount
        Register-ScheduledTask -TaskName $probeTask -Action $action -Principal $principal -Force | Out-Null
        Start-ScheduledTask -TaskName $probeTask
        foreach ($attempt in 1..30) { if (Test-Path $probeResult) { break }; Start-Sleep -Milliseconds 500 }
        if (-not (Test-Path $probeResult)) { throw "Non-administrator ACL probe did not complete." }
        $result = Get-Content $probeResult
        if ($result.Count -ne 2 -or $result[0] -ne "S-1-5-19" -or $result[1] -ne "DENIED") { throw "Non-administrator unexpectedly accessed admin configuration." }
    } finally {
        Stop-ScheduledTask -TaskName $probeTask -ErrorAction SilentlyContinue
        Unregister-ScheduledTask -TaskName $probeTask -Confirm:$false -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $probeDir -Recurse -Force -ErrorAction SilentlyContinue
    }
    # Verify optional guest and estimated-SMS policies survive the runtime projection.
    $guestPolicyEnv = Join-Path $root "guest-policy.env"
    try {
        @("SHAHOO_GUEST_CHECKOUT_MODE=login-required", "SHAHOO_GUEST_HOLD_MINUTES=15", "SHAHOO_SMS_ESTIMATED_SEND_IRR=100", "SHAHOO_SMS_RESERVATION_BUDGET_IRR=1000", "PAYPING_CANCEL_ENABLED=1", "PAYPING_REVERSAL_ENABLED=1", "SHAHOO_OPS_ALERT_WEBHOOK_ENABLED=1", "SHAHOO_OPS_ALERT_WEBHOOK_URL=https://ops.example.test/receive", "SHAHOO_OPS_ALERT_WEBHOOK_KEY=synthetic-ops-alert-key-only-for-tests", "UNRELATED_SETTING=excluded") | Set-Content -Encoding ascii $guestPolicyEnv
        $guestPolicy = Read-ShahooRuntimeEnv $guestPolicyEnv
        if ($guestPolicy.Count -ne 9 -or $guestPolicy.SHAHOO_GUEST_CHECKOUT_MODE -ne "login-required" -or $guestPolicy.SHAHOO_GUEST_HOLD_MINUTES -ne "15") { throw "Windows runtime dropped guest policy settings." }
        if ($guestPolicy.SHAHOO_SMS_ESTIMATED_SEND_IRR -ne "100" -or $guestPolicy.SHAHOO_SMS_RESERVATION_BUDGET_IRR -ne "1000") { throw "Windows runtime dropped SMS budget settings." }
        if ($guestPolicy.PAYPING_CANCEL_ENABLED -ne "1") { throw "Windows runtime dropped unused-payment cancellation policy." }
        if ($guestPolicy.PAYPING_REVERSAL_ENABLED -ne "1") { throw "Windows runtime dropped guarded payment reversal policy." }
        if ($guestPolicy.SHAHOO_OPS_ALERT_WEBHOOK_ENABLED -ne "1" -or $guestPolicy.SHAHOO_OPS_ALERT_WEBHOOK_URL -ne "https://ops.example.test/receive" -or $guestPolicy.SHAHOO_OPS_ALERT_WEBHOOK_KEY -ne "synthetic-ops-alert-key-only-for-tests") { throw "Windows runtime dropped operational alert transport policy." }
        if ($guestPolicy.ContainsKey("UNRELATED_SETTING")) { throw "Windows runtime accepted an unrelated configuration key." }
    } finally { Remove-Item -LiteralPath $guestPolicyEnv -Force -ErrorAction SilentlyContinue }
    $config = Read-ShahooRuntimeEnv ".env"
    if ($config.ContainsKey("RESTORE_DATABASE_URL") -or $config.ContainsKey("APP_DB_PASSWORD") -or $config.ContainsKey("MIGRATION_DB_USER") -or !$config.DATABASE_URL) { throw "Invalid runtime secret scope" }
    & "$PSScriptRoot\bootstrap-db.ps1" -Force
    $env:NODE_ENV = "test"
    $env:MIGRATION_DB_ROLE = "shahoo_migrator"
    $env:DATABASE_URL = "postgresql://shahoo_admin:restore_ci_only@127.0.0.1:5439/shahoo_ci"
    & node scripts/migrate.mjs
    if ($LASTEXITCODE) { throw "Migration failed" }
    Remove-Item Env:MIGRATION_DB_ROLE
    $env:DATABASE_URL = "postgresql://shahoo_app:ci_only@127.0.0.1:5439/shahoo_ci"
    & psql.exe $env:DATABASE_URL -v ON_ERROR_STOP=1 -c "CREATE TABLE public.runtime_forbidden_probe(id int)"
    if ($LASTEXITCODE -eq 0) { throw "Runtime unexpectedly allowed schema DDL." }
    & "$PSScriptRoot\prepare-identities.ps1" -Apply -ProxyService ShahooCaddy
    . "$PSScriptRoot\identity.ps1"
    $null = Read-ShahooMonitorEnv ".env.monitor"
    $null = Read-ShahooAdminEnv ".env.admin"
    Assert-Rejected { Read-ShahooAdminEnv ".env.worker" } "scoped worker file passed to administrator parser"
    & "$PSScriptRoot\install-service.ps1"
    $serviceEnv = (Get-ItemProperty "HKLM:\SYSTEM\CurrentControlSet\Services\ShahooStore\Parameters" -Name AppEnvironmentExtra).AppEnvironmentExtra
    if (@($serviceEnv | Where-Object { $_ -match '^(RESTORE_DATABASE_URL|POSTGRES_PASSWORD|APP_DB_PASSWORD|MIGRATION_DB_ROLE)=' }).Count -ne 0) { throw "Administrative setting reached the service registry environment." }
    & "$PSScriptRoot\setup-server.ps1" -ConfigureFirewall:$false -PostgresBin $bin -DatabaseRunsOutsideWindowsService
    & pg_dump.exe --version
    $workerTask = Get-ScheduledTask -TaskName "SHAHOO_Release_Expired_Holds"
    $repeat = $workerTask.Triggers[0].Repetition
    if ([Xml.XmlConvert]::ToTimeSpan($repeat.Interval).TotalMinutes -ne 5 -or
        [Xml.XmlConvert]::ToTimeSpan($repeat.Duration).TotalDays -ne 3650 -or
        [Xml.XmlConvert]::ToTimeSpan($workerTask.Settings.ExecutionTimeLimit).TotalMinutes -ne 4 -or
        $workerTask.Settings.MultipleInstances -ne "IgnoreNew" -or -not $workerTask.Settings.StartWhenAvailable) {
        throw "Unexpected registered worker schedule or execution policy"
    }
    foreach ($pair in @(@("SHAHOO_Release_Expired_Holds","ShahooWorker"), @("SHAHOO_Daily_Database_Backup","ShahooDbBackup"), @("SHAHOO_Daily_Media_Backup","ShahooMediaBackup"), @("SHAHOO_Health_Monitor_5min","ShahooMonitor"))) {
        $principal = (Get-ScheduledTask -TaskName $pair[0]).Principal
        $expectedSid = (Get-ShahooTaskSid $pair[1]).Value
        $actualSid = if ($principal.UserId -like "S-1-*") { $principal.UserId } else { ([Security.Principal.NTAccount]::new($principal.UserId)).Translate([Security.Principal.SecurityIdentifier]).Value }
        if ($actualSid -ne $expectedSid -or $principal.LogonType -ne "S4U" -or $principal.RunLevel -ne "Limited") { throw "Task identity/logon policy differs." }
    }
    # The hosted image includes IIS. Reserve HTTP/S for the proxy under test.
    if (Get-Service W3SVC -ErrorAction SilentlyContinue) { Stop-Service W3SVC -Force }
    # Restrict the existing proxy fixture to loopback; never alter a real host config.
    $caddyOriginal = Get-Content -Raw Caddyfile.windows
    $caddyOriginal.Replace("admin off", "admin off`n    default_bind 127.0.0.1") | Set-Content -Encoding ascii Caddyfile.windows
    & "$PSScriptRoot\install-caddy-service.ps1" -ServiceName "ShahooCaddy"
    function Assert-Ready {
        foreach ($try in 1..30) {
            $body = curl.exe --noproxy "*" -kfs --max-time 5 "https://localhost/api/health?type=ready"
            if ($LASTEXITCODE -eq 0 -and ($body | ConvertFrom-Json).db -eq "connected") { return }
            Start-Sleep -Seconds 1
        }
        throw "Store failed its HTTPS readiness check"
    }
    foreach ($serviceName in @("ShahooStore", "ShahooCaddy")) {
        $service = Get-CimInstance Win32_Service -Filter "Name='$serviceName'"
        if ($service.StartName -ne "NT SERVICE\$serviceName") { throw "Service is not using its dedicated virtual account." }
    }
    Assert-Ready
    . "$PSScriptRoot\test-identities.ps1"
    Test-ShahooServiceAccess -Media $media
    Assert-Ready
    Restart-Service ShahooStore
    Assert-Ready
    $workerStart = [DateTime]::UtcNow
    Invoke-ShahooTestTask "SHAHOO_Release_Expired_Holds"
    if ((Get-Item "logs/worker/worker-heartbeat" -ErrorAction Stop).LastWriteTimeUtc -lt $workerStart) {
        throw "Worker did not refresh its heartbeat"
    }
    Invoke-ShahooTestTask "SHAHOO_Daily_Database_Backup"
    Invoke-ShahooTestTask "SHAHOO_Daily_Media_Backup"
    Test-ShahooMonitorTask
    Test-ShahooWorkerHeartbeatAlerts
    Test-ShahooTaskAccess
    & "$PSScriptRoot\backup-media.ps1" -BackupDir $backup
    $empty = Get-ChildItem "$backup\*.zip" | Select-Object -First 1
    Set-Content -Encoding ascii "$media\sample.txt" "original"
    $expected = (Get-FileHash "$media\sample.txt").Hash
    & "$PSScriptRoot\backup-media.ps1" -BackupDir "$backup\full"
    Set-Content "$media\sample.txt" "changed"
    & "$PSScriptRoot\restore-media.ps1" -ArchiveFile (Get-ChildItem "$backup\full\*.zip").FullName -Force
    if ((Get-FileHash "$media\sample.txt").Hash -ne $expected) { throw "Media bytes differ" }
    & "$PSScriptRoot\backup-db.ps1" -BackupDir $backup -PostgresBin $bin
    & "$PSScriptRoot\test-safe-restore.ps1" -PostgresBin $bin -Port 5439
    & "$PSScriptRoot\restore-db.ps1" -BackupDir $backup -ExpectedDatabase shahoo_ci -ExpectedPort 5439 -PostgresBin $bin -Force
    Assert-Ready
    Test-ShahooServiceAccess -Media $media
    Assert-Ready
    $count = & psql.exe $env:DATABASE_URL -Atc "SELECT COUNT(*) FROM _migrations"
    if ($LASTEXITCODE -or [int]$count -ne @(Get-ChildItem migrations\*.sql).Count) { throw "Restored migration history differs" }
    & "$PSScriptRoot\test-release-bindings.ps1"
    Assert-Ready
    & "$PSScriptRoot\restore-media.ps1" -ArchiveFile $empty.FullName -Force
    if (@(Get-ChildItem $media).Count) { throw "Empty archive restore failed" }
} catch {
    foreach ($file in @("logs/db-backup/backup.log", "logs/monitor/health-monitor.log")) {
        if (Test-Path $file) { Get-Content $file -Tail 8 }
    }
    if (Test-Path "logs/caddy/caddy-service-stderr.log") { Get-Content "logs/caddy/caddy-service-stderr.log" -Tail 8 }
    throw
} finally {
    foreach ($taskName in $taskNames) {
        if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
            Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
            Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
        }
    }
    foreach ($name in @("ShahooCaddy", "ShahooStore")) {
        if (Get-Service -Name $name -ErrorAction SilentlyContinue) {
            Stop-Service -Name $name -Force -ErrorAction SilentlyContinue
            & sc.exe delete $name | Out-Null
        }
    }
    if ($caddyOriginal) { $caddyOriginal | Set-Content -Encoding ascii Caddyfile.windows }
    & pg_ctl.exe -D $pgdata -m fast -w stop
    $pgStopExit = $LASTEXITCODE
    Remove-Item .env -ErrorAction SilentlyContinue
    Remove-Item .env.admin -ErrorAction SilentlyContinue
    Remove-Item .env.monitor -ErrorAction SilentlyContinue
    Remove-Item .env.worker, .env.backup, .env.media, .env.tasks -ErrorAction SilentlyContinue
    . "$PSScriptRoot\identity.ps1"
    foreach ($name in $identityNames) {
        $user = Get-LocalUser -Name $name -ErrorAction SilentlyContinue
        if ($user) {
            Initialize-ShahooLogonRights
            [Shahoo.LogonRights]::Remove($user.SID.Value)
            Remove-LocalUser -Name $name
        }
    }
    Remove-Item "C:\shahoo-backups" -Recurse -Force -ErrorAction SilentlyContinue
    if ($pgStopExit -eq 0) { Remove-Item -LiteralPath $root -Recurse -Force }
    else { throw "Disposable PostgreSQL cleanup failed." }
}
