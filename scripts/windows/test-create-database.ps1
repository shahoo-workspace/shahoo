# Real shipping-helper execution, only in the already-disposable hosted Windows lab.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$PgData)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows' -or
    $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or -not $env:RUNNER_TEMP) {
    throw 'Database-creation fixture requires the disposable GitHub-hosted Windows runner.'
}
$dataPath = (Resolve-Path -LiteralPath $PgData).Path
$tempPath = (Resolve-Path -LiteralPath $env:RUNNER_TEMP).Path.TrimEnd('\') + '\'
if (-not $dataPath.StartsWith($tempPath, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Fixture PostgreSQL data must belong to this runner temporary directory.'
}
$suffix = [Guid]::NewGuid().ToString('N').Substring(0,12)
$role = "shahoo_create_admin_$suffix"
$database = "shahoo_create_db_$suffix"
$otherRole = "shahoo_other_admin_$suffix"
$otherDatabase = "shahoo_other_db_$suffix"
$password = "ci-$suffix-'\:synthetic-only"
$alternate = "different-ci-$suffix-only"
$installerPassword = "synthetic-installer-$suffix"
$configName = ".env.create-db-$suffix"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$configPath = Join-Path $projectRoot $configName
$badPsql = Join-Path $env:RUNNER_TEMP "shahoo-failing-psql-$suffix.cmd"
$hbaPath = Join-Path $dataPath 'pg_hba.conf'
$hba = [IO.File]::ReadAllText($hbaPath)
$slots = @('PGPASSWORD','SHAHOO_ADMIN_ROLE','SHAHOO_ADMIN_ROLE_PASSWORD','SHAHOO_DB_NAME')
$before = @{}
foreach ($name in $slots) { $before[$name] = [Environment]::GetEnvironmentVariable($name,'Process') }
$promptState = @{ Secure = 0 }

function Query-Fixture([string]$Sql) {
    $output = @(& psql.exe -X -w -q -h 127.0.0.1 -p 5439 -U shahoo_admin -d postgres -At -v ON_ERROR_STOP=1 -c 'SET client_min_messages=error' -c $Sql 2>&1)
    if ($LASTEXITCODE -ne 0) { throw 'Fixture metadata query failed; details withheld.' }
    return ($output -join '').Trim()
}
function Write-FixtureConfig([string]$RoleName,[string]$DatabaseName,[string]$PasswordValue) {
    $encoded = [Uri]::EscapeDataString($PasswordValue)
    @("DATABASE_URL=postgresql://shahoo_create_app_$suffix`:synthetic-runtime@127.0.0.1:5439/$DatabaseName",
      "RESTORE_DATABASE_URL=postgresql://$RoleName`:$encoded@127.0.0.1:5439/$DatabaseName") |
        Set-Content -LiteralPath $configPath -Encoding ascii
}
function Invoke-Creation([string]$Confirm,[string]$Executable = '') {
    $fixtureAnswers = @{ Confirmation = $Confirm }
    # Scoped mock of operator input, not a shipping-script bypass or CI-marker spoof.
    function Read-Host {
        param([string]$Prompt,[switch]$AsSecureString)
        if ($AsSecureString) {
            $promptState.Secure++
            return (ConvertTo-SecureString $installerPassword -AsPlainText -Force)
        }
        return $fixtureAnswers.Confirmation
    }
    if (-not $Executable) { $Executable = (Get-Command psql.exe).Source }
    & "$PSScriptRoot\create-database.ps1" -EnvFile $configName -SuperUser shahoo_admin -PsqlPath $Executable
}
function Assert-Restored {
    foreach ($name in $slots) {
        if ([Environment]::GetEnvironmentVariable($name,'Process') -cne "prior-ci-$name") {
            throw 'Creation helper did not restore its previous process environment.'
        }
    }
}
function Assert-Rejection([scriptblock]$Action,[string]$Expected) {
    $rejected = $false
    $transcript = [Collections.Generic.List[string]]::new()
    try { & $Action *>&1 | ForEach-Object { $transcript.Add([string]$_) } } catch {
        $rejected = $true
        $message = $_.ToString()
        $transcript.Add($message)
        if ($message -notmatch $Expected) {
            throw 'Unexpected or unsafe database-creation rejection; details withheld.'
        }
    }
    if (-not $rejected) { throw 'Expected creation rejection did not occur.' }
    Assert-SafeTranscript ($transcript -join "`n")
    Assert-Restored
}
function Assert-SafeTranscript([string]$Text) {
    foreach ($privateValue in @($password,$alternate,$installerPassword,'PRIVATE-FIXTURE-DIAGNOSTIC','prior-ci-PGPASSWORD')) {
        if ($Text.Contains($privateValue)) { throw 'Creation helper exposed private fixture data; details withheld.' }
    }
}
function Can-Authenticate([string]$PasswordValue) {
    $prior = $env:PGPASSWORD
    $priorTimeout = $env:PGCONNECT_TIMEOUT
    try {
        $env:PGPASSWORD = $PasswordValue
        $env:PGCONNECT_TIMEOUT = '3'
        $output = @(& psql.exe -X -w -h 127.0.0.1 -p 5439 -U $role -d $database -At -c 'SELECT 1' 2>&1)
        return ($LASTEXITCODE -eq 0 -and ($output -join '').Trim() -eq '1')
    } catch { return $false } finally { $env:PGPASSWORD = $prior; $env:PGCONNECT_TIMEOUT = $priorTimeout }
}
if ((Query-Fixture "SELECT count(*) FROM pg_roles WHERE rolname IN ('$role','$otherRole')") -ne '0' -or
    (Query-Fixture "SELECT count(*) FROM pg_database WHERE datname IN ('$database','$otherDatabase')") -ne '0' -or
    (Test-Path -LiteralPath $configPath) -or (Test-Path -LiteralPath $badPsql)) {
    throw 'Fixture requires previously absent generated resource names.'
}
$actualData = [IO.Path]::GetFullPath((Query-Fixture "SELECT current_setting('data_directory')"))
if (-not $actualData.Equals([IO.Path]::GetFullPath($dataPath),[StringComparison]::OrdinalIgnoreCase)) {
    throw 'Loopback PostgreSQL is not the selected disposable cluster.'
}
try {
    foreach ($name in $slots) { [Environment]::SetEnvironmentVariable($name,"prior-ci-$name",'Process') }
    Write-FixtureConfig $role $database $password
    & "$PSScriptRoot\protect-admin-env.ps1" -EnvFile $configName
    Assert-Rejection { Invoke-Creation 'CANCEL' } 'cancelled before credential prompt'
    if ($promptState.Secure -ne 0) { throw 'Cancelled creation prompted for a password.' }
    $successOutput = @(Invoke-Creation "CREATE:$database" *>&1)
    Assert-SafeTranscript ($successOutput -join "`n")
    Assert-Restored
    if ((Query-Fixture "SELECT count(*) FROM pg_database d JOIN pg_roles r ON r.oid=d.datdba WHERE d.datname='$database' AND r.rolname='$role' AND r.rolsuper AND r.rolcanlogin AND pg_encoding_to_char(d.encoding)='UTF8'") -ne '1') {
        throw 'Fresh operator/database ownership or encoding check failed.'
    }
    # Only the unique fixture login uses SCRAM; other disposable runner roles stay unchanged.
    [IO.File]::WriteAllText($hbaPath,"host all $role 127.0.0.1/32 scram-sha-256`n$hba",[Text.UTF8Encoding]::new($false))
    & pg_ctl.exe -D $dataPath reload | Out-Null
    if ($LASTEXITCODE) { throw 'Fixture authentication reload failed.' }
    $scramReady = $false
    for ($i=0; $i -lt 20; $i++) {
        if ((Can-Authenticate $password) -and -not (Can-Authenticate $alternate)) { $scramReady = $true; break }
        Start-Sleep -Milliseconds 100
    }
    if (-not $scramReady) {
        throw 'Synthetic operator authentication check failed.'
    }
    Write-FixtureConfig $role $database $alternate
    Assert-Rejection { Invoke-Creation "CREATE:$database" } 'native diagnostics withheld'
    if (-not (Can-Authenticate $password) -or (Can-Authenticate $alternate)) { throw 'Existing fixture credential was changed.' }
    Write-FixtureConfig $otherRole $database $alternate
    Assert-Rejection { Invoke-Creation "CREATE:$database" } 'native diagnostics withheld'
    if ((Query-Fixture "SELECT count(*) FROM pg_roles WHERE rolname='$otherRole'") -ne '0') { throw 'Database collision created an unwanted role.' }
    Write-FixtureConfig $role $otherDatabase $alternate
    Assert-Rejection { Invoke-Creation "CREATE:$otherDatabase" } 'native diagnostics withheld'
    if ((Query-Fixture "SELECT count(*) FROM pg_database WHERE datname='$otherDatabase'") -ne '0') { throw 'Role collision created an unwanted database.' }
    Write-FixtureConfig $otherRole $otherDatabase $alternate
    @('@echo off','echo PRIVATE-FIXTURE-DIAGNOSTIC 1>&2','exit /b 9') | Set-Content -LiteralPath $badPsql -Encoding ascii
    Assert-Rejection { Invoke-Creation "CREATE:$otherDatabase" $badPsql } 'native diagnostics withheld'
    Write-Host 'PASS: native fresh creation, typed cancellation, UTF8/ownership, SCRAM, existing-target non-mutation, redacted failure and environment restoration.'
} finally {
    [IO.File]::WriteAllText($hbaPath,$hba,[Text.UTF8Encoding]::new($false))
    & pg_ctl.exe -D $dataPath reload | Out-Null
    # Generated identifiers only; never remove a pre-existing database or role.
    foreach ($ownedDatabase in @($database,$otherDatabase)) { $null = Query-Fixture "DROP DATABASE IF EXISTS $ownedDatabase;" }
    foreach ($ownedRole in @($role,$otherRole)) { $null = Query-Fixture "DROP ROLE IF EXISTS $ownedRole;" }
    foreach ($file in @($configPath,$badPsql)) { Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue }
    foreach ($name in $slots) { [Environment]::SetEnvironmentVariable($name,$before[$name],'Process') }
}
