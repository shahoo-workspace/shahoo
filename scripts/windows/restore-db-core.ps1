# No live configuration is read here. The entry point validates the protected
# operator file; tests supply synthetic settings and disposable PostgreSQL only.
function Protect-ShahooRestoreDirectory([string]$Path) {
    $current = Get-Item -LiteralPath $Path
    while ($current) {
        if ($current.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Recovery directory ancestors must not be reparse points." }
        $current = $current.Parent
    }
    $acl = Get-Acl -LiteralPath $Path
    $acl.SetAccessRuleProtection($true, $false)
    $acl.SetOwner([Security.Principal.SecurityIdentifier]::new('S-1-5-32-544'))
    foreach ($sid in @('S-1-5-18','S-1-5-32-544')) {
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new($sid), 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'))
    }
    Set-Acl -LiteralPath $Path -AclObject $acl
}

function Invoke-ShahooPgTool([string]$Tool, [string[]]$Arguments, [string]$InputText = "") {
    # Native errors can contain SQL, rows or credential-bearing context. Never emit
    # them or write a raw log. Return only non-sensitive query metadata explicitly.
    $previous = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        if ($InputText) { $result = @($InputText | & $Tool @Arguments 2>$null) }
        else { $result = @(& $Tool @Arguments 2>$null) }
        $code = $LASTEXITCODE
    } finally { $ErrorActionPreference = $previous }
    if ($code -ne 0) { throw "PostgreSQL operation failed; exit $code. Raw output suppressed." }
    return $result
}

function Invoke-ShahooRestoreSql([string]$Database, [string]$Sql, [hashtable]$Variables = @{}, [switch]$Runtime) {
    $login = if ($Runtime) { $App } else { $Admin }
    $env:PGPASSWORD = $login.Password
    $arguments = @("-X", "-q", "-h", $login.Host, "-p", [string]$login.Port, "-U", $login.User, "-d", $Database, "-v", "ON_ERROR_STOP=1", "-At", "-f", "-")
    foreach ($key in $Variables.Keys) { $arguments += @("-v", "$key=$($Variables[$key])") }
    return (Invoke-ShahooPgTool $Tools.psql $arguments $Sql)
}

function Test-ShahooRestoredDatabase([string]$Database) {
    $ledger = @(Invoke-ShahooRestoreSql $Database 'SELECT name FROM public._migrations ORDER BY name;')
    if ($ledger.Count -ne $ExpectedMigrations.Count -or
        (Compare-Object $ExpectedMigrations $ledger -CaseSensitive)) { throw "Scratch migration inventory does not match this release; review schema compatibility separately." }
    $checks = @'
SELECT NOT EXISTS (SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND NOT i.indisvalid)
 AND NOT EXISTS (SELECT 1 FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='public' AND NOT c.convalidated)
 AND to_regclass('public.orders') IS NOT NULL AND to_regclass('public.products') IS NOT NULL;
SELECT format('SELECT count(*) IS NOT NULL FROM %I.%I;', n.nspname,c.relname)
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind IN ('r','p','m') ORDER BY c.oid
\gexec
'@
    $results = @(Invoke-ShahooRestoreSql $Database $checks)
    if (-not $results.Count -or @($results | Where-Object { $_ -cne "t" }).Count) { throw "Scratch schema/index/constraint/read validation failed." }
    $runtimeCheck = @'
SELECT current_user = :'runtime' AND has_database_privilege(current_user,current_database(),'CONNECT')
 AND NOT has_schema_privilege(current_user,'public','CREATE')
 AND has_table_privilege(current_user,'public.orders','SELECT,INSERT,UPDATE,DELETE')
 AND has_table_privilege(current_user,'public._migrations','SELECT')
 AND NOT has_table_privilege(current_user,'public._migrations','INSERT');
'@
    if ((Invoke-ShahooRestoreSql $Database $runtimeCheck @{runtime=$App.User} -Runtime) -cne "t") { throw "Scratch runtime authorization validation failed." }
}

function Invoke-ShahooSafeDbRestore {
    [CmdletBinding()]
    param(
        [hashtable]$Admin, [hashtable]$App, [string]$Owner, [hashtable]$Tools,
        [string]$DumpFile, [string]$BackupDir,
        [string]$ExpectedDatabase, [string]$ExpectedHost, [int]$ExpectedPort,
        [string[]]$ExpectedMigrations
    )
    if ($Admin.Name -cne $ExpectedDatabase -or $Admin.Host -ine $ExpectedHost -or [int]$Admin.Port -ne $ExpectedPort -or
        $App.Name -cne $Admin.Name -or $App.Host -ine $Admin.Host -or $App.Port -ne $Admin.Port -or
        $Admin.Name -notmatch '^[a-zA-Z_][a-zA-Z0-9_]{0,39}$' -or $Admin.Name -in @('postgres','template0','template1') -or
        -not $Admin.Password -or -not $App.Password -or $Admin.User -ceq $App.User -or -not $ExpectedMigrations.Count) {
        throw "Explicit destination, distinct credentials and release inventory must match before restore."
    }
    if (-not $DumpFile -or -not (Test-Path -LiteralPath $DumpFile -PathType Leaf) -or
        ((Get-Item -LiteralPath $DumpFile).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Select a trusted regular backup file." }
    # Snapshot all inherited native-client settings; do not silently use a service,
    # database option or libpq startup command supplied by the operator's shell.
    $savedEnvironment = @{}
    foreach ($item in Get-ChildItem Env:PG*) { $savedEnvironment[$item.Name] = $item.Value; Remove-Item "Env:$($item.Name)" }
    $env:PGCONNECT_TIMEOUT = "10"
    $env:PGOPTIONS = "-c statement_timeout=300000 -c lock_timeout=10000"
    $token = [guid]::NewGuid().ToString("N").Substring(0,12)
    $scratch = "$($Admin.Name)_scratch_$token"
    $retained = "$($Admin.Name)_prior_$token"
    $work = Join-Path $BackupDir "restore-$token"
    $workerName = "SHAHOO_Release_Expired_Holds"
    $serviceWasRunning = $false; $resumeWorker = $false
    $quiescing = $false; $fenced = $false; $cutoverAttempted = $false; $swapped = $false
    $mutex = $null; $locked = $false
    $phase = "preflight"
    try {
        # Serializes same-host operators even when BackupDir differs. The database
        # transaction also checks original OIDs before its two atomic renames.
        $mutexName = "Global\SHAHOO_Restore_" + ($Admin.Host + '_' + $Admin.Port + '_' + $Admin.Name -replace '[^a-zA-Z0-9_]', '_')
        $mutex = [Threading.Mutex]::new($false, $mutexName)
        $locked = $mutex.WaitOne(0)
        if (-not $locked) { throw "Another restore is active for this destination." }
        $preflight = @'
SELECT d.oid FROM pg_database d WHERE d.datname=:'target' AND d.datallowconn AND NOT d.datistemplate
 AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolsuper)
 AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname=:'owner' AND NOT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls)
 AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname=:'runtime' AND rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls)
 AND NOT EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid=m.member WHERE r.rolname IN (:'runtime',:'owner'));
'@
        $oid = @(Invoke-ShahooRestoreSql "postgres" $preflight @{target=$Admin.Name; owner=$Owner; runtime=$App.User})
        if ($oid.Count -ne 1 -or $oid[0] -notmatch '^\d+$') { throw "Restore requires a direct administrator, existing destination and reviewed isolated database roles." }
        $originalOid = $oid[0]
        New-Item -ItemType Directory -Path $work -ErrorAction Stop | Out-Null
        # Independent snapshots contain sensitive data. This new directory is never
        # retained under the backup task's inherited read/write ACL.
        Protect-ShahooRestoreDirectory $work
        $phase = "input-validation"
        $inputCopy = Join-Path $work "input.dump"
        Copy-Item -LiteralPath $DumpFile -Destination $inputCopy -ErrorAction Stop
        $dumpList = @(Invoke-ShahooPgTool $Tools.pg_restore @("--list", $inputCopy))
        $listFile = Join-Path $work "restore.list"
        $list = $dumpList | Where-Object { $_ -notmatch '^\d+;\s+\d+\s+\d+\s+(EXTENSION -|COMMENT - EXTENSION)\s+"?(pgcrypto|uuid-ossp)"?(\s|$)' }
        [IO.File]::WriteAllLines($listFile, [string[]]$list, [Text.UTF8Encoding]::new($false))
        $phase = "quiesce-writers"
        $worker = Get-ScheduledTask -TaskName $workerName -ErrorAction SilentlyContinue
        $resumeWorker = $worker -and $worker.State -ne 'Disabled'
        $service = Get-Service -Name 'ShahooStore' -ErrorAction SilentlyContinue
        $serviceWasRunning = $service -and $service.Status -eq 'Running'
        $quiescing = $true
        if ($resumeWorker) { Disable-ScheduledTask -TaskName $workerName | Out-Null }
        # An already disabled task may still have an invocation in flight.
        if ($worker) {
            Stop-ScheduledTask -TaskName $workerName
            for ($attempt=0; $attempt -lt 30; $attempt++) {
                if ((Get-ScheduledTask -TaskName $workerName).State -ne 'Running') { break }
                Start-Sleep -Milliseconds 200
            }
            if ((Get-ScheduledTask -TaskName $workerName).State -eq 'Running') { throw "Worker did not stop." }
        }
        if ($serviceWasRunning) { Stop-Service -Name 'ShahooStore' -Force -ErrorAction Stop }
        for ($attempt=0; $attempt -lt 25; $attempt++) {
            $connections = Invoke-ShahooRestoreSql 'postgres' "SELECT count(*) FROM pg_stat_activity WHERE datname=:'target';" @{target=$Admin.Name}
            if ($connections -eq '0') { break }
            Start-Sleep -Milliseconds 200
        }
        if ($connections -ne '0') { throw "Quiesce all remaining database clients before restore." }
        $phase = "protective-snapshot"
        $snapshot = Join-Path $work "pre-restore.dump"
        $env:PGPASSWORD = $Admin.Password
        Invoke-ShahooPgTool $Tools.pg_dump @('-h',$Admin.Host,'-p',[string]$Admin.Port,'-U',$Admin.User,'-d',$Admin.Name,'-Fc','-f',"$snapshot.tmp") | Out-Null
        Invoke-ShahooPgTool $Tools.pg_restore @('--list',"$snapshot.tmp") | Out-Null
        Move-Item -LiteralPath "$snapshot.tmp" -Destination $snapshot
        # A completed archive is retained independently of the selected input and
        # excluded from ordinary shahoo_backup_* retention. No automatic deletion.
        $phase = "scratch-restore"
        Invoke-ShahooPgTool $Tools.createdb @('-h',$Admin.Host,'-p',[string]$Admin.Port,'-U',$Admin.User,'-T','template0','-O',$Owner,$scratch) | Out-Null
        $setup = @'
CREATE EXTENSION "uuid-ossp";
CREATE EXTENSION pgcrypto;
ALTER DATABASE :"scratch" SET timezone TO 'Asia/Tehran';
REVOKE ALL ON DATABASE :"scratch" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"scratch" TO :"runtime";
'@
        Invoke-ShahooRestoreSql $scratch $setup @{scratch=$scratch; runtime=$App.User} | Out-Null
        $env:PGPASSWORD = $Admin.Password
        Invoke-ShahooPgTool $Tools.pg_restore @('-h',$Admin.Host,'-p',[string]$Admin.Port,'-U',$Admin.User,'--role',$Owner,'-d',$scratch,'--exit-on-error','--single-transaction','--no-owner','--no-privileges','--use-list',$listFile,$inputCopy) | Out-Null
        $grants = @'
ALTER SCHEMA public OWNER TO :"owner";
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO :"runtime";
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM :"runtime";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"runtime";
REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_logs FROM :"runtime";
REVOKE ALL ON public._migrations FROM :"runtime";
GRANT SELECT ON public._migrations TO :"runtime";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"runtime";
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"runtime";
ALTER DEFAULT PRIVILEGES FOR ROLE :"owner" IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO :"runtime";
'@
        Invoke-ShahooRestoreSql $scratch $grants @{owner=$Owner; runtime=$App.User} | Out-Null
        $phase = "scratch-validation"
        Test-ShahooRestoredDatabase $scratch
        # The independent protective archive has a checked table of contents;
        # the complete original database is additionally retained at cutover.
        $phase = "connection-fence"
        $fenced = $true
        $fenceSql = @'
ALTER DATABASE :"target" ALLOW_CONNECTIONS false;
ALTER DATABASE :"scratch" ALLOW_CONNECTIONS false;
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN (:'target',:'scratch');
'@
        Invoke-ShahooRestoreSql 'postgres' $fenceSql @{target=$Admin.Name; scratch=$scratch} | Out-Null
        $swapSql = @'
BEGIN;
SET LOCAL lock_timeout='10s';
SELECT pg_advisory_xact_lock(814774531043::bigint);
SELECT 1 / CASE WHEN (SELECT oid FROM pg_database WHERE datname=:'target') = :'original_oid'::oid THEN 1 ELSE 0 END;
ALTER DATABASE :"target" RENAME TO :"retained";
ALTER DATABASE :"scratch" RENAME TO :"target";
COMMIT;
'@
        # A lost connection at COMMIT is ambiguous. Never automatically reopen
        # either database or resume writers if acknowledgment was not received.
        $phase = "atomic-cutover"
        $cutoverAttempted = $true
        Invoke-ShahooRestoreSql 'postgres' $swapSql @{target=$Admin.Name; scratch=$scratch; retained=$retained; original_oid=$originalOid} | Out-Null
        $phase = "post-cutover-validation"
        $swapped = $true
        Invoke-ShahooRestoreSql 'postgres' 'ALTER DATABASE :"target" ALLOW_CONNECTIONS true;' @{target=$Admin.Name} | Out-Null
        Test-ShahooRestoredDatabase $Admin.Name
        $phase = "resume-writers"
        if ($serviceWasRunning) { Start-Service -Name 'ShahooStore' -ErrorAction Stop }
        if ($resumeWorker) { Enable-ScheduledTask -TaskName $workerName | Out-Null }
        $quiescing = $false
        Write-Host "Validated restore complete. Retained database: $retained; protected recovery directory: $work. Verify application readiness and media before reopening traffic."
        Write-Host "Run the post-restore checks in docs/BACKUP_RESTORE_RUNBOOK.md (section 6)."
    } catch {
        $recovered = -not $cutoverAttempted
        if ($recovered -and $fenced) {
            try { Invoke-ShahooRestoreSql 'postgres' 'ALTER DATABASE :"target" ALLOW_CONNECTIONS true;' @{target=$Admin.Name} | Out-Null }
            catch { $recovered = $false }
        }
        if ($quiescing -and $recovered) {
            try {
                if ($serviceWasRunning) { Start-Service -Name 'ShahooStore' -ErrorAction Stop }
                if ($resumeWorker) { Enable-ScheduledTask -TaskName $workerName | Out-Null }
            } catch { $recovered = $false }
        }
        if (-not $recovered) {
            Stop-Service -Name 'ShahooStore' -Force -ErrorAction SilentlyContinue
            Disable-ScheduledTask -TaskName $workerName -ErrorAction SilentlyContinue | Out-Null
            Write-Warning "Writers remain stopped/disabled. Inspect database OIDs/names and protected recovery artifacts before manual recovery; cutover acknowledgment may be ambiguous."
        }
        throw "Safe restore failed at $phase. Original database is retained; no database was dropped. Cutover attempted: $cutoverAttempted; acknowledged: $swapped. Recovery directory: $work. Raw diagnostics suppressed."
    } finally {
        foreach ($item in Get-ChildItem Env:PG*) { Remove-Item "Env:$($item.Name)" }
        foreach ($key in $savedEnvironment.Keys) { Set-Item "Env:$key" $savedEnvironment[$key] }
        if ($locked) { $mutex.ReleaseMutex() }
        if ($mutex) { $mutex.Dispose() }
    }
}
