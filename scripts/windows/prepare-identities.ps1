[CmdletBinding()]
param(
    [string]$AppService = "ShahooStore",
    [string]$ProxyService = "Caddy",
    [switch]$Apply
)
$ErrorActionPreference = "Stop"
$BackupRoot = "C:\shahoo-backups"
if (-not $Apply) { throw "Review the runbook, stop all SHAHOO processes and pass -Apply for this dedicated release directory." }
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw "Run elevated." }
if ($AppService -eq $ProxyService -or $AppService -notmatch '^Shahoo[A-Za-z0-9_-]*$' -or ($ProxyService -ne "Caddy" -and $ProxyService -notmatch '^Shahoo[A-Za-z0-9_-]*$')) { throw "Use distinct dedicated SHAHOO service names (or Caddy for the proxy)." }
. "$PSScriptRoot\identity.ps1"
. "$PSScriptRoot\runtime-env.ps1"
$project = (Resolve-Path "$PSScriptRoot\..\..").Path
foreach ($service in @($AppService, $ProxyService)) {
    $existing = Get-Service -Name $service -ErrorAction SilentlyContinue
    if ($existing -and $existing.Status -ne "Stopped") { throw "Stop SHAHOO services before changing identities/ACLs." }
}
if (@(Get-ScheduledTask -TaskName "SHAHOO_*" -ErrorAction SilentlyContinue | Where-Object State -ne "Disabled").Count) { throw "Disable SHAHOO tasks before changing ACLs." }
# Traverse first; do not follow junctions/symlinks or grant access to an ancestor drive.
Assert-ShahooPlainTree $project
foreach ($file in Get-ChildItem -LiteralPath $project -Force -File -Filter ".env*") {
    if ($file.Name -notlike "*.example" -and $file.Name -notin @(".env", ".env.admin", ".env.monitor", ".env.worker", ".env.backup", ".env.media", ".env.tasks")) { throw "Remove unrelated private environment files from the dedicated release directory." }
}
$runtime = Read-ShahooRuntimeEnv "$project\.env"
if (-not $runtime.DATABASE_URL -or $runtime.DATABASE_URL -like "*replace_with_*") { throw "Configure runtime DATABASE_URL privately before setup." }
$localMedia = $runtime["STORAGE_PROVIDER"] -ne "s3"
$media = if ($localMedia) { Get-ShahooLocalMediaPath $runtime } else { $null }
if ($localMedia -and $media -notmatch '^[A-Za-z]:[\\/]') { throw "Least-privilege setup supports local NTFS media; UNC needs a separately reviewed identity/ACL plan." }
if ($BackupRoot -notmatch '^[A-Za-z]:[\\/]') { throw "Backup root must be a local NTFS path." }
$paths = @($project, [IO.Path]::GetFullPath($BackupRoot).TrimEnd('\'))
if ($localMedia) { $paths += [IO.Path]::GetFullPath($media).TrimEnd('\') }
foreach ($path in $paths) {
    if ($path -eq [IO.Path]::GetPathRoot($path).TrimEnd('\')) { throw "Never apply project ACLs to a drive root." }
}
foreach ($a in 0..($paths.Count - 1)) { foreach ($b in 0..($paths.Count - 1)) {
    if ($a -ne $b -and ($paths[$a] -eq $paths[$b] -or $paths[$a].StartsWith($paths[$b] + "\", [StringComparison]::OrdinalIgnoreCase))) { throw "Release, media and backup roots must be disjoint." }
} }
$BackupRoot = $paths[1]
if ($localMedia) { $media = $paths[2] }
foreach ($path in $paths[1..($paths.Count - 1)]) {
    if (Test-Path -LiteralPath $path) { Assert-ShahooPlainTree $path }
    else { New-Item -ItemType Directory -Path $path -Force | Out-Null }
}
$credentialPath = Join-Path $project ".env.tasks"
$credentials = if (Test-Path -LiteralPath $credentialPath) { Read-ShahooProtectedEnv $credentialPath } else { @{} }
$accounts = @("ShahooWorker", "ShahooDbBackup", "ShahooMediaBackup", "ShahooMonitor")
foreach ($name in $accounts) {
    if (-not (Get-LocalUser -Name $name -ErrorAction SilentlyContinue)) {
        $bytes = New-Object byte[] 48
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes); $password = ConvertTo-SecureString ([Convert]::ToBase64String($bytes) + "aA1!") -AsPlainText -Force }
        finally { $rng.Dispose(); [Array]::Clear($bytes, 0, $bytes.Length) }
        New-LocalUser -Name $name -Password $password -PasswordNeverExpires -UserMayNotChangePassword -Description "SHAHOO dedicated batch identity" | Out-Null
        $credentials[$name] = ConvertFrom-SecureString $password
        $password.Dispose()
    }
    if (-not $credentials[$name]) { throw "Dedicated account has no protected registration credential; use its reviewed recovery/reprovisioning plan." }
    $null = Get-ShahooTaskSid $name
    $users = Get-LocalGroup -SID "S-1-5-32-545"
    if (-not @(Get-LocalGroupMember -Group $users.Name | Where-Object { $_.SID -eq (Get-LocalUser -Name $name).SID }).Count) {
        Add-LocalGroupMember -Group $users.Name -Member $name
    }
    Grant-ShahooBatchLogon $name
}
if (-not (Test-Path -LiteralPath $credentialPath)) { New-Item -ItemType File -Path $credentialPath | Out-Null }
Set-ShahooPrivateAcl $credentialPath
$credentials.GetEnumerator() | Sort-Object Name | ForEach-Object { "$($_.Key)=$($_.Value)" } | Set-Content -LiteralPath $credentialPath -Encoding UTF8
$app = (Get-ShahooServiceSid $AppService).Value
$proxy = (Get-ShahooServiceSid $ProxyService).Value
$worker = (Get-ShahooTaskSid "ShahooWorker").Value
$db = (Get-ShahooTaskSid "ShahooDbBackup").Value
$mediaBackup = (Get-ShahooTaskSid "ShahooMediaBackup").Value
$monitor = (Get-ShahooTaskSid "ShahooMonitor").Value
$readers = @{}
foreach ($sid in @($app, $proxy, $worker, $db, $mediaBackup, $monitor)) { $readers[$sid] = "ReadAndExecute" }
# Seal the root first, then replace child ACLs with inherited rules from that root.
Set-ShahooPrivateAcl $project $readers -Directory
# Keep private environment files sealed even if a later ACL operation fails.
foreach ($file in Get-ChildItem -LiteralPath $project -Force -File -Filter ".env*") {
    if ($file.Name -notlike "*.example") { Set-ShahooPrivateAcl $file.FullName }
}
foreach ($child in Get-ChildItem -LiteralPath $project -Force) {
    if ($child.Name -like ".env*" -and $child.Name -notlike "*.example") { continue }
    & icacls.exe $child.FullName /reset /T /Q | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Release child ACL reset failed." }
}
$logsRoot = Join-Path $project "logs"
New-Item -ItemType Directory -Path $logsRoot -Force | Out-Null
Set-ShahooPrivateAcl $logsRoot -Directory
# Only traverse this parent; legacy logs remain administrator-only.
$acl = Get-Acl -LiteralPath $logsRoot
foreach ($sid in $readers.Keys) { $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($sid), "Traverse", "None", "None", "Allow")) }
Set-Acl -LiteralPath $logsRoot -AclObject $acl
foreach ($role in @("app", "caddy", "worker", "db-backup", "media-backup", "monitor")) {
    $path = Join-Path $project "logs\$role"
    New-Item -ItemType Directory -Path $path -Force | Out-Null
    $sid = switch ($role) { app { $app }; caddy { $proxy }; worker { $worker }; db-backup { $db }; media-backup { $mediaBackup }; monitor { $monitor } }
    $grants = @{ $sid = "Modify" }
    if ($role -eq "worker") { $grants[$monitor] = "ReadAndExecute" }
    Set-ShahooPrivateAcl $path $grants -Directory
    foreach ($child in Get-ChildItem -LiteralPath $path -Force) {
        & icacls.exe $child.FullName /reset /T /Q | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Log child ACL reset failed." }
    }
}
# Seal new empty task files before writing any sensitive value.
foreach ($name in @(".env.worker", ".env.backup", ".env.media")) {
    $path = Join-Path $project $name
    if (-not (Test-Path -LiteralPath $path)) { New-Item -ItemType File -Path $path | Out-Null }
    Set-ShahooPrivateAcl $path
}
# Create narrowly scoped task configuration without printing any value.
# The worker also reconciles Zarinpal/Zibal attempts and sends order SMS: copy only those provider keys.
$workerLines = @("DATABASE_URL=" + $runtime.DATABASE_URL)
foreach ($key in @("APP_URL", "PAYMENT_PROVIDER", "PAYMENT_LIVE", "ZARINPAL_MERCHANT_ID", "ZARINPAL_SANDBOX", "ZIBAL_MERCHANT", "PAYMENT_SANDBOX_SECRET", "PAYMENT_SANDBOX_ALLOW_PRODUCTION",
    "SMS_PROVIDER", "SMS_MODE", "SMS_LIVE", "SMS_API_KEY", "SMS_SENDER", "SMS_IR_API_KEY", "SMS_IR_OTP_TEMPLATE_ID", "MELIPAYAMAK_USERNAME", "MELIPAYAMAK_PASSWORD",
    "SMS_ORDER_NOTIFICATIONS", "SMS_TEMPLATE_OTP", "SMS_TEMPLATE_ORDER_PLACED", "SMS_TEMPLATE_ORDER_PAID", "SMS_TEMPLATE_ORDER_STATUS", "SMS_TEMPLATE_ORDER_SHIPMENT",
    "SHAHOO_OPS_ALERT_WEBHOOK_ENABLED", "SHAHOO_OPS_ALERT_WEBHOOK_URL", "SHAHOO_OPS_ALERT_WEBHOOK_KEY")) {
    if ($runtime.ContainsKey($key) -and "$($runtime[$key])" -ne "") { $workerLines += "$key=$($runtime[$key])" }
}
$workerLines | Set-Content -LiteralPath "$project\.env.worker" -Encoding UTF8
@("DATABASE_URL=" + $runtime.DATABASE_URL) | Set-Content -LiteralPath "$project\.env.backup" -Encoding UTF8
$storage = if ($localMedia) { "local" } else { "s3" }
@(
    "STORAGE_PROVIDER=$storage"
    "STORAGE_LOCAL_DIR=$media"
) | Set-Content -LiteralPath "$project\.env.media" -Encoding UTF8
foreach ($entry in @(@(".env",$app), @(".env.worker",$worker), @(".env.backup",$db), @(".env.media",$mediaBackup), @(".env.monitor",$monitor))) {
    if (Test-Path -LiteralPath "$project\$($entry[0])") { Set-ShahooPrivateAcl "$project\$($entry[0])" @{ ($entry[1]) = "Read" } }
}
if (Test-Path "$project\.env.admin") { Set-ShahooPrivateAcl "$project\.env.admin" }
if ($localMedia) {
Set-ShahooPrivateAcl $media @{ $app = "Modify"; $mediaBackup = "ReadAndExecute" } -Directory
foreach ($child in Get-ChildItem -LiteralPath $media -Force) {
    & icacls.exe $child.FullName /reset /T /Q | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Media child ACL reset failed." }
}
}
Set-ShahooPrivateAcl $BackupRoot -Directory
foreach ($pair in @(@("database",$db), @("media",$mediaBackup))) {
    $path = Join-Path $BackupRoot $pair[0]
    New-Item -ItemType Directory -Path $path -Force | Out-Null
    Set-ShahooPrivateAcl $path @{ ($pair[1]) = "Modify" } -Directory
    foreach ($child in Get-ChildItem -LiteralPath $path -Force) {
        & icacls.exe $child.FullName /reset /T /Q | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Backup child ACL reset failed." }
    }
    # Monitor can list names/timestamps, never read dump/archive contents.
    $acl = Get-Acl -LiteralPath $path
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($monitor), "ListDirectory,ReadAttributes,Traverse", "ContainerInherit", "None", "Allow"))
    Set-Acl -LiteralPath $path -AclObject $acl
}
Write-Host "Dedicated virtual-service/batch identities and scoped ACLs prepared. No credentials were printed."
