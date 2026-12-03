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

The local deadline is not provider expiry. A stale order/attempt never redirects; an order expiring during creation retains the provider code in an unknown/reconciliation state. Creation timeout/HTTP error, reported cancellation and ambiguous verification never prove no charge and do not release an active slot. That 2026-12-02 batch introduced no automatic `failed`/`cancelled`/`expired` provider transition or timeout-based release; the opt-in unused-intent withdrawal below is a later, narrower operation. Existing hold-release/settlement reconciliation is preserved; do not extend/reacquire inventory merely to retry payment.

Local evidence: 18 PayPing lifecycle tests, including eight new recovery tests; real disposable PostgreSQL 16.16 independent-connection race admits one creation/audit for four starts and resumes the same intent. These use synthetic data/in-process provider responses, not PayPing Sandbox. #20 remains open for evidence-based terminal transitions, abandoned-attempt reconciliation/expiry policy and provider contract/Sandbox acceptance in #18/#21. The new browser action has source/type/build verification; a hosted authenticated browser/payment acceptance run is not established by these tests.

## Reconciliation operations — Issue #22, 2026-12-02

The existing `/admin/orders` desk includes a separate searchable financial-exception queue for admins with **both orders.read and orders.write**. Search by public order code or attempt ID; 20 rows/page, at most 500 pages (narrow search for larger populations). The DTO contains attempt/order identifiers, amount, a safe category and attempt age, never customer contact details, provider codes/references, idempotency keys or raw settlement errors. Its filters/pagination are separate from the ordinary order list. It includes reconciliation flags, unknown/manual-review/verified-pending settlement, initiation/settlement leases older than five minutes and expired redirect deadlines. It does not change any financial state.

Existing scheduled maintenance records bounded **internal** ops_diagnostics: at most 100 candidates/run, one new-case and one aged-attempt diagnostic per attempt, deduplicated by primary key across workers. Thirty-minute age is an operational threshold from attempt creation, not proof of provider expiry or continuous time in reconciliation. Already-alerted old rows do not starve later candidates; resolved rows are rechecked before insertion and disappear from the live queue, while diagnostic history is retained. Summary logs contain counts only. Alerts require the existing maintenance worker/task to run; this adds no Vercel Cron or external notification service. Real schedule execution/delivery, operator receipt, large-scale performance and Production alerting remain unverified.

Operator procedure (owner assigns a responsible admin with orders.write; no particular person is assumed):

1. Review the queue and open the order; compare authorized merchant evidence for the original attempt, amount and references. Keep private details in an approved protected operational record, never in public Issues/memory/logs. Do not equate callback status, local timeout or an internal ledger row with bank evidence.
2. For unknown outcomes, keep the same attempt blocked; use the existing verification control only when persisted verification identifiers exist. Otherwise escalate through the authorized provider contact; do not generate a replacement charge or manually force terminal/settled state.
3. For verified charge plus stock shortfall, preserve verified evidence. Confirm actual stock/approved fulfilment remedy, then use the existing authorized **local settlement retry**; it must not contact the provider or debit stock twice. Do not manufacture inventory merely to clear the queue.
4. If real refund/compensation is required, use a separately authorized provider process and record its actual result in the protected record. **Internal refund_recorded/partial_refund_recorded is only a ledger entry; it does not send money.** A provider refund API/status persistence workflow is not implemented by this batch and remains an open acceptance criterion with #18. Do not claim a simulated or ledger-only refund occurred at the bank.
5. Close the operational case only after merchant evidence, order/inventory state and the actual financial remedy agree. A successfully settled attempt clears itself from the queue; do not delete diagnostic history or suppress an unresolved case. Owner-host scheduling and real alert/refund/Sandbox acceptance remain open in #22/#18/#21.

## Callback response and browser return — Issue #21, 2026-12-02

The [official simple-payment guide](https://payping.ir/help/prdakht-sadh-drgah-prdakht-aintrnti/) was independently re-fetched: documented return is POST application/x-www-form-urlencoded with status, errorCode and JSON-string data. This establishes published documentation, not actual SHAHOO merchant Sandbox behavior. The registered callback remains POST-only; no GET payment processing or speculative signature scheme is added. Bounded parsing, identifier/amount binding, server verification and unknown-outcome recovery remain authoritative. Invalid status/required fields are rejected before attempt lookup, including settled replays.

An explicit text/html preference stronger than explicit application/json receives a 303 after matched normal processing; default/wildcard/tied preferences keep JSON and existing 200/202 semantics. Malformed/mismatched requests never redirect. Redirect is not success: cancellation reports or ambiguous verification may also return to the order page while reconciliation remains required. Destination is only the matched database order's valid internal public-code path, never a request/provider URL, Host/forwarded header or query parameter. No token, amount or success flag is appended. No-store, Vary: Accept, no-referrer and nosniff protect responses; no session/receipt access is minted and normal order authorization is rechecked.

Tests use an ephemeral loopback HTTP adapter invoking the actual registered POST handler, in-process provider responses and the existing order loader inside request context. They cover success/replay, 303 follow-up GET, owner access versus no-session denial, JSON preferences, cancellation, pending verification and invalid/oversized/mismatched/method requests. This is not a full TanStack router or browser engine: adapter method dispatch, Secure/SameSite, cross-site, HTTPS/proxy and merchant Sandbox remain separate acceptance checks. No live provider call or external URL navigation is authorized by this fixture.

## Unused-intent withdrawal and safe deadlines — Issues #20/#21, 2026-12-03

The primary [official PayPing OpenAPI](https://statics.payping.ir/openapi.json), retrieved read-only on 2026-12-03, documents authenticated `GET /v3/report/{paymentCode}` and `DELETE /v3/pay` with a payment-code body and HTTP204 success. The deletion description restricts successful bank payments; error129 describes a stricter gateway-transfer restriction. SHAHOO therefore accepts only a matching original code/clientRefId, version2 (v3), paymentStatus0 (ready), **empty tries**, then DELETE204 and unchanged local evidence. It does not interpret report amounts: the report schema's IRR description conflicts with the overview's Toman convention. No terminal decision uses that ambiguity, callback status, report status10 alone, an HTTP error or a local timeout.

`PAYPING_CANCEL_ENABLED=1` is an additional default-off gate, separate from ordinary payment activation. Keep it off until an authorized merchant Sandbox verifies report permissions, no-attempt deletion, rejection after bank entry, identity/amount contracts and callback races. Deploy the callback fence to **all** processes sharing the database before any activation; mixed old/new workers cannot supply the same race guarantee. No credential, provider permission or flag was changed by this implementation.

An authenticated order owner, or admin with both orders.read and orders.write, can request withdrawal of an unverified eligible original attempt. The server locks order/attempt, rechecks ownership, unpaid amount and absent verification evidence, and claims exactly one durable audit ID before any network request. Replays never issue another DELETE. Provider-report bodies are bounded to64KiB, discarded and never logged/persisted/returned; calls reject redirects and have eight-second deadlines. Verified payments and refunds are outside this action. Nothing releases stock, cancels the order, changes money/ledger or extends a hold.

Only confirmed unused withdrawal becomes `cancelled` (or `expired` if its local deadline elapsed). A valid remaining order hold plus a **new** idempotency key can then create a fresh attempt. An uncertain result remains active/reconciliation-required, including process interruption after the claim. It is not automatically repeated: operators must establish the original provider outcome through the protected reconciliation procedure. Existing identifiers and verified evidence are retained. The action is hidden after an unresolved cancellation claim to avoid presenting a guaranteed no-op as a recovery path.

Maintenance marks up to100 expired redirect deadlines, oldest first, as `provider_outcome_unknown` with an audit; it never contacts the provider or frees the active slot. Repeated/concurrent maintenance records one transition. A positive bound callback persists its verification reference before network verification; pending withdrawal cannot settle or overwrite it, and withdrawal cannot become terminal if callback evidence intervened. A contradictory positive callback after terminal withdrawal records one safe review audit/reference without reopening or settling; it blocks further initiation. Normal callback POST/JSON/relative303 negotiation is preserved. Provider Sandbox and hosted authenticated browser acceptance remain unverified.

Local focused adapter/lifecycle/authorization/race tests use only synthetic data and in-process intercepted fetch. The existing disposable PostgreSQL CI harness additionally exercises four independent connections for one claim/DELETE and one expiry audit. See the [current payment checkpoint](PROJECT_MASTER_REPORT.md#payment-release-recovery--2026-12-03) and [memory](MEMORY.md) for exact executed results; a pending CI probe is not a passed PostgreSQL result.

### Remaining reversal and alert acceptance — Issue #22

The same official OpenAPI documents `POST /v3/pay/reverse`: full reversal within30minutes after payment/verification, requiring `isReversible:true` at creation (defaultfalse). This contract discovery is not an implemented refund or an activated merchant capability. Existing attempts cannot be presumed reversible. The next source task is a separately guarded, durable provider-operation/result path with original identity, amount/currency confirmation, timeout/duplicate/conflicting-callback fixtures and no automatic new charge. Preserve the existing transactional refund ledger distinction. Report amount-unit ambiguity and actual merchant/Sandbox financial confirmation remain external; no provider refund was requested. Existing reconciliation diagnostics are local records, not proof of alert delivery or receipt.
