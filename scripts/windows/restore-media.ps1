[CmdletBinding()]
param(
    [string]$ArchiveFile,
    [string]$BackupDir = "C:\shahoo-backups\media",
    [string]$EnvFile = ".env",
    [switch]$Force
)
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectRoot = (Resolve-Path (Join-Path $ScriptDir "..\..")).Path
$envPath = Join-Path $ProjectRoot $EnvFile
. (Join-Path $ScriptDir "runtime-env.ps1")
. (Join-Path $ScriptDir "identity.ps1")
$runtime = Read-ShahooRuntimeEnv $envPath
$mediaPath = Get-ShahooLocalMediaPath $runtime

if (-not $ArchiveFile) {
    $latest = Get-ChildItem -Path $BackupDir -Filter "shahoo_media_*.zip" -ErrorAction SilentlyContinue |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($latest) { $ArchiveFile = $latest.FullName }
}
if (-not $ArchiveFile -or -not (Test-Path $ArchiveFile)) { throw "A valid media archive is required." }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path $ArchiveFile))
$hasEntries = $false
try {
    $hasEntries = $zip.Entries.Count -gt 0
    foreach ($entry in $zip.Entries) {
        $name = $entry.FullName.Replace("\", "/")
        $unixMode = ($entry.ExternalAttributes -shr 16) -band 0xFFFF
        $fileType = $unixMode -band 0xF000
        if ($fileType -ne 0 -and $fileType -ne 0x8000 -and $fileType -ne 0x4000) {
            throw "Unsafe archive file type (link or special file): $($entry.FullName)"
        }
        if (($entry.ExternalAttributes -band 0x400) -ne 0) {
            throw "Unsafe archive reparse point: $($entry.FullName)"
        }
        if ($name.StartsWith("/") -or $name -match '(^|/)\.\.(/|$)' -or $name -match '^[A-Za-z]:' -or $name.Contains(":")) {
            throw "Unsafe path in media archive: $($entry.FullName)"
        }
    }
}
finally { $zip.Dispose() }

Write-Host "WARNING: files under '$mediaPath' may be overwritten." -ForegroundColor Yellow
if (-not $Force) {
    $confirm = Read-Host "Type RESTORE to continue"
    if ($confirm -cne "RESTORE") { Write-Host "Restore cancelled."; exit 0 }
}

$service = Get-Service -Name "ShahooStore" -ErrorAction SilentlyContinue
$serviceWasRunning = $service -and $service.Status -eq "Running"
if ($serviceWasRunning) { Stop-Service -Name "ShahooStore" -Force }
# Retain the prepared destination ACL; extracted files must inherit it.
Assert-ShahooPlainTree $mediaPath
$mediaAcl = Get-Acl -LiteralPath $mediaPath
if (-not $mediaAcl.AreAccessRulesProtected) { throw "Prepare a protected local-media directory before restore." }
if (Test-Path $mediaPath) {
    $previous = "$mediaPath.pre-restore-$([guid]::NewGuid())"
    Move-Item -Path $mediaPath -Destination $previous
    # The retained snapshot must not remain writable by the application.
    Set-ShahooPrivateAcl $previous -Directory
    foreach ($child in Get-ChildItem -LiteralPath $previous -Force) {
        & icacls.exe $child.FullName /reset /T /Q | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "Retained media snapshot ACL reset failed; keep service stopped." }
    }
}
New-Item -ItemType Directory -Path $mediaPath -Force | Out-Null
Set-Acl -LiteralPath $mediaPath -AclObject $mediaAcl
if ($hasEntries) { Expand-Archive -Path $ArchiveFile -DestinationPath $mediaPath -Force }
if ($serviceWasRunning) { Start-Service -Name "ShahooStore" }
Write-Host "Media restore command completed. Validate file references and permissions." -ForegroundColor Green
Write-Host "Run the post-restore checks in docs/BACKUP_RESTORE_RUNBOOK.md (section 6)."
