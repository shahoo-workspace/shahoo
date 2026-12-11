# Shared parsers keep administrative configuration out of runtime processes.
function Read-ShahooEnvValues([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw "Configure the selected environment file before continuing." }
    $values = @{}
    foreach ($raw in Get-Content -LiteralPath $Path) {
        if ($raw.Trim() -match '^([A-Za-z_][A-Za-z0-9_]*)=(.*)$') {
            $key = $matches[1]
            if ($values.ContainsKey($key)) { throw "Environment file contains a duplicate key." }
            $values[$key] = $matches[2].Trim().Trim('"').Trim("'")
        }
    }
    return $values
}

function Read-ShahooProtectedEnv([string]$Path, [string[]]$AdditionalReaders = @()) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw "Configure the separate protected operator file before continuing." }
    if ((Get-Item -LiteralPath $Path).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Protected operator file must not be a reparse point." }
    $acl = Get-Acl -LiteralPath $Path
    $allowed = @("S-1-5-18", "S-1-5-32-544") # SYSTEM and built-in Administrators, independent of OS language.
    if (-not $acl.AreAccessRulesProtected -or $allowed -notcontains $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value) {
        throw "Protect the operator file with protect-admin-env.ps1 before continuing."
    }
    $allowed += $AdditionalReaders
    foreach ($rule in $acl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier])) {
        if ($rule.AccessControlType -eq "Allow" -and $allowed -notcontains $rule.IdentityReference.Value) {
            throw "Protected operator file grants access to an unexpected identity."
        }
        if ($rule.AccessControlType -eq "Allow" -and $AdditionalReaders -contains $rule.IdentityReference.Value -and
            ($rule.FileSystemRights -band ([Security.AccessControl.FileSystemRights]::Write -bor [Security.AccessControl.FileSystemRights]::Delete -bor [Security.AccessControl.FileSystemRights]::ChangePermissions -bor [Security.AccessControl.FileSystemRights]::TakeOwnership))) {
            throw "Task readers must not be able to modify protected configuration."
        }
    }
    return (Read-ShahooEnvValues $Path)
}

function Read-ShahooMonitorEnv([string]$Path) {
    . "$PSScriptRoot\identity.ps1"
    $readers = @()
    if (Get-LocalUser -Name ShahooMonitor -ErrorAction SilentlyContinue) { $readers += (Get-ShahooTaskSid "ShahooMonitor").Value }
    $values = Read-ShahooProtectedEnv $Path $readers
    $allowed = @("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "BALE_WEBHOOK_URL")
    foreach ($key in $values.Keys) {
        if ($allowed -notcontains $key) { throw "Monitor configuration contains unrelated settings." }
    }
    return $values
}

function Read-ShahooAdminEnv([string]$Path) {
    $values = Read-ShahooProtectedEnv $Path
    if ($values["RESTORE_DATABASE_URL"] -like "*replace_with_*" -or $values["DATABASE_URL"] -like "*replace_with_*" -or $values["APP_DB_PASSWORD"] -like "*replace_with_*") {
        throw "Configure the administrator file privately before database operations."
    }
    $parsed = @{}
    foreach ($key in @("RESTORE_DATABASE_URL", "DATABASE_URL")) {
        $uri = $null
        if (-not $values[$key] -or -not [Uri]::TryCreate([string]$values[$key], [UriKind]::Absolute, [ref]$uri) -or $uri.Scheme -notin @("postgres", "postgresql") -or -not $uri.Host -or [string]::IsNullOrWhiteSpace($uri.AbsolutePath.Trim('/'))) {
            throw "Administrator environment requires valid explicit runtime and administrator database URLs."
        }
        $parsed[$key] = $uri
    }
    $runtime = $parsed["DATABASE_URL"]
    $operator = $parsed["RESTORE_DATABASE_URL"]
    $runtimePort = if ($runtime.Port -gt 0) { $runtime.Port } else { 5432 }
    $operatorPort = if ($operator.Port -gt 0) { $operator.Port } else { 5432 }
    if ($runtime.Host -ne $operator.Host -or $runtimePort -ne $operatorPort -or [Uri]::UnescapeDataString($runtime.AbsolutePath) -cne [Uri]::UnescapeDataString($operator.AbsolutePath)) {
        throw "Runtime and administrator URLs must select the same database destination."
    }
    $runtimeUser = [Uri]::UnescapeDataString($runtime.UserInfo.Split(":", 2)[0])
    $operatorUser = [Uri]::UnescapeDataString($operator.UserInfo.Split(":", 2)[0])
    if (-not $runtimeUser -or -not $operatorUser -or $runtimeUser -ceq $operatorUser) {
        throw "Runtime and administrator database roles must be explicit and distinct."
    }
    return $values
}

function Get-ShahooLocalMediaPath([hashtable]$Values) {
    if ($env:STORAGE_PROVIDER -eq "s3" -or $Values["STORAGE_PROVIDER"] -eq "s3") {
        throw "Local media operation is disabled for S3; use object-storage backup/restore."
    }
    $path = [string]$Values["STORAGE_LOCAL_DIR"]
    if (-not $path -or ($path -notmatch '^[A-Za-z]:[\\/]' -and $path -notmatch '^\\\\[^\\]+\\[^\\]+')) {
        throw "Configure an absolute Windows STORAGE_LOCAL_DIR in the runtime environment."
    }
    return $path
}

function Read-ShahooRuntimeEnv([string]$Path) {
    $allowed = @(
        "DATABASE_URL",
        "APP_URL",
        "APP_DOMAIN",
        "SHAHOO_TRUST_PROXY",
        "SHAHOO_RATE_LIMIT",
        "SHAHOO_RATE_LIMIT_SCALE",
        "SHAHOO_CSP_IMG_HOSTS",
        "SHAHOO_GUEST_CHECKOUT_MODE",
        "SHAHOO_GUEST_HOLD_MINUTES",
        "SHAHOO_MAX_OPEN_ORDERS",
        "SHAHOO_OTP_DAY_MAX",
        "SHAHOO_OTP_BURST_MAX",
        "SHAHOO_ADMIN_EMAIL",
        "SHAHOO_ADMIN_PASSWORD_HASH",
        "SHAHOO_ADMIN_NAME",
        "SHAHOO_ADMIN_MOBILE",
        "SHAHOO_ADMIN_ROTATE",
        "SHAHOO_ADMIN_RECOVER",
        "SHAHOO_ADMIN_IDLE_MINUTES",
        "STORAGE_PROVIDER",
        "ALLOW_LOCAL_STORAGE",
        "STORAGE_LOCAL_DIR",
        "STORAGE_S3_ENDPOINT",
        "STORAGE_S3_BUCKET",
        "STORAGE_S3_REGION",
        "STORAGE_S3_ACCESS_KEY_ID",
        "STORAGE_S3_SECRET_ACCESS_KEY",
        "STORAGE_S3_PREFIX",
        "S3_ENDPOINT",
        "S3_BUCKET",
        "S3_REGION",
        "S3_ACCESS_KEY",
        "S3_SECRET_KEY",
        "S3_PREFIX",
        "AWS_ENDPOINT_URL_S3",
        "AWS_REGION",
        "AWS_ACCESS_KEY_ID",
        "AWS_SECRET_ACCESS_KEY",
        "PAYMENT_PROVIDER",
        "PAYPING_API_KEY",
        "PAYPING_LIVE",
        "PAYPING_CANCEL_ENABLED",
        "PAYPING_REVERSAL_ENABLED",
        "SHAHOO_OPS_ALERT_WEBHOOK_ENABLED",
        "SHAHOO_OPS_ALERT_WEBHOOK_URL",
        "SHAHOO_OPS_ALERT_WEBHOOK_KEY",
        "PAYPING_RETURN_URL",
        "SHAHOO_SMS_ESTIMATED_SEND_IRR",
        "SHAHOO_SMS_RESERVATION_BUDGET_IRR",
        "SMS_PROVIDER",
        "SMS_MODE",
        "SMS_LIVE",
        "SMS_API_KEY",
        "SMS_SENDER",
        "SMS_IR_API_KEY",
        "SMS_IR_OTP_TEMPLATE_ID",
        "PAYMENT_LIVE",
        "ZARINPAL_MERCHANT_ID",
        "ZARINPAL_SANDBOX",
        "ZIBAL_MERCHANT",
        "PAYMENT_SANDBOX_SECRET",
        "PAYMENT_SANDBOX_ALLOW_PRODUCTION",
        "MELIPAYAMAK_USERNAME",
        "MELIPAYAMAK_PASSWORD",
        "SMS_ORDER_NOTIFICATIONS",
        "SMS_TEMPLATE_OTP",
        "SMS_TEMPLATE_ORDER_PLACED",
        "SMS_TEMPLATE_ORDER_PAID",
        "SMS_TEMPLATE_ORDER_STATUS",
        "SMS_TEMPLATE_ORDER_SHIPMENT",
        "OIL_ENCYCLOPEDIA_ENABLED",
        "OIL_ENCYCLOPEDIA_DATABASE_URL"
    )
    $source = Read-ShahooEnvValues $Path
    $forbidden = @("POSTGRES_DB", "POSTGRES_USER", "POSTGRES_PASSWORD", "APP_DB_USER", "APP_DB_PASSWORD", "RESTORE_DATABASE_URL", "MIGRATION_DB_USER", "MIGRATION_DB_ROLE", "SHAHOO_ALLOW_PRODUCTION_MIGRATE", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "BALE_WEBHOOK_URL")
    foreach ($key in $forbidden) {
        if ($source.ContainsKey($key)) { throw "Runtime configuration contains administrator-only settings; split the environment files." }
    }
    $values = @{}
    foreach ($key in $allowed) {
        if ($source.ContainsKey($key)) { $values[$key] = $source[$key] }
    }
    return $values
}

function Read-ShahooTaskEnv([string]$Path, [string]$Account, [string[]]$Keys) {
    . "$PSScriptRoot\identity.ps1"
    $sid = (Get-ShahooTaskSid $Account).Value
    $values = Read-ShahooProtectedEnv $Path @($sid)
    foreach ($key in $values.Keys) { if ($Keys -notcontains $key) { throw "Task configuration contains unrelated credentials/settings." } }
    return $values
}
