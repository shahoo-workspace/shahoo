# GitHub-hosted disposable Windows only. Real NSSM/virtual accounts and loopback
# HTTP fixtures; no database, DNS, ACME, provider or owner-host operations.
$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:NODE_ENV -ne 'test' -or -not $env:RUNNER_TEMP) { throw 'Disposable Windows CI context required.' }
& "$PSScriptRoot/test-service-release.ps1"
. "$PSScriptRoot/identity.ps1"
$token=[guid]::NewGuid().ToString('N').Substring(0,12)
$appName="ShahooRelease$token"; $proxyName="ShahooProxy$token"
foreach ($name in @($appName,$proxyName)) { if (Get-Service $name -ErrorAction SilentlyContinue) { throw 'Fresh service identities required.' } }
$root=Join-Path $env:RUNNER_TEMP "shahoo-release-$token"
New-Item -ItemType Directory -Path $root -ErrorAction Stop | Out-Null
$appSid=(Get-ShahooServiceSid $appName).Value; $proxySid=(Get-ShahooServiceSid $proxyName).Value
$readers=@{}; $readers[$appSid]='ReadAndExecute'; $readers[$proxySid]='ReadAndExecute'
Set-ShahooPrivateAcl $root $readers -Directory
function Get-LoopbackFixturePort {
    $listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
    $listener.Start()
    try { return $listener.LocalEndpoint.Port } finally { $listener.Stop() }
}
$appPort=Get-LoopbackFixturePort; $proxyPort=Get-LoopbackFixturePort
while ($proxyPort -eq $appPort) { $proxyPort=Get-LoopbackFixturePort }
$caddy=(Get-Command caddy.exe -ErrorAction Stop).Source
$nssm=(Get-Command nssm.exe -ErrorAction Stop).Source
function New-ReleaseFixture([string]$Label,[bool]$Healthy=$true) {
    $dir=Join-Path $root "release $Label"
    foreach ($sub in @('scripts/windows','.output/server','logs/app','logs/caddy','tools')) { New-Item -ItemType Directory -Path (Join-Path $dir $sub) -Force | Out-Null }
    foreach ($file in @('install-service.ps1','install-caddy-service.ps1','identity.ps1','runtime-env.ps1','service-release.ps1')) { Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination (Join-Path $dir 'scripts/windows') }
    Copy-Item -LiteralPath $caddy -Destination (Join-Path $dir 'tools/caddy.exe')
    $status=if ($Healthy) {200} else {503}
    @"
import http from 'node:http';
http.createServer((request,response)=>{
  response.writeHead($status, {'Content-Type':'text/plain'});
  response.end('release-$Label');
}).listen(Number(process.env.PORT), '127.0.0.1');
"@ | Set-Content -Encoding ascii (Join-Path $dir '.output/server/index.mjs')
    @("DATABASE_URL=postgresql://synthetic:fixture_only@127.0.0.1:1/unused",'APP_DOMAIN=localhost') | Set-Content -Encoding ascii (Join-Path $dir '.env')
    @"
{
    admin off
    auto_https off
}
http://127.0.0.1:$proxyPort {
    bind 127.0.0.1
    respond "proxy-$Label" 200
}
"@ | Set-Content -Encoding ascii (Join-Path $dir 'Caddyfile.windows')
    Set-ShahooPrivateAcl (Join-Path $dir '.env') @{$appSid='Read'}
    Set-ShahooPrivateAcl (Join-Path $dir 'logs/app') @{$appSid='Modify'} -Directory
    Set-ShahooPrivateAcl (Join-Path $dir 'logs/caddy') @{$proxySid='Modify'} -Directory
    # Root protection is the same prerequisite the real installers require.
    Set-ShahooPrivateAcl $dir $readers -Directory
    return $dir
}
function Assert-Response([int]$Port,[string]$Marker,[int]$Status=200) {
    for ($attempt=0;$attempt -lt 40;$attempt++) {
        $output=& curl.exe --noproxy '*' -s --max-time 2 -w '|%{http_code}' "http://127.0.0.1:$Port/" 2>$null
        if ($LASTEXITCODE -eq 0 -and $output -ceq "$Marker|$Status") { return }
        Start-Sleep -Milliseconds 250
    }
    throw 'Release fixture HTTP identity/readiness mismatch.'
}
function Install-AppFixture([string]$Directory) {
    & (Join-Path $Directory 'scripts/windows/install-service.ps1') -ServiceName $appName -NssmPath $nssm -Port $appPort
}
function Install-ProxyFixture([string]$Directory,[switch]$Force) {
    & (Join-Path $Directory 'scripts/windows/install-caddy-service.ps1') -ServiceName $proxyName -NssmPath $nssm -CaddyPath (Join-Path $Directory 'tools/caddy.exe') -Force:$Force
}
function Assert-Binding([string]$Name,[string]$Directory,[string]$Application,[string]$Arguments) {
    $key="HKLM:\SYSTEM\CurrentControlSet\Services\$Name\Parameters"
    foreach ($pair in @(@('Application',$Application),@('AppDirectory',$Directory),@('AppParameters',$Arguments))) {
        if ((Get-ItemPropertyValue $key -Name $pair[0]) -cne $pair[1]) { throw 'Persisted release binding differs.' }
    }
    $service=Get-CimInstance Win32_Service -Filter "Name='$Name'"
    if ($service.StartName -ine "NT SERVICE\$Name") { throw 'Release change lost virtual account identity.' }
}
$mainBinding=@{}
$mainKey='HKLM:\SYSTEM\CurrentControlSet\Services\ShahooStore\Parameters'
foreach ($field in @('Application','AppDirectory','AppParameters')) { $mainBinding[$field]=Get-ItemPropertyValue $mainKey -Name $field }
try {
    $a=New-ReleaseFixture 'A'; $b=New-ReleaseFixture 'B'; $bad=New-ReleaseFixture 'unhealthy' $false
    Install-AppFixture $a; Assert-Response $appPort 'release-A'
    Install-ProxyFixture $a; Assert-Response $proxyPort 'proxy-A'
    Write-Host 'PASS native release: initial A app/proxy with spaced paths'
    Install-AppFixture $b; Assert-Response $appPort 'release-B'
    Install-ProxyFixture $b -Force; Assert-Response $proxyPort 'proxy-B'
    Assert-Binding $appName $b (Get-Command node.exe).Source "`"$(Join-Path $b '.output/server/index.mjs')`""
    Assert-Binding $proxyName $b (Join-Path $b 'tools/caddy.exe') "run --config `"$(Join-Path $b 'Caddyfile.windows')`" --adapter caddyfile"
    Write-Host 'PASS native release: running A to B rebinds executable/directory/quoted arguments'
    # Invalid candidate proxy configuration must reject before touching the B service.
    $invalidConfig=(Get-Content -Raw (Join-Path $bad 'Caddyfile.windows')).Replace('    auto_https off', "    auto_https off`n    shahoo_fixture_invalid_option true")
    $invalidConfig | Set-Content -Encoding ascii (Join-Path $bad 'Caddyfile.windows')
    $rejected=$false
    try { Install-ProxyFixture $bad -Force } catch { $rejected=$true }
    if (-not $rejected -or (Get-Service $proxyName).Status -ne 'Running') { throw 'Invalid proxy candidate interrupted the accepted service.' }
    Assert-Response $proxyPort 'proxy-B'
    Assert-Binding $proxyName $b (Join-Path $b 'tools/caddy.exe') "run --config `"$(Join-Path $b 'Caddyfile.windows')`" --adapter caddyfile"
    Write-Host 'PASS native release: invalid proxy leaves accepted B running'
    Install-AppFixture $bad; Assert-Response $appPort 'release-unhealthy' 503
    # Explicit fixture-operator rollback; the installer does not invent schema
    # compatibility, apply migrations or automatically switch on a health failure.
    Install-AppFixture $a; Assert-Response $appPort 'release-A'
    Install-ProxyFixture $a -Force; Assert-Response $proxyPort 'proxy-A'
    Assert-Binding $appName $a (Get-Command node.exe).Source "`"$(Join-Path $a '.output/server/index.mjs')`""
    Assert-Binding $proxyName $a (Join-Path $a 'tools/caddy.exe') "run --config `"$(Join-Path $a 'Caddyfile.windows')`" --adapter caddyfile"
    Write-Host 'PASS native release: unhealthy candidate detected and explicit code rollback returns A'
    foreach ($field in $mainBinding.Keys) {
        if ((Get-ItemPropertyValue $mainKey -Name $field) -cne $mainBinding[$field]) { throw 'Release fixture changed another service binding.' }
    }
    Write-Host 'PASS native release: original application bindings unchanged'

} finally {
    $cleanupFailed=$false
    foreach ($name in @($appName,$proxyName)) {
        try {
            $service=Get-Service $name -ErrorAction SilentlyContinue
            if ($service) {
                Stop-Service $name -Force -ErrorAction Stop
                $service.WaitForStatus('Stopped',[TimeSpan]::FromSeconds(30))
                & $nssm remove $name confirm | Out-Null
                if ($LASTEXITCODE) { throw 'Service removal failed' }
            }
        } catch { $cleanupFailed=$true }
    }
    try { Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction Stop } catch { $cleanupFailed=$true }
    if ($cleanupFailed) { throw 'Disposable release fixture cleanup failed.' }
}
