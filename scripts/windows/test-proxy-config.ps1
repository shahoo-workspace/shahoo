# Read-only source contract. Parses XML; does not install or activate IIS/ARR.
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
[xml]$config = Get-Content -LiteralPath (Join-Path $repoRoot 'web.config') -Raw
$rules = @($config.SelectNodes('/configuration/system.webServer/rewrite/rules/rule'))
if ($rules.Count -ne 2) { throw 'Expected TLS and non-TLS proxy branches.' }
$conditions = @($rules[0].SelectNodes('conditions/add'))
if ($conditions.Count -ne 1 -or $conditions[0].GetAttribute('input') -cne '{HTTPS}' -or $conditions[0].GetAttribute('pattern') -cne '^ON$' -or $conditions[0].GetAttribute('ignoreCase') -cne 'true') { throw 'TLS proxy branch must use IIS connection HTTPS state.' }
if (@($rules[1].SelectNodes('conditions')).Count -ne 0) { throw 'HTTP fallback must cover every remaining request.' }
for ($index = 0; $index -lt $rules.Count; $index++) {
    $rule = $rules[$index]
    if ($rule.GetAttribute('stopProcessing') -cne 'true') { throw 'Proxy branch must stop rewriting.' }
    if ($rule.SelectSingleNode('action').GetAttribute('url') -cne 'http://127.0.0.1:3000/{R:1}') { throw 'Proxy upstream must remain loopback.' }
    $variables = @($rule.SelectNodes('serverVariables/set'))
    if ($variables.Count -ne 4) { throw 'Unexpected forwarding variable contract.' }
    $values = @{}
    foreach ($variable in $variables) {
        if ($variable.GetAttribute('replace') -cne 'true') { throw 'Forwarding values must replace client input.' }
        $values[$variable.GetAttribute('name')] = $variable.GetAttribute('value')
    }
    $scheme = if ($index -eq 0) { 'https' } else { 'http' }
    if ($values['HTTP_X_FORWARDED_FOR'] -cne '{REMOTE_ADDR}' -or $values['HTTP_X_REAL_IP'] -cne '{REMOTE_ADDR}' -or $values['HTTP_X_FORWARDED_PROTO'] -cne $scheme -or $values['HTTP_FORWARDED'] -cne '') { throw 'Unsafe forwarding source.' }
}
Write-Output 'PASS: IIS source XML contract; actual IIS/ARR runtime remains unverified.'
