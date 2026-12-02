# Identity/ACL helpers are invoked only by explicit elevated host setup.
function Get-ShahooTaskSid([string]$Name) {
    if ($Name -notin @("ShahooWorker", "ShahooDbBackup", "ShahooMediaBackup", "ShahooMonitor")) { throw "Unknown SHAHOO task identity." }
    $user = Get-LocalUser -Name $Name -ErrorAction Stop
    if (-not $user.Enabled -or $user.Description -ne "SHAHOO dedicated batch identity") { throw "Task account must be provisioned by prepare-identities.ps1." }
    foreach ($group in Get-LocalGroup) {
        $members = @(Get-LocalGroupMember -Group $group.Name -ErrorAction Stop)
        if (@($members | Where-Object { $_.SID -eq $user.SID }).Count -and $group.SID.Value -ne "S-1-5-32-545") {
            throw "Task account has unexpected local group membership."
        }
    }
    return $user.SID
}

function Get-ShahooServiceSid([string]$Name) {
    if ($Name -notmatch '^[A-Za-z][A-Za-z0-9_-]{0,63}$') { throw "Invalid dedicated service name." }
    $result = & sc.exe showsid $Name
    if ($LASTEXITCODE -ne 0) { throw "Cannot resolve virtual service SID." }
    $match = [regex]::Match(($result -join " "), 'S-1-5-80-(?:[0-9]+-){4}[0-9]+')
    if (-not $match.Success) { throw "Cannot resolve virtual service SID." }
    return [Security.Principal.SecurityIdentifier]::new($match.Value)
}

function Set-ShahooPrivateAcl([string]$Path, [hashtable]$Readers = @{}, [switch]$Directory) {
    if ((Get-Item -LiteralPath $Path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Refusing an ACL operation on a reparse point." }
    $acl = if ($Directory) { [Security.AccessControl.DirectorySecurity]::new() } else { [Security.AccessControl.FileSecurity]::new() }
    $acl.SetOwner([Security.Principal.SecurityIdentifier]::new("S-1-5-32-544"))
    $acl.SetAccessRuleProtection($true, $false)
    $grants = @{ "S-1-5-18" = "FullControl"; "S-1-5-32-544" = "FullControl" }
    foreach ($sid in $Readers.Keys) { $grants[$sid] = $Readers[$sid] }
    foreach ($sid in $grants.Keys) {
        $identity = [Security.Principal.SecurityIdentifier]::new($sid)
        if ($Directory) {
            $rule = [Security.AccessControl.FileSystemAccessRule]::new($identity, $grants[$sid], "ContainerInherit,ObjectInherit", "None", "Allow")
        } else { $rule = [Security.AccessControl.FileSystemAccessRule]::new($identity, $grants[$sid], "Allow") }
        $acl.AddAccessRule($rule)
    }
    Set-Acl -LiteralPath $Path -AclObject $acl
}

function Protect-ShahooServiceRegistry([string]$Name) {
    $sid = Get-ShahooServiceSid $Name
    $path = "HKLM:\SYSTEM\CurrentControlSet\Services\$Name\Parameters"
    $acl = [Security.AccessControl.RegistrySecurity]::new()
    $acl.SetOwner([Security.Principal.SecurityIdentifier]::new("S-1-5-32-544"))
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($id in @("S-1-5-18", "S-1-5-32-544", $sid.Value)) {
        $rights = if ($id -eq $sid.Value) { "ReadKey" } else { "FullControl" }
        $acl.AddAccessRule([Security.AccessControl.RegistryAccessRule]::new([Security.Principal.SecurityIdentifier]::new($id), $rights, "ContainerInherit", "None", "Allow"))
    }
    Set-Acl -LiteralPath $path -AclObject $acl
}

function Assert-ShahooPlainTree([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Refusing a reparse point in the release/data tree." }
    if ($item.PSIsContainer) { foreach ($child in Get-ChildItem -LiteralPath $Path -Force) { Assert-ShahooPlainTree $child.FullName } }
}
