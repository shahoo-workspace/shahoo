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

function Initialize-ShahooLogonRights {
    if ("Shahoo.LogonRights" -as [type]) { return }
    Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.Principal;
namespace Shahoo {
    public static class LogonRights {
        [StructLayout(LayoutKind.Sequential)] struct Attributes {
            public uint Length; public IntPtr Root, Name; public uint Flags;
            public IntPtr Descriptor, Quality;
        }
        [StructLayout(LayoutKind.Sequential)] struct UnicodeString {
            public ushort Length, MaximumLength; public IntPtr Buffer;
        }
        [DllImport("advapi32.dll")] static extern uint LsaOpenPolicy(IntPtr system, ref Attributes attributes, uint access, out IntPtr handle);
        [DllImport("advapi32.dll")] static extern uint LsaAddAccountRights(IntPtr handle, byte[] sid, UnicodeString[] rights, uint count);
        [DllImport("advapi32.dll")] static extern uint LsaRemoveAccountRights(IntPtr handle, byte[] sid, [MarshalAs(UnmanagedType.U1)] bool all, IntPtr rights, uint count);
        [DllImport("advapi32.dll")] static extern uint LsaClose(IntPtr handle);
        [DllImport("advapi32.dll")] static extern uint LsaNtStatusToWinError(uint status);
        static void Check(uint status) { if (status != 0) throw new Win32Exception((int)LsaNtStatusToWinError(status)); }
        static void Apply(string value, bool remove) {
            var sid = new SecurityIdentifier(value);
            var bytes = new byte[sid.BinaryLength]; sid.GetBinaryForm(bytes, 0);
            var attributes = new Attributes { Length = (uint)Marshal.SizeOf(typeof(Attributes)) };
            IntPtr policy;
            Check(LsaOpenPolicy(IntPtr.Zero, ref attributes, 0x810, out policy));
            try {
                if (remove) { var status = LsaRemoveAccountRights(policy, bytes, true, IntPtr.Zero, 0); if (status != 0xC0000034) Check(status); return; }
                // Add only to this dedicated account; never replace group/domain policy.
                foreach (var name in new[] { "SeBatchLogonRight", "SeDenyInteractiveLogonRight", "SeDenyRemoteInteractiveLogonRight", "SeDenyNetworkLogonRight" }) {
                    var right = new UnicodeString { Buffer = Marshal.StringToHGlobalUni(name), Length = (ushort)(name.Length * 2), MaximumLength = (ushort)((name.Length + 1) * 2) };
                    try { Check(LsaAddAccountRights(policy, bytes, new[] { right }, 1)); }
                    finally { Marshal.FreeHGlobal(right.Buffer); }
                }
            } finally { LsaClose(policy); }
        }
        public static void Grant(string sid) { Apply(sid, false); }
        public static void Remove(string sid) { Apply(sid, true); }
    }
}
'@
}

function Grant-ShahooBatchLogon([string]$Name) {
    $sid = Get-ShahooTaskSid $Name
    Initialize-ShahooLogonRights
    [Shahoo.LogonRights]::Grant($sid.Value)
}

# Microsoft requires authentication when an administrator registers another user's
# S4U task. The scheduler does not retain the password; DPAPI protects re-registration.
function Register-ShahooLimitedTask {
    param([string]$TaskName, $Action, $Trigger, $Settings, [string]$Account, [string]$Description = "SHAHOO limited scheduled task")
    if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw "Register tasks from the provisioning administrator session." }
    $sid = Get-ShahooTaskSid $Account
    $project = (Resolve-Path "$PSScriptRoot\..\..").Path
    $values = Read-ShahooProtectedEnv (Join-Path $project ".env.tasks")
    if (-not $values[$Account]) { throw "Missing protected task registration credential." }
    $secure = ConvertTo-SecureString $values[$Account]
    $name = "$env:COMPUTERNAME\$Account"
    $scheduler = New-Object -ComObject "Schedule.Service"
    $scheduler.Connect()
    $definition = $scheduler.NewTask(0)
    $definition.RegistrationInfo.Description = $Description
    $definition.Principal.UserId = $name
    $definition.Principal.LogonType = 2 # S4U; no password retained by Task Scheduler.
    $definition.Principal.RunLevel = 0 # LeastPrivilege, never Highest.
    $exec = $definition.Actions.Create(0)
    $exec.Path = $Action.Execute
    $exec.Arguments = $Action.Arguments
    $exec.WorkingDirectory = $project
    if ($Trigger) {
        $type = switch ($Trigger.CimClass.CimClassName) {
            "MSFT_TaskTimeTrigger" { 1 }
            "MSFT_TaskDailyTrigger" { 2 }
            default { throw "Unsupported SHAHOO schedule; registration refused." }
        }
        $registeredTrigger = $definition.Triggers.Create($type)
        $registeredTrigger.StartBoundary = $Trigger.StartBoundary
        $registeredTrigger.Enabled = $true
        if ($type -eq 2) { $registeredTrigger.DaysInterval = $Trigger.DaysInterval }
        if ($Trigger.Repetition.Interval) { $registeredTrigger.Repetition.Interval = $Trigger.Repetition.Interval }
        if ($Trigger.Repetition.Duration) { $registeredTrigger.Repetition.Duration = $Trigger.Repetition.Duration }
    }
    $definition.Settings.MultipleInstances = 2 # IgnoreNew.
    if ($Settings) {
        $definition.Settings.ExecutionTimeLimit = $Settings.ExecutionTimeLimit
        $definition.Settings.StartWhenAvailable = $Settings.StartWhenAvailable
    }
    $plain = $null
    try {
        $plain = [PSCredential]::new($name, $secure).GetNetworkCredential().Password
        $null = $scheduler.GetFolder("\").RegisterTaskDefinition($TaskName, $definition, 6, $name, $plain, 2, $null)
    } catch {
        $cause = $_.Exception
        while ($cause.InnerException) { $cause = $cause.InnerException }
        throw ("Dedicated S4U registration failed (HRESULT 0x{0:X8}); verify provisioning identity, credentials and policy. No privileged fallback." -f $cause.HResult)
    }
    finally { $plain = $null; $secure.Dispose() }
    $principal = (Get-ScheduledTask -TaskName $TaskName).Principal
    $actual = if ($principal.UserId -like "S-1-*") { $principal.UserId } else { ([Security.Principal.NTAccount]::new($principal.UserId)).Translate([Security.Principal.SecurityIdentifier]).Value }
    if ($actual -ne $sid.Value -or $principal.LogonType -ne "S4U" -or $principal.RunLevel -ne "Limited") { throw "Registered task does not match the limited identity/logon policy." }
}
