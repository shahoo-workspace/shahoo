# Deterministic contract tests for the CI evidence classifier, no Windows APIs/data.
$ErrorActionPreference = "Stop"
. "$PSScriptRoot\test-identities.ps1"
$prefix = "[2026-12-02 00:00:00]"
$ready = "$prefix [OK] Application readiness endpoint responded with HTTP 200."
$disk = "$prefix [ALERT] Disk C free space is low: 14.1%."
Assert-ShahooMonitorEvidence @($ready, "$prefix [SUCCESS] All configured Windows host checks passed.") 0
Assert-ShahooMonitorEvidence @($ready, $disk) 1
$cases = @(
    @{ Lines=@($ready, "$prefix [ALERT] No verified database backup newer than 26 hours."); Code=1 },
    @{ Lines=@($ready, $disk, "No media backup newer than 26 hours."); Code=1 },
    @{ Lines=@($ready, "$prefix [ALERT] Disk C free space is low: 15.1%."); Code=1 },
    @{ Lines=@($disk); Code=1 },
    @{ Lines=@($ready, $disk); Code=0 },
    @{ Lines=@($ready); Code=0 }
)
foreach ($case in $cases) {
    $rejected = $false
    try { Assert-ShahooMonitorEvidence $case.Lines $case.Code } catch { $rejected=$true }
    if (-not $rejected) { throw "Monitor evidence negative control was incorrectly accepted." }
}
Write-Host "PASS: 8 monitor evidence cases (healthy/low-disk accepted, missing backup/readiness/multiline/wrong threshold/exit/success rejected)."
