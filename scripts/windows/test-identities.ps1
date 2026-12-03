# Dot-sourced only by the clean, disposable Windows CI test-host.ps1 harness.
function Wait-ShahooTestTaskIdle([string]$Name) {
    foreach ($attempt in 1..90) {
        if ((Get-ScheduledTask -TaskName $Name).State -ne "Running") { break }
        Start-Sleep -Seconds 1
    }
    if ((Get-ScheduledTask -TaskName $Name).State -eq "Running") { throw "Previous task invocation did not drain." }
}

function Invoke-ShahooTestTask([string]$Name, [int[]]$AllowedResults = @(0)) {
    Wait-ShahooTestTaskIdle $Name
    $previousRun = (Get-ScheduledTaskInfo -TaskName $Name).LastRunTime
    Start-ScheduledTask -TaskName $Name
    foreach ($attempt in 1..90) {
        Start-Sleep -Seconds 1
        $task = Get-ScheduledTask -TaskName $Name
        if ($task.State -ne "Running" -and (Get-ScheduledTaskInfo -TaskName $Name).LastRunTime -gt $previousRun) {
            if ($AllowedResults -notcontains (Get-ScheduledTaskInfo -TaskName $Name).LastTaskResult) { throw "Dedicated scheduled task failed: $Name" }
            return
        }
    }
    throw "Dedicated scheduled task did not finish: $Name"
}

function Test-ShahooServiceAccess([string]$Media) {
    $project = (Resolve-Path "$PSScriptRoot\..\..").Path
    $probe = Join-Path $project "logs\app\identity-probe.mjs"
    $result = Join-Path $project "logs\app\identity-result.json"
    # Only access outcomes/SID are recorded. No file contents or environment values.
    @'
import { openSync, closeSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
const root = process.cwd();
const result = {};
for (const name of [".env.admin", ".env.monitor", ".env.worker", ".env.backup", ".env.media", ".env.tasks"]) {
  try { closeSync(openSync(join(root, name), "r")); result[name] = "READABLE"; }
  catch (error) { result[name] = error.code === "EACCES" || error.code === "EPERM" ? "DENIED" : "ERROR"; }
}
try { closeSync(openSync(join(root, "AGENTS.md"), "r+")); result.code = "WRITABLE"; }
catch (error) { result.code = error.code === "EACCES" || error.code === "EPERM" ? "DENIED" : "ERROR"; }
for (const [label, dir] of [["logs", join(root, "logs", "app")], ["media", process.env.STORAGE_LOCAL_DIR]]) {
  try { const file = join(dir, "ci-identity-write-probe"); writeFileSync(file, "synthetic"); unlinkSync(file); result[label] = "WRITABLE"; }
  catch { result[label] = "ERROR"; }
}
const identity = JSON.parse(execFileSync("powershell.exe", ["-NoProfile", "-Command", "[Security.Principal.WindowsIdentity]::GetCurrent().User.Value | ConvertTo-Json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
result.sid = identity;
writeFileSync(join(root, "logs", "app", "identity-result.json"), JSON.stringify(result));
'@ | Set-Content -LiteralPath $probe -Encoding ascii
    $server = Join-Path $project ".output\server\index.mjs"
    try {
        Stop-Service ShahooStore
        & nssm.exe set ShahooStore AppParameters "--import ./logs/app/identity-probe.mjs `"$server`"" | Out-Null
        if ($LASTEXITCODE) { throw "Could not configure isolated service access probe." }
        Start-Service ShahooStore
        foreach ($attempt in 1..40) { if (Test-Path $result) { break }; Start-Sleep -Milliseconds 500 }
        if (-not (Test-Path $result)) { throw "Service access probe did not complete." }
        $data = Get-Content -Raw $result | ConvertFrom-Json
        foreach ($name in @(".env.admin", ".env.monitor", ".env.worker", ".env.backup", ".env.media", ".env.tasks", "code")) {
            if ($data.$name -ne "DENIED") { throw "Application identity isolation failed." }
        }
        if ($data.logs -ne "WRITABLE" -or $data.media -ne "WRITABLE" -or $data.sid -ne (Get-ShahooServiceSid "ShahooStore").Value) { throw "Application runtime identity/access failed." }
    } finally {
        Stop-Service ShahooStore -ErrorAction SilentlyContinue
        & nssm.exe set ShahooStore AppParameters "`"$server`"" | Out-Null
        if ($LASTEXITCODE) { throw "Could not restore isolated service parameters." }
        Remove-Item -LiteralPath $probe, $result -Force -ErrorAction SilentlyContinue
        Start-Service ShahooStore
    }
    Write-Host "Actual virtual-service token: scoped writes allowed; code writes and unrelated secret reads denied."
}

function Test-ShahooTaskAccess {
    $project = (Resolve-Path "$PSScriptRoot\..\..").Path
    $probe = Join-Path $project "scripts\windows\ci-identity-probe.ps1"
    $backups = @(Get-ChildItem "C:\shahoo-backups" -Recurse -File | Select-Object -ExpandProperty FullName)
    if ($backups.Count -lt 2) { throw "Backup isolation probe requires actual synthetic database/media backups." }
    $backupJson = ConvertTo-Json -Compress -InputObject $backups
    $content = @'
param([string]$Role, [string]$Config)
$ErrorActionPreference = "Stop"
$project = (Resolve-Path "$PSScriptRoot\..\..").Path
foreach ($name in @(".env", ".env.admin", ".env.monitor", ".env.worker", ".env.backup", ".env.media", ".env.tasks")) {
    $read = $false
    try { $file = [IO.File]::OpenRead((Join-Path $project $name)); $file.Dispose(); $read = $true }
    catch { if ($_.Exception -isnot [UnauthorizedAccessException] -and $_.Exception.InnerException -isnot [UnauthorizedAccessException]) { throw "Unexpected probe error." } }
    if ($read -ne ($name -eq $Config)) { throw "Unexpected task secret access." }
}
try { $file = [IO.File]::Open((Join-Path $project "AGENTS.md"), "Open", "Write"); $file.Dispose(); throw "Code is writable." }
catch { if ($_.Exception -isnot [UnauthorizedAccessException] -and $_.Exception.InnerException -isnot [UnauthorizedAccessException]) { throw "Task code-write isolation failed." } }
$key = $null
try { $key = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey("SYSTEM\CurrentControlSet\Services\ShahooStore\Parameters"); if ($key) { throw "Task can read application registry secrets." } }
catch { if ($_.Exception -isnot [Security.SecurityException] -and $_.Exception.InnerException -isnot [Security.SecurityException] -and $_.Exception -isnot [UnauthorizedAccessException]) { throw "Task registry isolation failed." } }
finally { if ($key) { $key.Dispose() } }
foreach ($file in (ConvertFrom-Json '__BACKUP_PATHS__')) {
    $read = $false
    try { $handle = [IO.File]::OpenRead($file); $handle.Dispose(); $read = $true }
    catch { if ($_.Exception -isnot [UnauthorizedAccessException] -and $_.Exception.InnerException -isnot [UnauthorizedAccessException]) { throw "Unexpected backup access-probe error." } }
    $expected = ($Role -eq "db-backup" -and $file.StartsWith("C:\shahoo-backups\database\")) -or ($Role -eq "media-backup" -and $file.StartsWith("C:\shahoo-backups\media\"))
    if ($read -ne $expected) { throw "Task backup-content isolation failed." }
}
[IO.File]::WriteAllText((Join-Path $project "logs\$Role\ci-identity-result"), [Security.Principal.WindowsIdentity]::GetCurrent().User.Value)
'@
    $content.Replace('__BACKUP_PATHS__', $backupJson.Replace("'", "''")) | Set-Content -LiteralPath $probe -Encoding ascii
    try {
        foreach ($spec in @(@("worker","ShahooWorker",".env.worker"), @("db-backup","ShahooDbBackup",".env.backup"), @("media-backup","ShahooMediaBackup",".env.media"), @("monitor","ShahooMonitor",".env.monitor"))) {
            $taskName = "SHAHOO_Identity_Probe"
            $output = Join-Path $project "logs\$($spec[0])\ci-identity-result"
            $sid = (Get-ShahooTaskSid $spec[1]).Value
            try {
                $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -File `"$probe`" -Role $($spec[0]) -Config $($spec[2])"
                Register-ShahooLimitedTask -TaskName $taskName -Action $action -Account $spec[1]
                Invoke-ShahooTestTask $taskName
                if ((Get-Content -Raw $output) -ne $sid) { throw "Task token SID mismatch." }
            } finally {
                Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
                Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
                Remove-Item -LiteralPath $output -Force -ErrorAction SilentlyContinue
            }
        }
    } finally { Remove-Item -LiteralPath $probe -Force -ErrorAction SilentlyContinue }
    Write-Host "Four actual S4U batch tokens: scoped secret access verified; admin/code/registry isolation passed."
}

# CI may itself have low disk space. Verify the unchanged 15% alarm instead of
# claiming the disposable runner is a healthy release host. Every other fault fails.
function Assert-ShahooMonitorEvidence([string[]]$Lines, [int]$ExitCode) {
    if (-not @($Lines | Where-Object { $_ -match '\[OK\] Application readiness endpoint responded with HTTP 200\.$' }).Count) { throw "Monitor did not verify application readiness." }
    foreach ($line in $Lines) {
        if ($line -notmatch '^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\] \[(OK|WARN|ALERT|SUCCESS)\] .+$') { throw "Unexpected/multiline monitor failure; not disk-only evidence." }
    }
    $alerts = @($Lines | Where-Object { $_ -match '\[(ALERT|WARN)\]' })
    if ($ExitCode -eq 0) {
        if ($alerts.Count -ne 0 -or -not @($Lines | Where-Object { $_ -match '\[SUCCESS\] All configured Windows host checks passed\.$' }).Count) { throw "Healthy monitor result lacks success evidence." }
        return
    }
    if ($ExitCode -ne 1 -or $alerts.Count -ne 1) { throw "Unexpected monitor result or multiple failures." }
    $match = [regex]::Match($alerts[0], '\[ALERT\] Disk C free space is low: ([0-9]+(?:\.[0-9]+)?)%\.$')
    if (-not $match.Success -or [double]::Parse($match.Groups[1].Value, [Globalization.CultureInfo]::InvariantCulture) -ge 15) { throw "Only the verified unchanged low-disk alarm is an expected CI condition." }
}

function Test-ShahooMonitorTask {
    Wait-ShahooTestTaskIdle "SHAHOO_Health_Monitor_5min"
    $path = "logs/monitor/health-monitor.log"
    $before = @(Get-Content $path -ErrorAction SilentlyContinue).Count
    Invoke-ShahooTestTask "SHAHOO_Health_Monitor_5min" -AllowedResults @(0,1)
    $lines = @(Get-Content $path | Select-Object -Skip $before)
    $result = (Get-ScheduledTaskInfo -TaskName "SHAHOO_Health_Monitor_5min").LastTaskResult
    Assert-ShahooMonitorEvidence $lines $result
    if ($result -eq 1) { Write-Host "Monitor correctly raised the unchanged low-disk alarm on this disposable runner; healthy-host/release acceptance is not established." }
}


function Assert-ShahooWorkerHeartbeatEvidence([string[]]$Lines, [int]$ExitCode, [string]$Expected) {
    if ($ExitCode -ne 1 -or -not @($Lines | Where-Object { $_ -match '\[OK\] Application readiness endpoint responded with HTTP 200\.$' }).Count) { throw "Heartbeat probe lacks readiness/failure evidence." }
    $messages = @()
    foreach ($line in $Lines) {
        if ($line -match '^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\] \[OK\] .+$') { continue }
        if ($line -match '^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\] \[ALERT\] (.+)$') { $messages += $Matches[1] }
        else { $messages += $line }
    }
    if ($messages.Count -lt 1 -or $messages.Count -gt 2 -or $messages[0] -ne $Expected) { throw "Heartbeat probe reported an unexpected failure." }
    if ($messages.Count -eq 2) {
        $disk = [regex]::Match($messages[1], '^Disk C free space is low: ([0-9]+(?:\.[0-9]+)?)%\.$')
        if (-not $disk.Success -or [double]::Parse($disk.Groups[1].Value, [Globalization.CultureInfo]::InvariantCulture) -ge 15) { throw "Heartbeat probe accepts only its expected alert and unchanged low-disk condition." }
    }
}

function Test-ShahooWorkerHeartbeatAlerts {
    if ($env:GITHUB_ACTIONS -ne "true") { throw "Heartbeat mutation probes require the disposable CI runner." }
    $workerName = "SHAHOO_Release_Expired_Holds"
    Wait-ShahooTestTaskIdle $workerName
    $wasEnabled = (Get-ScheduledTask -TaskName $workerName).State -ne "Disabled"
    $heartbeat = Join-Path (Get-Location).Path "logs/worker/worker-heartbeat"
    $saved = "$heartbeat.ci-probe-original"
    if ((Test-Path $saved) -or -not (Test-Path $heartbeat)) { throw "Unexpected disposable heartbeat fixture state." }
    try {
        Disable-ScheduledTask -TaskName $workerName | Out-Null
        Wait-ShahooTestTaskIdle $workerName
        Move-Item -LiteralPath $heartbeat -Destination $saved
        foreach ($kind in @("missing", "stale")) {
            if ($kind -eq "stale") {
                [System.IO.File]::WriteAllText($heartbeat, "synthetic stale heartbeat fixture")
                (Get-Item -LiteralPath $heartbeat).LastWriteTimeUtc = [DateTime]::UtcNow.AddMinutes(-20)
                $expected = "Expired-hold worker heartbeat is stale."
            } else { $expected = "Expired-hold worker has no successful heartbeat." }
            Wait-ShahooTestTaskIdle "SHAHOO_Health_Monitor_5min"
            $path = "logs/monitor/health-monitor.log"
            $before = @(Get-Content $path -ErrorAction SilentlyContinue).Count
            Invoke-ShahooTestTask "SHAHOO_Health_Monitor_5min" -AllowedResults @(1)
            $lines = @(Get-Content $path | Select-Object -Skip $before)
            $result = (Get-ScheduledTaskInfo -TaskName "SHAHOO_Health_Monitor_5min").LastTaskResult
            Assert-ShahooWorkerHeartbeatEvidence $lines $result $expected
        }
    } finally {
        if (Test-Path $saved) {
            Remove-Item -LiteralPath $heartbeat -Force -ErrorAction SilentlyContinue
            Move-Item -LiteralPath $saved -Destination $heartbeat
        }
        if ($wasEnabled) { Enable-ScheduledTask -TaskName $workerName | Out-Null }
    }
    if ($wasEnabled) {
        $started = [DateTime]::UtcNow
        Invoke-ShahooTestTask $workerName
        if ((Get-Item -LiteralPath $heartbeat).LastWriteTimeUtc -lt $started) { throw "Recovered worker failed to refresh its heartbeat." }
        Test-ShahooMonitorTask
    }
    Write-Host "PASS: actual dedicated Windows monitor task rejected missing/stale heartbeats and recovered after successful worker execution; external delivery/owner-host acceptance unverified."
}
