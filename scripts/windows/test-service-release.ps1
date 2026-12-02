# Portable, synthetic registry/service-boundary tests; no host settings touched.
$ErrorActionPreference='Stop'
. "$PSScriptRoot/service-release.ps1"
$script:State='Stopped'; $script:Registry=@{}; $script:Fault=''
function Get-Service { [CmdletBinding()]param($Name) if ($Name) { return [pscustomobject]@{Status=$script:State} }; return $script:Services }
function New-ItemProperty {
    [CmdletBinding()]param($Path,$Name,$Value,$PropertyType,[switch]$Force)
    if ($PropertyType -ne 'ExpandString') { throw 'Unexpected registry type' }
    if ($script:Fault -eq 'write' -and $Name -eq 'AppDirectory') { throw 'Synthetic second-field write failure' }
    $script:Registry[$Name]=$Value
}
function Get-ItemPropertyValue {
    [CmdletBinding()]param($Path,$Name)
    if ($script:Fault -eq 'readback') { return 'incorrect binding' }
    return $script:Registry[$Name]
}
$binding=@{Name='ShahooReleaseFixture';Application='C:\reviewed tools\node.exe';Directory='C:\releases\release B';Arguments='"C:\releases\release B\.output\server\index.mjs"'}
foreach ($case in @('success','running','write','readback','relative','expansion','newline')) {
    $script:Registry=@{}; $script:State='Stopped'; $script:Fault=$case
    $inputBinding=$binding.Clone()
    if ($case -eq 'running') { $script:State='Running' }
    if ($case -eq 'relative') { $inputBinding.Directory='relative\release' }
    if ($case -eq 'expansion') { $inputBinding.Application='C:\%TEMP%\node.exe' }
    if ($case -eq 'newline') { $inputBinding.Arguments="first`nsecond" }
    $failed=$false
    try { Set-ShahooServiceReleaseBinding @inputBinding } catch { $failed=$true }
    if ($failed -ne ($case -ne 'success')) { throw "Unexpected release result: $case" }
    if ($case -eq 'success' -and ($script:Registry.AppParameters -cne $binding.Arguments -or $script:Registry.Application -cne $binding.Application -or $script:Registry.AppDirectory -cne $binding.Directory)) { throw 'Binding/quote mismatch' }
    if ($case -in @('running','relative','expansion','newline') -and $script:Registry.Count) { throw 'Invalid state mutated configuration' }
    if ($case -eq 'write' -and (-not $script:Registry.Application -or $script:Registry.ContainsKey('AppParameters'))) { throw 'Expected partial-write fixture state' }
    if ($case -in @('write','readback') -and $script:State -ne 'Stopped') { throw 'Failed configuration resumed service' }
    Write-Host "PASS release binding boundary: $case"
}

foreach ($case in @('unique','desired-label-collision','existing-label-collision','key-label-collision','invalid-label')) {
    $display='SHAHOO fixture (ShahooReleaseFixture)'
    $script:Services=@([pscustomobject]@{Name='ShahooStore';DisplayName='SHAHOO eCommerce Store Service'},[pscustomobject]@{Name='ShahooReleaseFixture';DisplayName='old unique label'})
    if ($case -eq 'desired-label-collision') { $display='SHAHOO eCommerce Store Service' }
    if ($case -eq 'key-label-collision') { $script:Services[0].DisplayName='ShahooReleaseFixture' }
    if ($case -eq 'existing-label-collision') { $script:Services[1].DisplayName='SHAHOO eCommerce Store Service' }
    if ($case -eq 'invalid-label') { $display="bad`nlabel" }
    $failed=$false
    try { Assert-ShahooServiceDisplayName -Name 'ShahooReleaseFixture' -DisplayName $display } catch { $failed=$true }
    if ($failed -ne ($case -ne 'unique')) { throw "Unexpected display-name guard: $case" }
    Write-Host "PASS release name isolation: $case"
}
