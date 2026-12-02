[CmdletBinding()]
param(
    [string]$ServiceName = "Caddy",
    [string]$DisplayName = "Caddy HTTPS Reverse Proxy",
    [string]$NssmPath = "nssm.exe",
    [string]$CaddyPath = "caddy.exe",
    [string]$EnvFile = ".env",
    [switch]$Force
)

$ErrorActionPreference = "Stop"
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw "Run this script from an elevated PowerShell session." }

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
$EnvPath = Join-Path $ProjectRoot $EnvFile
$ConfigPath = Join-Path $ProjectRoot "Caddyfile.windows"
$LogsPath = Join-Path $ProjectRoot "logs\caddy"
if (-not (Test-Path $EnvPath)) { throw "Configure $EnvFile before installing Caddy." }
if (-not (Test-Path $ConfigPath)) { throw "Caddyfile.windows is missing." }

if ($CaddyPath -eq "caddy.exe") {
    $found = (Get-Command caddy.exe -ErrorAction SilentlyContinue).Source
    if ($found) { $CaddyPath = $found }
}
if (-not (Test-Path $CaddyPath) -and -not (Get-Command $CaddyPath -ErrorAction SilentlyContinue)) {
    throw "Caddy for Windows was not found. Install it separately and pass -CaddyPath."
}
$CaddyPath = (Get-Command $CaddyPath -ErrorAction Stop).Source
if ($NssmPath -eq "nssm.exe") {
    $found = (Get-Command nssm.exe -ErrorAction SilentlyContinue).Source
    if ($found) { $NssmPath = $found }
    else {
        $local = Join-Path $ProjectRoot "tools\nssm.exe"
        if (Test-Path $local) { $NssmPath = $local }
    }
}
if (-not (Test-Path $NssmPath) -and -not (Get-Command $NssmPath -ErrorAction SilentlyContinue)) {
    throw "NSSM is not installed. Install and verify NSSM separately, then rerun with -NssmPath."
}

. (Join-Path $ScriptDir "runtime-env.ps1")
. (Join-Path $ScriptDir "identity.ps1")
. (Join-Path $ScriptDir "service-release.ps1")
$sid = (Get-ShahooServiceSid $ServiceName).Value
if (-not (Get-Acl -LiteralPath $ProjectRoot).AreAccessRulesProtected) { throw "Run prepare-identities.ps1 for this service name before installation." }
$envMap = Read-ShahooRuntimeEnv $EnvPath
$domain = [string]$envMap["APP_DOMAIN"]
if (-not $domain -or $domain -notmatch '^(?=.{1,253}$)([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(\.([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?))*$') {
    throw "APP_DOMAIN must be a hostname without scheme, port, path or wildcard."
}

New-Item -ItemType Directory -Path $LogsPath -Force | Out-Null
$env:APP_DOMAIN = $domain
& $CaddyPath validate --config $ConfigPath --adapter caddyfile
if ($LASTEXITCODE -ne 0) { throw "Caddy configuration validation failed." }

Get-ShahooServiceReleaseBinding -Name $ServiceName -Application $CaddyPath -Directory $ProjectRoot -Arguments "run --config `"$ConfigPath`" --adapter caddyfile" | Out-Null
if (-not $PSBoundParameters.ContainsKey('DisplayName') -and $ServiceName -ine 'Caddy') {
    $DisplayName = "Caddy HTTPS Reverse Proxy ($ServiceName)"
}
Assert-ShahooServiceDisplayName -Name $ServiceName -DisplayName $DisplayName
$existing = Get-Service -Name $ServiceName -ErrorAction SilentlyContinue
if ($existing -and -not $Force) {
    throw "Service '$ServiceName' already exists. Review it and rerun with -Force to replace its configuration."
}

function Invoke-Nssm([string[]]$Arguments) {
    & $NssmPath @Arguments
    if ($LASTEXITCODE -ne 0) { throw "NSSM operation failed." }
}

if ($existing -and $existing.Status -ne "Stopped") {
    Stop-Service -Name $ServiceName -Force -ErrorAction Stop
    $existing.WaitForStatus("Stopped", [TimeSpan]::FromSeconds(30))
}
if (-not $existing) {
    Invoke-Nssm @("install", $ServiceName, $CaddyPath)
}
Set-Service -Name $ServiceName -DisplayName $DisplayName -ErrorAction Stop
if ((Get-Service -Name $ServiceName).DisplayName -cne $DisplayName) { throw "Service display-name readback failed." }
Invoke-Nssm @("set", $ServiceName, "ObjectName", "NT SERVICE\$ServiceName", "")
Set-ShahooServiceReleaseBinding -Name $ServiceName -Application $CaddyPath -Directory $ProjectRoot -Arguments "run --config `"$ConfigPath`" --adapter caddyfile"
Invoke-Nssm @("set", $ServiceName, "Description", "SHAHOO Caddy reverse proxy and automatic HTTPS")
Invoke-Nssm @("set", $ServiceName, "Start", "SERVICE_AUTO_START")
Invoke-Nssm @("set", $ServiceName, "AppExit", "Default", "Restart")
Invoke-Nssm @("set", $ServiceName, "AppRestartDelay", "5000")
Invoke-Nssm @("set", $ServiceName, "AppStdout", (Join-Path $LogsPath "caddy-service-stdout.log"))
Invoke-Nssm @("set", $ServiceName, "AppStderr", (Join-Path $LogsPath "caddy-service-stderr.log"))
Invoke-Nssm @("set", $ServiceName, "AppRotateFiles", "1")
Invoke-Nssm @("set", $ServiceName, "AppRotateOnline", "1")
Invoke-Nssm @("set", $ServiceName, "AppRotateBytes", "10485760")
Invoke-Nssm @("set", $ServiceName, "AppEnvironmentExtra", "APP_DOMAIN=$domain", "XDG_DATA_HOME=$LogsPath\data", "XDG_CONFIG_HOME=$LogsPath\config")
Protect-ShahooServiceRegistry $ServiceName
Invoke-Nssm @("start", $ServiceName)
$service = Get-Service -Name $ServiceName
$service.WaitForStatus("Running", [TimeSpan]::FromSeconds(30))
if ($service.Status -ne "Running") { throw "Caddy service did not reach Running state." }
Write-Host "Caddy service '$ServiceName' is running for $domain. Verify DNS, firewall, HTTPS issuance and renewal."
