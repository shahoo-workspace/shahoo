# Read-only source contract. Parses XML; does not install or activate IIS/ARR.
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
[xml]$config = Get-Content -LiteralPath (Join-Path $repoRoot 'web.config') -Raw
$rules = @($config.SelectNodes('/configuration/system.webServer/rewrite/rules/rule'))
if ($rules.Count -ne 2) { throw 'Expected a TLS proxy rule and an HTTP redirect rule.' }
$proxy = $rules[0]; $redirect = $rules[1]
$conditions = @($proxy.SelectNodes('conditions/add'))
if ($conditions.Count -ne 1 -or $conditions[0].GetAttribute('input') -cne '{HTTPS}' -or $conditions[0].GetAttribute('pattern') -cne '^ON$' -or $conditions[0].GetAttribute('ignoreCase') -cne 'true') { throw 'TLS proxy branch must use IIS connection HTTPS state.' }
if ($proxy.GetAttribute('stopProcessing') -cne 'true') { throw 'Proxy branch must stop rewriting.' }
$proxyAction = $proxy.SelectSingleNode('action')
if ($proxyAction.GetAttribute('type') -cne 'Rewrite' -or $proxyAction.GetAttribute('url') -cne 'http://127.0.0.1:3000/{R:1}') { throw 'Proxy upstream must remain loopback.' }
$variables = @($proxy.SelectNodes('serverVariables/set'))
if ($variables.Count -ne 4) { throw 'Unexpected forwarding variable contract.' }
$values = @{}
foreach ($variable in $variables) {
    if ($variable.GetAttribute('replace') -cne 'true') { throw 'Forwarding values must replace client input.' }
    $values[$variable.GetAttribute('name')] = $variable.GetAttribute('value')
}
if ($values['HTTP_X_FORWARDED_FOR'] -cne '{REMOTE_ADDR}' -or $values['HTTP_X_REAL_IP'] -cne '{REMOTE_ADDR}' -or $values['HTTP_X_FORWARDED_PROTO'] -cne 'https' -or $values['HTTP_FORWARDED'] -cne '') { throw 'Unsafe forwarding source.' }
if (@($redirect.SelectNodes('conditions')).Count -ne 0) { throw 'HTTP redirect must cover every remaining request.' }
$redirectAction = $redirect.SelectSingleNode('action')
if ($redirect.GetAttribute('stopProcessing') -cne 'true' -or $redirectAction.GetAttribute('type') -cne 'Redirect' -or $redirectAction.GetAttribute('url') -cne 'https://{HTTP_HOST}/{R:1}' -or $redirectAction.GetAttribute('redirectType') -cne 'Permanent') { throw 'Plain HTTP must be permanently redirected to HTTPS.' }
$hsts = $config.SelectSingleNode("/configuration/system.webServer/rewrite/outboundRules/rule[match/@serverVariable='RESPONSE_Strict_Transport_Security']")
if ($null -eq $hsts -or $hsts.SelectSingleNode('conditions/add').GetAttribute('input') -cne '{HTTPS}' -or $hsts.SelectSingleNode('action').GetAttribute('value') -cne 'max-age=31536000') { throw 'HSTS outbound rule missing or not TLS-only.' }
Write-Output 'PASS: IIS source XML contract; actual IIS/ARR runtime remains unverified.'
