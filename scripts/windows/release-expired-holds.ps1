$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")
. (Join-Path $PSScriptRoot "runtime-env.ps1")
$config = Read-ShahooTaskEnv (Join-Path (Get-Location) ".env.worker") "ShahooWorker" @("DATABASE_URL")
if (-not $config.DATABASE_URL) { throw "Configure DATABASE_URL before starting the worker." }
$env:DATABASE_URL = $config.DATABASE_URL
$env:NODE_ENV = "production"
& node.exe --experimental-transform-types --import ./scripts/ts-alias-register.mjs scripts/release-expired-holds.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$logDir = Join-Path (Get-Location) "logs\worker"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
[System.IO.File]::WriteAllText((Join-Path $logDir "worker-heartbeat"), [DateTime]::UtcNow.ToString("o"))
exit 0
