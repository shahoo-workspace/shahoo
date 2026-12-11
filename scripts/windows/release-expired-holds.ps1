$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..\..")
. (Join-Path $PSScriptRoot "runtime-env.ps1")
# The worker reconciles generic payment gateways (Zarinpal/Zibal) and delivers order SMS,
# so it may receive exactly these provider settings in addition to DATABASE_URL.
# Anything else in .env.worker is rejected by Read-ShahooTaskEnv.
$allowed = @(
  "DATABASE_URL", "APP_URL",
  "PAYMENT_PROVIDER", "PAYMENT_LIVE", "ZARINPAL_MERCHANT_ID", "ZARINPAL_SANDBOX", "ZIBAL_MERCHANT",
  "PAYMENT_SANDBOX_SECRET", "PAYMENT_SANDBOX_ALLOW_PRODUCTION",
  "SMS_PROVIDER", "SMS_MODE", "SMS_LIVE", "SMS_API_KEY", "SMS_SENDER", "SMS_IR_API_KEY", "SMS_IR_OTP_TEMPLATE_ID",
  "MELIPAYAMAK_USERNAME", "MELIPAYAMAK_PASSWORD", "SMS_ORDER_NOTIFICATIONS",
  "SMS_TEMPLATE_OTP", "SMS_TEMPLATE_ORDER_PLACED", "SMS_TEMPLATE_ORDER_PAID", "SMS_TEMPLATE_ORDER_STATUS", "SMS_TEMPLATE_ORDER_SHIPMENT",
  "SHAHOO_OPS_ALERT_WEBHOOK_ENABLED", "SHAHOO_OPS_ALERT_WEBHOOK_URL", "SHAHOO_OPS_ALERT_WEBHOOK_KEY"
)
$config = Read-ShahooTaskEnv (Join-Path (Get-Location) ".env.worker") "ShahooWorker" $allowed
if (-not $config.DATABASE_URL) { throw "Configure DATABASE_URL before starting the worker." }
foreach ($key in $config.Keys) { Set-Item -Path "Env:$key" -Value $config[$key] }
$env:NODE_ENV = "production"
& node.exe --experimental-transform-types --import ./scripts/ts-alias-register.mjs scripts/release-expired-holds.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$logDir = Join-Path (Get-Location) "logs\worker"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
[System.IO.File]::WriteAllText((Join-Path $logDir "worker-heartbeat"), [DateTime]::UtcNow.ToString("o"))
exit 0
