# Dot-sourced only by the clean, disposable Windows CI test-host.ps1 harness.
function Invoke-ShahooTestTask([string]$Name) {
    foreach ($attempt in 1..90) {
        if ((Get-ScheduledTask -TaskName $Name).State -ne "Running") { break }
        Start-Sleep -Seconds 1
    }
    if ((Get-ScheduledTask -TaskName $Name).State -eq "Running") { throw "Previous task invocation did not drain." }
    $previousRun = (Get-ScheduledTaskInfo -TaskName $Name).LastRunTime
    Start-ScheduledTask -TaskName $Name
    foreach ($attempt in 1..90) {
        Start-Sleep -Seconds 1
        $task = Get-ScheduledTask -TaskName $Name
        if ($task.State -ne "Running" -and (Get-ScheduledTaskInfo -TaskName $Name).LastRunTime -gt $previousRun) {
            if ((Get-ScheduledTaskInfo -TaskName $Name).LastTaskResult -ne 0) { throw "Dedicated scheduled task failed: $Name" }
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
for (const name of [".env.admin", ".env.monitor", ".env.worker", ".env.backup", ".env.media"]) {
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
        foreach ($name in @(".env.admin", ".env.monitor", ".env.worker", ".env.backup", ".env.media", "code")) {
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
foreach ($name in @(".env", ".env.admin", ".env.monitor", ".env.worker", ".env.backup", ".env.media")) {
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
                $principal = New-ScheduledTaskPrincipal -UserId "$env:COMPUTERNAME\$($spec[1])" -LogonType S4U -RunLevel Limited
                Register-ScheduledTask -TaskName $taskName -Action $action -Principal $principal -Force | Out-Null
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
