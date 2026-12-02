# PayPing configuration checklist

Status: the official v3 contract is documented below. A provider Sandbox payment from SHAHOO remains to be verified.

## Merchant and API setup

- [ ] Create/confirm the PayPing merchant account and token permissions.
- [ ] Generate a dedicated API token with only the payment permissions required by `/v3/pay` and `/v3/pay/verify`.
- [ ] Inject the token as the server-only secret `PAYPING_API_KEY` for the intended environment.
- [ ] Confirm the merchant account allows the intended callback/return URL.
- [ ] Set `PAYPING_RETURN_URL` to the HTTPS application callback URL ending in `/api/payment/payping/callback`.
- [ ] Set `PAYMENT_PROVIDER=payping` and `PAYPING_LIVE=1` only during an approved controlled activation. The application also requires production mode and a valid HTTPS return URL.

## Amount and sandbox verification

- [x] PayPing documents `amount` in Toman. SHAHOO sends its stored integer IRR amount divided by 10. [Official simple payment guide](https://payping.ir/help/prdakht-sadh-drgah-prdakht-aintrnti/)
- [ ] Use a dedicated PayPing test token and a disposable order with a total divisible by 10 IRR. PayPing documents a maximum of 2,000 Toman per test payment and 50,000 Toman across all test transactions. [Official test-token guide](https://payping.ir/help/nhoh-driaft-tokn/)
- [ ] For a local Sandbox run, use the documented localhost return-URL exception with `https://localhost:<port>/api/payment/payping/callback`, because SHAHOO validates HTTPS. Set `APP_URL` to the same origin and use a disposable PostgreSQL database with synthetic data. For real payments, the return host must match the website registered in PayPing.
- [ ] Verify that PayPing accepts the outbound IP for the test token. PayPing's payment notice requires IP registration, and the test-token guide documents the localhost exception for the return URL. [IP notice](https://t.me/payping/985)
- [ ] Verify request amount, `clientRefId`, returned `paymentCode`, redirect host, callback fields, and `/v3/pay/verify` response.
- [ ] Complete verification within 10 minutes of payment. The v3 callback is a form-encoded POST with `status`, `errorCode`, and a JSON string in `data`. Verify against the original `amount`; `gatewayAmount` can include payer fees. [Official simple payment guide](https://payping.ir/help/prdakht-sadh-drgah-prdakht-aintrnti/)
- [ ] Test provider rejection, timeout/unknown creation outcome, duplicate callback, and documented HTTP 409 `metaData.code=110` behavior.
- [ ] Verify the dashboard can identify an unknown creation outcome by order/client reference. If it cannot, keep the attempt in manual review and do not create a replacement payment.

## Live activation gate

- [ ] Sandbox evidence reviewed by the owner.
- [ ] Real callback URL reachable over trusted HTTPS from PayPing.
- [ ] Sandbox evidence confirms the order amount matches the PayPing amount after IRR-to-Toman conversion.
- [ ] PostgreSQL migration `0013`–`0015` applied through the guarded migration procedure.
- [ ] Rollback/recovery contact and dashboard procedure documented.
- [ ] Enable live configuration only after all above checks; no code change should be needed to add the token.

## Customer payment recovery — Issue #20, 2026-12-02

Authenticated owners can start payment from their order page while the existing provider gate is enabled and the unpaid order still has a valid held-stock deadline. Receipt-only guests/staff do not receive this customer action. Server authorization, stored amount/IRR-to-Toman validation and current hold validity are checked again on every start. Competing starts claim one attempt under the order row lock; a new browser key can resume the same unexpired `redirect_pending` intent without creating another provider intent. Already verified/settlement/unknown/manual-review or unexpected states block a fresh start. Same-key reuse of a terminal attempt is rejected; a new key may proceed only past already-recorded terminal rows without outstanding reconciliation/verified-reference evidence.

The local deadline is not provider expiry. A stale order/attempt never redirects; an order expiring during creation retains the provider code in an unknown/reconciliation state. Creation timeout/HTTP error, reported cancellation and ambiguous verification never prove no charge and do not release an active slot. No new automatic `failed`/`cancelled`/`expired` provider transition or timeout-based release is introduced. Existing hold-release/settlement reconciliation is preserved; do not extend/reacquire inventory merely to retry payment.

Local evidence: 18 PayPing lifecycle tests, including eight new recovery tests; real disposable PostgreSQL 16.16 independent-connection race admits one creation/audit for four starts and resumes the same intent. These use synthetic data/in-process provider responses, not PayPing Sandbox. #20 remains open for evidence-based terminal transitions, abandoned-attempt reconciliation/expiry policy and provider contract/Sandbox acceptance in #18/#21. The new browser action has source/type/build verification; a hosted authenticated browser/payment acceptance run is not established by these tests.
