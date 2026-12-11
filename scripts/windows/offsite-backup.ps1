# Off-site, encrypted copy of the newest database dump and media archive (T14).
# Windows twin of scripts/linux/offsite-backup.sh; see that file and
# docs/BACKUP_RESTORE_RUNBOOK.md section 4 for the key and storage rules.
# Requires age.exe and rclone.exe (paths below). NOT YET RUN ON A REAL WINDOWS HOST.
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Recipient,           # age public key: age1...
    [string]$Remote = "",                                        # rclone remote:bucket/path; blank = encrypt only
    [string]$DbBackupDir = "C:\shahoo-backups\database",
    [string]$MediaBackupDir = "C:\shahoo-backups\media",
    [string]$StagingDir = "C:\shahoo-backups\offsite",
    [int]$StagingKeepDays = 7,
    [string]$AgeExe = "C:\Program Files\age\age.exe",
    [string]$RcloneExe = "C:\Program Files\rclone\rclone.exe"
)
$ErrorActionPreference = "Stop"
if ($Recipient -notmatch '^age1[0-9a-z]{58}$') { throw "Recipient must be an age public key (age1...)." }
if ($StagingKeepDays -lt 1) { throw "StagingKeepDays must be at least 1." }
if (-not (Test-Path -LiteralPath $AgeExe)) { throw "age.exe not found: $AgeExe" }
if ($Remote) {
    if ($Remote -notmatch '^[A-Za-z0-9_-]+:[A-Za-z0-9._/-]*$') { throw "Remote must look like remote:bucket/path." }
    if (-not (Test-Path -LiteralPath $RcloneExe)) { throw "rclone.exe not found: $RcloneExe" }
}

function Get-Newest([string]$Dir, [string]$Filter) {
    if (-not (Test-Path -LiteralPath $Dir)) { return $null }
    Get-ChildItem -LiteralPath $Dir -Filter $Filter -File | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
}
$db = Get-Newest $DbBackupDir "shahoo_backup_*.dump"
$media = Get-Newest $MediaBackupDir "shahoo_media_*.zip"
if (-not $db) { throw "No database backup found in $DbBackupDir." }
if ($db.LastWriteTimeUtc -lt (Get-Date).ToUniversalTime().AddHours(-26)) { throw "Newest database backup is older than 26 h: $($db.FullName)" }

New-Item -ItemType Directory -Path $StagingDir -Force | Out-Null
$uploaded = @()
foreach ($source in @($db, $media) | Where-Object { $_ }) {
    if ($source.Length -le 0) { throw "Backup is empty: $($source.FullName)" }
    $target = Join-Path $StagingDir ($source.Name + ".age")
    if ($Remote -and (Test-Path -LiteralPath "$target.sent")) { Write-Host "Already off-site: $($source.Name).age"; continue }
    $temp = "$target.tmp"
    try {
        & $AgeExe -r $Recipient -o $temp $source.FullName
        if ($LASTEXITCODE -ne 0) { throw "age failed for $($source.Name)." }
        $stream = [System.IO.File]::OpenRead($temp)
        try { $buffer = New-Object byte[] 21; $read = $stream.Read($buffer, 0, 21) } finally { $stream.Dispose() }
        $header = [System.Text.Encoding]::ASCII.GetString($buffer, 0, $read)
        if (-not $header.StartsWith("age-encryption.org/v1")) { throw "Encrypted file has no age header: $temp" }
        Move-Item -LiteralPath $temp -Destination $target -Force
    } finally {
        if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Force }
    }
    $hash = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant()
    Set-Content -LiteralPath "$target.sha256" -Value "$hash  $(Split-Path -Leaf $target)" -Encoding ascii
    if ($Remote) {
        $dest = "$Remote/" + (Get-Date -Format "yyyy/MM")
        foreach ($file in @($target, "$target.sha256")) {
            & $RcloneExe copy --immutable --no-traverse $file "$dest/"
            if ($LASTEXITCODE -ne 0) { throw "rclone upload failed for $file." }
        }
        $sizeJson = & $RcloneExe size --json "$dest/$(Split-Path -Leaf $target)" | ConvertFrom-Json
        if ([int64]$sizeJson.bytes -ne (Get-Item -LiteralPath $target).Length) { throw "Uploaded size mismatch for $(Split-Path -Leaf $target)." }
        New-Item -ItemType File -Path "$target.sent" -Force | Out-Null
        $uploaded += "$dest/$(Split-Path -Leaf $target)"
    }
}

$cutoff = (Get-Date).AddDays(-$StagingKeepDays)
Get-ChildItem -LiteralPath $StagingDir -File | Where-Object { $_.Name -match '\.age(\.sha256|\.sent)?$' -and $_.LastWriteTime -lt $cutoff } | Remove-Item -Force
if ($Remote) {
    Set-Content -LiteralPath (Join-Path $StagingDir "last-offsite-ok") -Value ((Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")) -Encoding ascii
    foreach ($item in $uploaded) { Write-Host "Off-site copy verified: $item" }
} else {
    Write-Warning "Remote is blank: encrypted copies are only in $StagingDir (NOT off-site yet)."
}
