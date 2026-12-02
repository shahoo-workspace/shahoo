[CmdletBinding()]
param([string]$EnvFile = ".env.admin")
$ErrorActionPreference = "Stop"
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) { throw "Run from an elevated administrator PowerShell session." }
$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
$path = Join-Path $ProjectRoot $EnvFile
if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "Configure the separate administrator environment file first." }
if ((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Administrator environment file must not be a reparse point." }
$admins = [Security.Principal.SecurityIdentifier]::new("S-1-5-32-544")
$system = [Security.Principal.SecurityIdentifier]::new("S-1-5-18")
$acl = [Security.AccessControl.FileSecurity]::new()
$acl.SetOwner($admins)
$acl.SetAccessRuleProtection($true, $false)
foreach ($identity in @($admins, $system)) {
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($identity, [Security.AccessControl.FileSystemRights]::FullControl, [Security.AccessControl.AccessControlType]::Allow))
}
Set-Acl -LiteralPath $path -AclObject $acl
. (Join-Path $PSScriptRoot "runtime-env.ps1")
$null = Read-ShahooProtectedEnv $path
Write-Host "Protected operator environment ACL verified for SYSTEM and Administrators only."
