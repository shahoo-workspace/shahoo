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

# Some NSSM builds canonicalize even a supplied service key via its display name.
# Reject ambiguous legacy labels before NSSM sees the name; change labels through
# the exact-key SCM cmdlet, never through NSSM display-name resolution.
function Assert-ShahooServiceDisplayName {
    [CmdletBinding()]
    param([string]$Name, [string]$DisplayName)
    if ([string]::IsNullOrWhiteSpace($DisplayName) -or $DisplayName.Length -gt 256 -or $DisplayName -match '[\r\n]' -or $DisplayName -cne $DisplayName.Trim()) { throw 'Choose a nonempty single-line service display name.' }
    $services = @(Get-Service -ErrorAction Stop)
    $others = @($services | Where-Object { $_.Name -ine $Name })
    $current = $services | Where-Object { $_.Name -ieq $Name }
    if (@($others | Where-Object { $_.DisplayName -ieq $Name }).Count) { throw 'Service key is another service display name; resolve the ambiguity before NSSM.' }
    if (@($others | Where-Object { $_.DisplayName -ieq $DisplayName -or $_.Name -ieq $DisplayName }).Count) { throw 'Service display name belongs to another service; choose a unique label.' }
    if ($current -and @($others | Where-Object { $_.DisplayName -ieq $current.DisplayName -or $_.Name -ieq $current.DisplayName }).Count) { throw 'Existing service display name is ambiguous; use a separately reviewed exact-key SCM repair before NSSM.' }
}
