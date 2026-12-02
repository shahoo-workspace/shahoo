# NSSM stores these values as registry strings. Write them directly so Windows
# PowerShell 5.1 cannot strip the literal quotes around release paths with spaces.
function Get-ShahooServiceReleaseBinding {
    [CmdletBinding()]
    param([string]$Name, [string]$Application, [string]$Directory, [string]$Arguments)
    if ($Name -notmatch '^[A-Za-z][A-Za-z0-9_-]{0,63}$') { throw 'Invalid dedicated service name.' }
    foreach ($path in @($Application, $Directory)) {
        if ($path -notmatch '^[A-Za-z]:[\\/]' -or $path -match '[%"\r\n]') { throw 'Use reviewed absolute local release/binary paths without expansion or control characters.' }
    }
    if ($Arguments -match '[%\r\n]') { throw 'Service arguments must not contain environment expansions or control characters.' }
    return @{ Application=$Application; AppDirectory=$Directory; AppParameters=$Arguments }
}

function Set-ShahooServiceReleaseBinding {
    [CmdletBinding()]
    param([string]$Name, [string]$Application, [string]$Directory, [string]$Arguments)
    $values = Get-ShahooServiceReleaseBinding -Name $Name -Application $Application -Directory $Directory -Arguments $Arguments
    if ((Get-Service -Name $Name -ErrorAction Stop).Status -ne 'Stopped') { throw 'Stop the service before changing release bindings.' }
    $key = "HKLM:\SYSTEM\CurrentControlSet\Services\$Name\Parameters"
    foreach ($property in @('Application','AppDirectory','AppParameters')) {
        New-ItemProperty -Path $key -Name $property -Value $values[$property] -PropertyType ExpandString -Force -ErrorAction Stop | Out-Null
    }
    foreach ($property in $values.Keys) {
        if ((Get-ItemPropertyValue -Path $key -Name $property -ErrorAction Stop) -cne $values[$property]) { throw 'NSSM release binding readback failed; leave the service stopped and inspect configuration.' }
    }
}
