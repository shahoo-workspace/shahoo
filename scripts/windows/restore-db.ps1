[CmdletBinding()]
param(
    [string]$DumpFile,
    [string]$BackupDir = "C:\shahoo-backups\database",
    [string]$EnvFile = ".env.admin",
    [Parameter(Mandatory = $true)][string]$ExpectedDatabase,
    [string]$ExpectedHost = "127.0.0.1",
    [int]$ExpectedPort = 5432,
    [string]$PostgresBin = "C:\Program Files\PostgreSQL\16\bin",
    [switch]$Force
)
$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
. (Join-Path $ScriptDir "runtime-env.ps1")
. (Join-Path $ScriptDir "restore-db-core.ps1")
function Resolve-DbConfig($Values, [bool]$UseAdmin = $false) {
    $config = @{
        User = $(if ($Values["POSTGRES_USER"]) { $Values["POSTGRES_USER"] } else { "shahoo_app" })
        Name = $(if ($Values["POSTGRES_DB"]) { $Values["POSTGRES_DB"] } else { "shahoo_db" })
        Host = "127.0.0.1"
        Port = "5432"
        Password = [string]$Values["POSTGRES_PASSWORD"]
    }
    $raw = if ($UseAdmin) { $Values["RESTORE_DATABASE_URL"] } else { $Values["DATABASE_URL"] }
    if ($raw) {
        $uri = [Uri]$raw
        $userInfo = $uri.UserInfo.Split(":", 2)
        $config.User = [Uri]::UnescapeDataString($userInfo[0])
        if ($userInfo.Count -gt 1) { $config.Password = [Uri]::UnescapeDataString($userInfo[1]) }
        $config.Host = $uri.Host
        if ($uri.Port -gt 0) { $config.Port = [string]$uri.Port }
        $config.Name = [Uri]::UnescapeDataString($uri.AbsolutePath.TrimStart("/"))
    }
    return $config
}

$values = Read-ShahooAdminEnv (Join-Path $ProjectRoot $EnvFile)
$admin = Resolve-DbConfig $values $true
$app = Resolve-DbConfig $values $false
# URI query options were not honored by the native tools; reject rather than silently
# downgrade TLS or accept a pooled endpoint. This native procedure is direct/local.
foreach ($key in @("DATABASE_URL", "RESTORE_DATABASE_URL")) {
    if (([Uri]$values[$key]).Query) { throw "Native restore does not support URL query options; review a direct native connection separately." }
}
$owner = if ($values["MIGRATION_DB_USER"]) { $values["MIGRATION_DB_USER"] } else { "shahoo_migrator" }
if (-not $DumpFile) {
    $latest = Get-ChildItem -LiteralPath $BackupDir -Filter "shahoo_backup_*.dump" -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($latest) { $DumpFile = $latest.FullName }
}
$tools = @{}
foreach ($name in @("psql", "pg_dump", "pg_restore", "createdb")) {
    $tools[$name] = Join-Path $PostgresBin "$name.exe"
    if (-not (Test-Path -LiteralPath $tools[$name] -PathType Leaf)) { throw "Select an explicit compatible PostgreSQL client directory." }
}
$expectedMigrations = @(Get-ChildItem -LiteralPath (Join-Path $ProjectRoot "migrations") -Filter "*.sql" | ForEach-Object { $_.Name } | Sort-Object)
if (-not $Force) {
    Write-Host "Restore requires a separately approved maintenance window and trusted backup. Production approval is not implied."
    if ((Read-Host "Type RESTORE for the independently verified destination") -cne "RESTORE") { return }
}
Invoke-ShahooSafeDbRestore -Admin $admin -App $app -Owner $owner -Tools $tools -DumpFile $DumpFile -BackupDir $BackupDir -ExpectedDatabase $ExpectedDatabase -ExpectedHost $ExpectedHost -ExpectedPort $ExpectedPort -ExpectedMigrations $expectedMigrations
