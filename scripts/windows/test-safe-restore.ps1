# Deterministic disposable-only regression of the actual restore state machine.
[CmdletBinding()]
param([string]$PostgresBin, [int]$Port = 5439, [switch]$ContainerFixture)
$ErrorActionPreference = 'Stop'
if ($env:NODE_ENV -ne 'test' -or ($Port -ne 5439 -and -not $ContainerFixture)) { throw 'Synthetic isolated test context required.' }
if ($ContainerFixture -and ($env:SHAHOO_RESTORE_DISPOSABLE_CONTAINER -notmatch '^shahoo-restore-[a-f0-9]{12}$' -or $env:GITHUB_ACTIONS -eq 'true')) { throw 'Container adapter is local-test only.' }
. "$PSScriptRoot/restore-db-core.ps1"
if ($ContainerFixture) {
    # Linux cannot test NTFS ACL or service APIs. Only this test process replaces
    # those boundaries; native CI executes the real ACL implementation below.
    function Protect-ShahooRestoreDirectory([string]$Path) { & chmod 700 $Path; if ($LASTEXITCODE) { throw 'chmod failed' } }
}
function Get-ScheduledTask { [CmdletBinding()]param($TaskName) [pscustomobject]@{State=$script:WorkerState} }
function Disable-ScheduledTask { [CmdletBinding()]param($TaskName) $script:WorkerState='Disabled' }
function Stop-ScheduledTask { [CmdletBinding()]param($TaskName) }
function Enable-ScheduledTask { [CmdletBinding()]param($TaskName) $script:WorkerState='Ready' }
function Get-Service { [CmdletBinding()]param($Name) [pscustomobject]@{Status=$script:ServiceState} }
function Stop-Service { [CmdletBinding()]param($Name,[switch]$Force) $script:ServiceState='Stopped' }
function Start-Service { [CmdletBinding()]param($Name) $script:ServiceState='Running' }
$tools=@{}
foreach ($name in @('psql','pg_dump','pg_restore','createdb')) { $tools[$name]=Join-Path $PostgresBin "$name.exe" }
$realPgTool = ${function:Invoke-ShahooPgTool}
function Invoke-ShahooPgTool([string]$Tool, [string[]]$Arguments, [string]$InputText='') {
    if ($script:Fault -eq 'dump' -and $Tool -eq $tools.pg_dump) { throw 'Synthetic dump interruption' }
    if ($script:Fault -eq 'restore' -and $Tool -eq $tools.pg_restore -and $Arguments -contains '--exit-on-error') { throw 'Synthetic restore-command interruption' }
    if ($script:Fault -eq 'swap' -and $InputText -match 'RENAME TO') { throw 'Synthetic lost cutover acknowledgment' }
    if ($script:Fault -eq 'disconnect' -and $InputText -match 'SELECT name FROM public._migrations') {
        $InputText = 'SELECT pg_terminate_backend(pg_backend_pid());'
    }
    if ($script:Fault -eq 'commit-ack' -and $InputText -match 'RENAME TO') {
        & $realPgTool $Tool $Arguments $InputText | Out-Null
        throw 'Synthetic acknowledgment loss after real COMMIT'
    }
    if ($script:Fault -eq 'second-rename' -and $InputText -match 'RENAME TO') {
        # Run the real first rename, then force SQL failure before COMMIT. The
        # actual PostgreSQL transaction must roll it back when psql exits.
        $InputText = $InputText.Replace('ALTER DATABASE :"scratch" RENAME TO :"target";', 'SELECT 1/0;')
    }
    & $realPgTool $Tool $Arguments $InputText
}
$tempRoot = if ($ContainerFixture) { Split-Path -Parent $PostgresBin } else { [IO.Path]::GetTempPath() }
$root=Join-Path $tempRoot ('shahoo-restore-test-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$prefix='shahoo_rt_'+[guid]::NewGuid().ToString('N').Substring(0,8)
$admin=@{Host='127.0.0.1';Port=[string]$Port;User='shahoo_admin';Password='restore_ci_only';Name=$prefix}
$app=@{Host='127.0.0.1';Port=[string]$Port;User='shahoo_app';Password='ci_only';Name=$prefix}
$owner='shahoo_migrator'
$expectedMigrations=@('fixture.sql')
$script:Fault=''; $env:PGPASSWORD=$admin.Password
try {
    Invoke-ShahooPgTool $tools.createdb @('-h','127.0.0.1','-p',[string]$Port,'-U',$admin.User,'-O',$owner,$prefix) | Out-Null
    $sql=@'
SET ROLE shahoo_migrator;
CREATE TABLE public._migrations(name text PRIMARY KEY);
INSERT INTO public._migrations VALUES ('fixture.sql');
CREATE TABLE public.orders(id int PRIMARY KEY, marker text NOT NULL);
INSERT INTO public.orders VALUES (1,'archive');
CREATE TABLE public.products(id int PRIMARY KEY);
CREATE TABLE public.audit_logs(id int PRIMARY KEY, action text NOT NULL);
INSERT INTO public.audit_logs VALUES (1,'synthetic.restore');
RESET ROLE;
'@
    Invoke-ShahooRestoreSql $prefix $sql | Out-Null
    # Exercise the actual append-only migration, not an outdated schema without
    # audit_logs that would fail grant restoration before cutover fault injection.
    $auditMigration = [IO.File]::ReadAllText((Join-Path $PSScriptRoot '../../migrations/0025_audit_logs_append_only.sql'))
    Invoke-ShahooRestoreSql $prefix ("SET ROLE shahoo_migrator;`n" + $auditMigration + "`nRESET ROLE;") | Out-Null
    $dump=Join-Path $root 'input.dump'
    Invoke-ShahooPgTool $tools.pg_dump @('-h','127.0.0.1','-p',[string]$Port,'-U',$admin.User,'-d',$prefix,'-Fc','-f',$dump) | Out-Null
    Invoke-ShahooRestoreSql $prefix "UPDATE public.orders SET marker='current';" | Out-Null
    $baseOid=Invoke-ShahooRestoreSql 'postgres' "SELECT oid FROM pg_database WHERE datname=:'target';" @{target=$prefix}
    $bad=Join-Path $root 'corrupt.dump'; [IO.File]::WriteAllText($bad,'synthetic invalid archive')
    $truncated=Join-Path $root 'truncated.dump'
    $bytes=[IO.File]::ReadAllBytes($dump)
    [IO.File]::WriteAllBytes($truncated, $bytes[0..($bytes.Length-101)])
    # Its TOC is readable, but the actual data restore must fail.
    Invoke-ShahooPgTool $tools.pg_restore @('--list',$truncated) | Out-Null
    foreach ($case in @('wrong-target','corrupt','dump','restore','truncated','inventory','disconnect','second-rename','swap','commit-ack','success')) {
        $script:WorkerState='Ready'; $script:ServiceState='Running'; $script:Fault=$case
        $restoreArgs=@{Admin=$admin;App=$app;Owner=$owner;Tools=$tools;DumpFile=$dump;BackupDir=$root;ExpectedDatabase=$prefix;ExpectedHost='127.0.0.1';ExpectedPort=$Port;ExpectedMigrations=@('fixture.sql')}
        if ($case -eq 'wrong-target') { $restoreArgs.ExpectedDatabase='incorrect_target' }
        if ($case -eq 'corrupt') { $restoreArgs.DumpFile=$bad }
        if ($case -eq 'truncated') { $restoreArgs.DumpFile=$truncated }
        if ($case -eq 'inventory') { $restoreArgs.ExpectedMigrations=@('missing.sql') }
        $failed=$false
        try { Invoke-ShahooSafeDbRestore @restoreArgs | Out-Null } catch {
            $failed=$true
            if ($_.Exception.Message -match 'ci_only|postgresql://|SELECT |INSERT |marker=') { throw 'Unsafe diagnostic content' }
        }
        if ($failed -ne ($case -ne 'success')) { throw "Unexpected restore result: $case" }
        $script:Fault=''
        $actualOid=Invoke-ShahooRestoreSql 'postgres' "SELECT oid FROM pg_database WHERE datname=:'target';" @{target=$prefix}
        if ($case -notin @('success','commit-ack') -and $actualOid -ne $baseOid) { throw "Original database OID changed on failure: $case" }
        if ($case -eq 'commit-ack') {
            if ($actualOid -eq $baseOid -or $script:ServiceState -ne 'Stopped' -or $script:WorkerState -ne 'Disabled') { throw 'Acknowledgment loss did not preserve stopped post-COMMIT state' }
            $retained=Invoke-ShahooRestoreSql 'postgres' "SELECT datname FROM pg_database WHERE oid=:'oid'::oid AND NOT datallowconn;" @{oid=$baseOid}
            $closed=Invoke-ShahooRestoreSql 'postgres' "SELECT NOT datallowconn FROM pg_database WHERE oid=:'oid'::oid;" @{oid=$actualOid}
            if ($closed -ne 't' -or $retained -notlike "$prefix`_prior_*") { throw 'Ambiguous committed databases were reopened' }
            # Explicit test-operator recovery after inspecting both actual OIDs.
            # Keep the new database for fixture cleanup; atomically return original.
            $recover=@'
BEGIN;
ALTER DATABASE :"target" RENAME TO :"abandoned";
ALTER DATABASE :"retained" RENAME TO :"target";
COMMIT;
ALTER DATABASE :"target" ALLOW_CONNECTIONS true;
'@
            Invoke-ShahooRestoreSql 'postgres' $recover @{target=$prefix;retained=$retained;abandoned=($prefix+'_ambiguous')} | Out-Null
        } elseif ($case -in @('swap','second-rename')) {
            if ($script:ServiceState -ne 'Stopped' -or $script:WorkerState -ne 'Disabled') { throw 'Ambiguous cutover resumed writers' }
            # Test operator recovery, never a production auto-reopen path.
            Invoke-ShahooRestoreSql 'postgres' 'ALTER DATABASE :"target" ALLOW_CONNECTIONS true;' @{target=$prefix} | Out-Null
        } elseif ($script:ServiceState -ne 'Running' -or $script:WorkerState -ne 'Ready') { throw "Pre-cutover/success state not restored: $case" }
        $marker=Invoke-ShahooRestoreSql $prefix 'SELECT marker FROM public.orders WHERE id=1;'
        if ($marker -cne $(if ($case -eq 'success') {'archive'} else {'current'})) { throw "Unexpected destination contents: $case" }
        if ($case -eq 'success') {
            if ((Invoke-ShahooRestoreSql $prefix 'SELECT count(*) FROM public.audit_logs;') -cne '1') { throw 'Restored audit evidence differs' }
            Invoke-ShahooRestoreSql $prefix "INSERT INTO public.audit_logs VALUES (2,'synthetic.runtime');" -Runtime | Out-Null
            foreach ($statement in @("UPDATE public.audit_logs SET action='forbidden'", 'DELETE FROM public.audit_logs', 'TRUNCATE public.audit_logs')) {
                $denied = $false
                try { Invoke-ShahooRestoreSql $prefix $statement -Runtime | Out-Null } catch { $denied = $true }
                if (-not $denied) { throw 'Restored runtime can mutate audit history' }
            }
            if ($actualOid -eq $baseOid) { throw 'No database swap occurred' }
            $old=Invoke-ShahooRestoreSql 'postgres' "SELECT datname FROM pg_database WHERE oid=:'oid'::oid AND NOT datallowconn;" @{oid=$baseOid}
            if ($old -notlike "$prefix`_prior_*") { throw 'Original not retained and fenced' }
            Invoke-ShahooRestoreSql 'postgres' 'ALTER DATABASE :"target" ALLOW_CONNECTIONS true;' @{target=$old} | Out-Null
            if ((Invoke-ShahooRestoreSql $old 'SELECT marker FROM public.orders WHERE id=1;') -cne 'current') { throw 'Retained database lost original rows' }
        }
        Write-Host "PASS safe restore: $case"
    }
    $snapshots=@(Get-ChildItem -LiteralPath $root -Recurse -Filter 'pre-restore.dump')
    if ($snapshots.Count -ne 8) { throw 'Expected independent protective archives for restore/truncated/inventory/disconnect/three cutover cases/success' }
    # Rehearse the success snapshot independently and verify the pre-restore row.
    $snapshotDb=$prefix+'_snapshot'
    Invoke-ShahooPgTool $tools.createdb @('-h','127.0.0.1','-p',[string]$Port,'-U',$admin.User,$snapshotDb) | Out-Null
    $env:PGPASSWORD=$admin.Password
    Invoke-ShahooPgTool $tools.pg_restore @('-h','127.0.0.1','-p',[string]$Port,'-U',$admin.User,'-d',$snapshotDb,'--exit-on-error',$snapshots[-1].FullName) | Out-Null
    if ((Invoke-ShahooRestoreSql $snapshotDb 'SELECT marker FROM public.orders WHERE id=1;') -cne 'current') { throw 'Protective snapshot row differs' }
    Write-Host 'PASS safe restore: protective snapshot independently restored'
} finally {
    $script:Fault=''
    # Exact random prefix in a disposable fixture only; no live destination input.
    $names=@(Invoke-ShahooRestoreSql 'postgres' "SELECT datname FROM pg_database WHERE left(datname,length(:'prefix'))=:'prefix';" @{prefix=$prefix})
    foreach ($name in $names) {
        Invoke-ShahooRestoreSql 'postgres' "ALTER DATABASE :`"target`" ALLOW_CONNECTIONS false; SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=:'target'; DROP DATABASE :`"target`";" @{target=$name} | Out-Null
    }
    Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
