# SMS.ir configuration checklist

Status: not configured; no real SMS.ir account, credential, sandbox, or handset delivery was used.

## Account and template

- [ ] Create/confirm the SMS.ir account and API access.
- [ ] Generate an API key and store it only as `SMS_IR_API_KEY` in the Windows VPS secret/environment store.
- [ ] Create and obtain approval for the OTP Verify template.
- [ ] Record the numeric template ID in `SMS_IR_OTP_TEMPLATE_ID`.
- [ ] Confirm the template parameter name is exactly `Code`, or update the adapter only after account documentation confirms a different name.
- [ ] Confirm the provider accepts the normalized mobile format used by the adapter: `9123456789` without the leading zero.

## Operating mode

- [ ] Keep `SMS_MODE=disabled` until controlled testing begins.
- [ ] For local automated tests only, use `SMS_MODE=sandbox`, `SMS_PROVIDER=mock`, and `ALLOW_MOCK_SMS=1`. This is a local mock, not an SMS.ir sandbox.
- [ ] Do not use live credentials in sandbox mode; sandbox never falls through to live.
- [ ] For live testing, set `NODE_ENV=production`, `SMS_MODE=live`, `SMS_LIVE=1`, `SMS_PROVIDER=smsir`, the API key, and template ID together.
- [ ] Confirm invalid or contradictory environment values fail closed before enabling traffic.

## Delivery and OTP checks

- [ ] Send a controlled test OTP to an authorized test number.
- [ ] Verify API acceptance, notification audit status, OTP expiry, one-time redemption, maximum attempts, mobile cooldown, and IP bucket behavior.
- [ ] Simulate timeout/network failure and confirm the notification is recorded as `unknown`; do not blindly resend.
- [ ] Confirm OTP values never appear in logs, notification bodies, audit metadata, or client responses outside the explicit development-only echo path.
- [ ] Confirm the provider response is treated as API acceptance, not proof of handset delivery.

## OTP hardening release gate — Issue #30

- [ ] Confirm the approved template accepts the application's six-digit code; no real template/account update has been performed by the agent.
- [ ] Review the proposed shared 50/15-minute and 500/24-hour send-attempt ceilings against legitimate demand and actual provider pricing; configure a separate provider/account billing cap before activation.
- [ ] Surface the redacted `otp.send_budget_alert` audit events at 80%/100% through authorized monitoring and verify alert receipt. A local audit-row test does not prove delivery to an operator.
- [ ] Confirm the public acknowledgement is understood as request acceptance, not proof of API/handset delivery. Unknown outcomes remain private and the existing challenge remains redeemable if received.
- [ ] Rehearse capacity exhaustion and recovery with synthetic local/mock data. Never lift limits or enable live mode merely to complete a test.

See the [threat model and verification boundaries](SECURITY_HARDENING.md#otp-threat-model-and-bounded-send-budget--2026-12-01).

Local browser procedure executed on 2026-12-01: start an isolated development server on an ephemeral loopback port with no database URL/provider credentials and explicit internal `ECHO_OTP=1`; use only a synthetic mobile; request a code, confirm its six-digit format without logging it, check five-digit form rejection, redeem the correct code and verify authenticated profile/settings access. Headless Chromium passed this flow and the auth invariant. The server/browser and in-memory database were stopped; no code, session token, trace or screenshot was saved. This is local-real browser logic, not SMS delivery or a hosted acceptance test.
