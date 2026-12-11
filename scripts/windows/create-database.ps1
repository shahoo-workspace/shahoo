<#
.SYNOPSIS
  Checklist #10: one-time creation of the SHAHOO database and its administrator role
  on a fresh Windows PostgreSQL 16 install (which only has the "postgres" superuser).

.DESCRIPTION
  Reads RESTORE_DATABASE_URL from .env.admin (user, password, host, port, database),
  connects once as the installer's "postgres" superuser (password typed interactively,
  never stored), and idempotently:
    - creates/updates the administrator role from RESTORE_DATABASE_URL
      (LOGIN SUPERUSER, matching the CI-tested design: it bootstraps the NOLOGIN
       migration owner and the least-privilege runtime role in bootstrap-db.ps1);
    - creates the database owned by that role.
  Keep PostgreSQL bound to 127.0.0.1 and port 5432 closed in the firewall.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\windows\create-database.ps1
#>
[CmdletBinding()]
param(
    [string]$EnvFile = ".env.admin",
    [string]$SuperUser = "postgres",
    [string]$PsqlPath = ""
)
$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
. (Join-Path $ScriptDir "runtime-env.ps1")
$values = Read-ShahooAdminEnv (Join-Path $ProjectRoot $EnvFile)
if (-not $values["RESTORE_DATABASE_URL"]) { throw "RESTORE_DATABASE_URL is required in $EnvFile." }

$uri = [Uri]$values["RESTORE_DATABASE_URL"]
$info = $uri.UserInfo.Split(":", 2)
$adminUser = [Uri]::UnescapeDataString($info[0])
$adminPassword = if ($info.Count -gt 1) { [Uri]::UnescapeDataString($info[1]) } else { "" }
$dbName = [Uri]::UnescapeDataString($uri.AbsolutePath.TrimStart("/"))
$port = if ($uri.Port -gt 0) { $uri.Port } else { 5432 }
if ($adminUser -notmatch '^[a-z_][a-z0-9_]{0,62}$' -or $dbName -notmatch '^[a-z_][a-z0-9_]{0,62}$') { throw "Use lowercase letters, digits and _ for the admin role and database names." }
if ($adminPassword.Length -lt 16 -or $adminPassword -like "*replace_with_*") { throw "Set a real administrator password (16+ characters) in RESTORE_DATABASE_URL first." }
if ($uri.Host -notin @("127.0.0.1", "localhost", "::1")) { throw "create-database.ps1 only targets a local PostgreSQL server." }

if (-not $PsqlPath) {
    $PsqlPath = (Get-Command psql.exe -ErrorAction SilentlyContinue).Source
    if (-not $PsqlPath) {
        $PsqlPath = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
    }
}
if (-not $PsqlPath -or -not (Test-Path $PsqlPath)) { throw "psql.exe not found. Install PostgreSQL 16 or pass -PsqlPath." }

$secure = Read-Host "Password of the PostgreSQL '$SuperUser' superuser (set during PostgreSQL installation)" -AsSecureString
$plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
$env:PGPASSWORD = $plain
$env:SHAHOO_ADMIN_ROLE = $adminUser
$env:SHAHOO_ADMIN_ROLE_PASSWORD = $adminPassword
$env:SHAHOO_DB_NAME = $dbName
$sql = @'
\getenv admin_role SHAHOO_ADMIN_ROLE
\getenv admin_password SHAHOO_ADMIN_ROLE_PASSWORD
\getenv db_name SHAHOO_DB_NAME
SELECT format('CREATE ROLE %I LOGIN SUPERUSER', :'admin_role') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'admin_role')
\gexec
SELECT format('ALTER ROLE %I WITH LOGIN SUPERUSER PASSWORD %L', :'admin_role', :'admin_password')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I ENCODING ''UTF8'' TEMPLATE template0', :'db_name', :'admin_role') WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db_name')
\gexec
'@
try {
    $sql | & $PsqlPath -X -h $uri.Host -p $port -U $SuperUser -d postgres -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw "Database creation failed with exit code $LASTEXITCODE." }
    Write-Host "Role '$adminUser' and database '$dbName' are ready. Next: bootstrap-db.ps1, then migrate-db.ps1." -ForegroundColor Green
}
finally {
    foreach ($name in @("PGPASSWORD", "SHAHOO_ADMIN_ROLE", "SHAHOO_ADMIN_ROLE_PASSWORD", "SHAHOO_DB_NAME")) { Remove-Item "Env:$name" -ErrorAction SilentlyContinue }
    $plain = $null
}
