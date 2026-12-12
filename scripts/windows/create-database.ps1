<#
.SYNOPSIS
  Checklist #10: one-time creation of the SHAHOO database and its administrator role
  on a fresh Windows PostgreSQL 16 install (which only has the "postgres" superuser).

.DESCRIPTION
  Reads RESTORE_DATABASE_URL from .env.admin (user, password, host, port, database),
  connects once as the installer's "postgres" superuser (password typed interactively,
  never stored), and, after typed confirmation, on a fresh target only:
    - creates the administrator role from RESTORE_DATABASE_URL
      (LOGIN SUPERUSER, matching the CI-tested design: it bootstraps the NOLOGIN
       migration owner and the least-privilege runtime role in bootstrap-db.ps1);
    - creates the database owned by that role.
  Existing role/database names are refused; this is not a credential-rotation tool.
  Keep PostgreSQL bound to 127.0.0.1 and port 5432 closed in the firewall.

.EXAMPLE
  powershell -NoProfile -File scripts\windows\create-database.ps1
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

Write-Host ("Fresh local target: {0}:{1}/{2}; operator role: {3}." -f $uri.Host, $port, $dbName, $adminUser)
$confirm = Read-Host "Type CREATE:$dbName to create this fresh local database and operator role"
if ($confirm -cne "CREATE:$dbName") { throw "Database creation cancelled before credential prompt or database access." }
$slots = @("PGPASSWORD", "SHAHOO_ADMIN_ROLE", "SHAHOO_ADMIN_ROLE_PASSWORD", "SHAHOO_DB_NAME")
$previous = @{}
foreach ($name in $slots) { $previous[$name] = [Environment]::GetEnvironmentVariable($name, "Process") }
$pointer = [IntPtr]::Zero
$secure = $null
$plain = $null
$toolOutput = $null
try {
    $secure = Read-Host "Password of the PostgreSQL '$SuperUser' superuser (set during PostgreSQL installation)" -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $env:PGPASSWORD = $plain
    $env:SHAHOO_ADMIN_ROLE = $adminUser
    $env:SHAHOO_ADMIN_ROLE_PASSWORD = $adminPassword
    $env:SHAHOO_DB_NAME = $dbName
    $sql = @'
\getenv admin_role SHAHOO_ADMIN_ROLE
\getenv admin_password SHAHOO_ADMIN_ROLE_PASSWORD
\getenv db_name SHAHOO_DB_NAME
SET log_min_error_statement = 'panic';
SET log_statement = 'none';
SELECT set_config('shahoo.create_admin_role', :'admin_role', false),
       set_config('shahoo.create_database', :'db_name', false);
DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_setting('shahoo.create_admin_role'))
     OR EXISTS (SELECT 1 FROM pg_database WHERE datname = current_setting('shahoo.create_database')) THEN
    RAISE EXCEPTION 'Fresh target required: role or database already exists; no credential changes allowed.';
  END IF;
END
$guard$;
SELECT format('CREATE ROLE %I LOGIN SUPERUSER PASSWORD %L', :'admin_role', :'admin_password')
\gexec
SELECT format('CREATE DATABASE %I OWNER %I ENCODING ''UTF8'' TEMPLATE template0', :'db_name', :'admin_role')
\gexec
'@
    try {
        $toolOutput = @($sql | & $PsqlPath -X -w -h $uri.Host -p $port -U $SuperUser -d postgres -v ON_ERROR_STOP=1 2>&1)
        $code = $LASTEXITCODE
        if ($code -ne 0) { throw "Native command failed." }
    } catch {
        throw "Database creation failed; native diagnostics withheld. Stop and inspect the protected local target; a newly created role may remain if database creation failed. Never overwrite an existing role or database."
    }
    Write-Host "Fresh operator role and UTF8 database created. Next: bootstrap-db.ps1, then migrate-db.ps1." -ForegroundColor Green
}
finally {
    if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    if ($null -ne $secure) { $secure.Dispose() }
    foreach ($name in $slots) { [Environment]::SetEnvironmentVariable($name, $previous[$name], "Process") }
    $plain = $null
    $adminPassword = $null
    $values = $null
    $toolOutput = $null
    $previous = $null
}
