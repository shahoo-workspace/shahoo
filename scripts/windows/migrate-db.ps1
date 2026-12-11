<#
.SYNOPSIS
  Checklist #10: apply pending SQL migrations on Windows without hand-editing env vars.

.DESCRIPTION
  Uses the administrator URL (RESTORE_DATABASE_URL) from the protected .env.admin,
  switches to the NOLOGIN migration owner role (MIGRATION_DB_USER) so every object
  is owned by it, and runs scripts/migrate.mjs. Credentials exist only in this
  process and are removed afterwards. Take a backup (backup-db.ps1) before upgrades.
#>
[CmdletBinding()]
param([string]$EnvFile = ".env.admin")
$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
. (Join-Path $ScriptDir "runtime-env.ps1")
$values = Read-ShahooAdminEnv (Join-Path $ProjectRoot $EnvFile)
if (-not $values["RESTORE_DATABASE_URL"]) { throw "RESTORE_DATABASE_URL is required in $EnvFile." }
$role = if ($values["MIGRATION_DB_USER"]) { $values["MIGRATION_DB_USER"] } else { "shahoo_migrator" }
Set-Location $ProjectRoot
$previousNodeEnv = $env:NODE_ENV
$env:DATABASE_URL = $values["RESTORE_DATABASE_URL"]
$env:MIGRATION_DB_ROLE = $role
$env:NODE_ENV = "production"
$env:SHAHOO_ALLOW_PRODUCTION_MIGRATE = "1"
try {
    & node.exe scripts/migrate.mjs
    if ($LASTEXITCODE -ne 0) { throw "Migration failed with exit code $LASTEXITCODE. The failing file was rolled back." }
    Write-Host "Migrations applied." -ForegroundColor Green
}
finally {
    foreach ($name in @("DATABASE_URL", "MIGRATION_DB_ROLE", "SHAHOO_ALLOW_PRODUCTION_MIGRATE")) { Remove-Item "Env:$name" -ErrorAction SilentlyContinue }
    if ($null -eq $previousNodeEnv) { Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue } else { $env:NODE_ENV = $previousNodeEnv }
}
