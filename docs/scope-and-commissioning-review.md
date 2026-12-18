# Portal v5.2 — commercial scope safeguards

Review branch only; merge/deployment requires CPS approval.

## Customer route

1. Complete the existing technical questionnaire and evidence requirements.
2. At Review & submit, choose explicitly: remote commissioning (no onsite attendance), separately quoted onsite commissioning, or discuss.
3. Onsite requires an installation site address/postcode. Commissioning notes are optional. Discuss remains a valid enquiry for staff review, not automatic acceptance of any charge.
4. Choose Yes, No or Unsure for complete functionality. No/Unsure means save the draft, contact CPS Support, clarify the scope, update the answers and then confirm.
5. Explicitly acknowledge the development and commissioning scope. Any subsequent input change invalidates the acknowledgement. No automatic selection.
6. When submitted, the existing Stage 1 data stores the choices, version, confirmation time and exact policy wording. Existing submitted/locked records remain read-only and old records without confirmations are explicitly marked as not recorded.

## Staff route

- Project Home and dashboard expose the commissioning choice and scope acknowledgement. New incomplete submissions cannot be locked via Project Home. Older submissions need written confirmation or a request for changes.
- The staff-only Project Home quotation wording references the questionnaire, includes the commissioning choice and distinguishes additions from in-scope corrections. Manually add agreed onsite days, return mileage and accommodation to Xero; upload the accepted quotation and written clarifications to Project files under Commercial / scope notes.
- Before locking or reopening a submitted specification, the portal stores a dated JSON copy and evidence-file manifest using the existing private Project files location. A failed copy prevents the status change. The same submitted revision is retained once. It is a staff-managed snapshot, not an immutable archive of all attachment binaries.
- Stage 2 and Stage 3 display the original commissioning request. The actual testing and sign-off logic and the 90-day support clock are unchanged.
- No automatic Xero pricing in this phase. Confirm travel, days, nights, machine readiness, named operator and the applicable internal pricing before quotation.

## Review and test

- `node tests/scope-logic.test.cjs`: dependency-free tests of the real shared logic, customer submission handler and staff snapshot with stubbed APIs.
- With Playwright and its Chromium browser installed, run `node tests/scope-workflow.test.cjs` (optionally set CHROMIUM_PATH to an installed executable). All requests are intercepted and no production data is touched. The browser test is provided for the release review.
- On a disposable test project, verify mobile/desktop layout, all three commissioning paths, No/Unsure, reset after edits, save/reload, submission email, staff display/copy, lock/request-changes snapshot and re-confirmation, and unchanged existing projects. Do not use a customer project for smoke testing.
- Existing Supabase workflow rules and schema are unchanged. A separate reviewed database migration would be required for database-level validation of the new fields. Do not automatically apply database changes.
- Verify the quote wording with CPS's existing terms and support commitments before enabling the change for customers.
