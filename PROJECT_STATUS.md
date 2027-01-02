# Project Status

## PPRRF 2.5 - KAN-83 approved Gmail display metadata, December 29, 2026

- Extended approved content with a limited display object from existing reads and provenance. Subject, sender name and sent time are nullable. Sender address, receipt time and original matching category support the school-email view. No additional provider request, scope, persisted header or list/detail disclosure.
- Passed 90 focused tests in six files with mocked Gmail and disposable MongoDB, typecheck, build and offline Postman simulations. The final full run passed all 700 tests across 76 files without code changes. The first run passed 699 of 700. The timing-sensitive Gmail sync concurrency test passed in both the isolated 29-test rerun and the final suite. Typecheck, build, whitespace checks, 254 Postman script syntax checks and offline contract simulations passed. The earlier 696-test regression and live 27-request results below predate this addition. New fields have no live verification yet.
- Frontend integration and production OAuth verification remain pending. KAN-8 retention and deletion, consent, co-parent visibility and notifications require decisions. No extraction or invitation processing added.

## PPRRF 2.5 - KAN-83 F2 final verification, December 29, 2026

- The developer confirmed all 27 Postman Desktop requests, including expected denials, using synthetic messages in an existing controlled Gmail mailbox. The mailbox was not empty or dedicated. Live checks covered Google OAuth, monitoring approval, sender and label precedence, unrelated mail exclusion, manual sync, deduplication, Source listing and detail, per-message approval and withdrawal, text retrieval, automatic polling and monitoring deactivation.
- Request 18 initially returned 404. The opaque ID now binds the Source, MIME path and part ID. Only the latest authorized Gmail read supplies the external attachment ID for download. The live PDF download passed real ClamAV scanning and both Postman and independent PowerShell SHA-256 checks.
- Final backend regression passed 696 tests in 75 files, including four disposable replica-set suites. Typecheck, build and whitespace checks passed. Frontend integration and production rollout remain pending. Resolve consent, retention, co-parent visibility and notification decisions with the client. Production Google OAuth verification is still required. The separate MongoDB advisory remains open.

## PPRRF 2.5 - KAN-83 F2 initial investigation, December 29, 2026

- Developer reports live 01-17 passed, including Gmail OAuth, manual discovery, content denial before approval and approved plain-text retrieval. Request 18 returned 404 ATTACHMENT_NOT_FOUND for the listed 832-byte PDF.
- Reproduced that sequence with an unchanged MIME part and a different external attachment ID on the second full read. The public ID now depends on the Source, MIME path and part ID. The current external ID is used only for retrieval. The original provider IDs were not inspected. The developer subsequently verified the fix.
- Both added regressions failed before the fix. All 41 focused tests in five files, typecheck, build and an offline Postman 17-18 retry passed after it. Final results are recorded above.

## PPRRF 2.5 - KAN-83 Stage F1 under KAN-11, December 28, 2026

- A-E backend integration reviewed. Unchanged nonempty preferences now preserve the active revision, cursor and Source visibility. Gmail HTTP access logs omit query values and connection paths. Content reads preserve provider retry guidance and sanitized reconnect reasons. The approval search floor stays rounded forward to avoid pre-approval metadata access.
- Passed 93 focused tests, then the complete backend suite once with 694 tests across 75 files including four disposable replica-set suites. Typecheck and build passed. No backend lint script. Checked all 254 collection scripts for syntax, simulated the 27-step F1 flow including fixture integrity, and rehearsed synthetic owner setup, mailbox gates and guarded shutdown on a disposable loopback replica set. These checks use no real provider.
- [F1 live procedure](./KAN83_LIVE_TEST.md) is ready for the developer. Real Google grants, delivery, ClamAV and Postman Desktop checks, polling timing and frontend integration are pending. The worker can process every eligible mailbox in its database. Late indexing and the initial partial second remain bounded-discovery limitations. Consent, retention and visibility decisions, production rollout and the separate MongoDB driver advisory below remain open. KAN-83 and PPRRF 2.5 remain open.

## PPRRF 2.5 - KAN-83 Stage E under KAN-11, December 28, 2026

- Added opt-in automatic Gmail metadata polling with an indexed due queue on existing connections, bounded batches, shared leases, restart recovery, overlap and capped retries. Status reports scheduling, pauses and reconnect requirements. Monitoring changes and deletion invalidate stale work. Content access still requires separate approval. No new scope, dependency or notification delivery.
- Focused checks passed 307 tests in 27 files including mocked Gmail, isolated replica sets and Calendar OAuth regressions. Rechecked 33 worker and sync tests after protecting retry counts on shutdown. Typecheck, build, offline Postman Free scripts, README examples and whitespace checks passed.
- No live Gmail, application database, AWS or live Postman checks. Stage F retains full regression and controlled verification. Late indexing outside the overlap and the first fractional second after approval remain potential gaps. KAN-79 notification delivery and earlier client decisions remain open.

## PPRRF 2.5 - KAN-83 Stage D under KAN-11, December 27, 2026

- Owner-filtered Gmail Source listing, detail, explicit per-message approval and withdrawal, bounded plain-text reads and scanned on-demand downloads are implemented. Existing manual and stored-file contracts remain. Authorization binds the original connection and exact monitoring revision. Changed preferences hide older references. No new package, OAuth scope or content store.
- Focused Vitest passed 248 tests in 23 files. These include five MIME tests and ten content-flow tests with mocked Google responses, controlled scan outcomes and disposable loopback MongoDB. The Stage A-C, KAN-67 and KAN-82 checks passed. Typecheck, build, offline Postman scripts, README JSON parsing and whitespace checks passed.
- No live Gmail, AWS, application database, live Postman or new live ClamAV run. Remaining work includes provider and browser verification, final consent wording, treatment of older references, co-parent visibility and retention. Full regression remains deferred to Stage F.

## PPRRF 2.5 - KAN-83 Stage C under KAN-11, December 27, 2026

- Implemented owner-triggered Gmail metadata discovery and sync status. Server-built sender or single-label searches use fixed windows, minimal fields, strict local eligibility, per-connection leases and transactional progress. Reuses Stage B without publishing Gmail through manual Sources.
- Focused Vitest passed 219 tests in 19 files, including 15 sync, 7 Gmail persistence and 13 upload lifecycle cases on disposable loopback replica sets. Typecheck, build and whitespace checks passed. Validated Postman selection, monitoring, sync and status scripts offline with synthetic responses, plus all four README JSON examples.
- No live Gmail, AWS, Postman execution or application database access. Google search indexing, provider pagination stability, token refresh and browser behavior remain unverified against real services. Full regression is deferred to Stage F.

## PPRRF 2.5 - KAN-83 Stage B under KAN-11, December 27, 2026

- Added internal Gmail Source provenance, unverified MIME references, transactional eligibility checks, same-mailbox deduplication and embedded connection sync state. Ordinary manual Source queries exclude Gmail before pagination. Indexes and HTTP contracts are unchanged.
- 199 focused tests passed in 17 files, including 7 Gmail persistence and 13 KAN-82 lifecycle cases using disposable, verified loopback MongoDB replica sets. Concurrent writes, reconnection, stale authorization, rollback, deletion and private projections were exercised. Typecheck, build and whitespace checks passed.
- No application database or live provider was used. Full regression remains deferred to integration. Address-based mailbox identity remains subject to renames and reuse. See README for details.

## PPRRF 2.5 - KAN-83 Stage A under KAN-11, December 27, 2026

- Implemented connection-specific approval, approved and blocked sender/label preferences, owner-only activation, revision checks, local-first disconnect and independently testable eligibility. Existing sender discovery remains separate. No message ingestion or sensitive-processing approval.
- Focused Vitest passed 140 tests across 10 files covering Gmail model, preferences, eligibility, connections, routes, OAuth, token encryption and Calendar routes, connections and OAuth. Typecheck, build and whitespace checks passed. Verified collection JSON and five KAN-83 scripts offline with synthetic responses.
- Live Gmail, persistence, browser and Postman verification remain outstanding. Full regression is deferred to integration. See README for the API and provisional safeguards.

## PPRRF 2.5 Phase 2 — KAN-82, December 27, 2026

- **Backend** — Owner-only uploads, format validation, mandatory scanning, private storage, authorized downloads and transactional cleanup are implemented. AI extraction remains deferred.
- **Automated** — The full backend suite passed 605 tests in 68 files, plus typecheck and build. Two consecutive isolated HTTP runs passed with fresh fixtures and scanner doubles.
- **Live local verification** — The developer confirmed filesystem storage, real ClamAV and Postman Desktop Free. All 22 requests completed and all 23 assertions passed with zero failures, errors or skips.
- **Pending** — Frontend integration, approved production infrastructure and funding, AWS verification, residency, backup and retention decisions. Backend verification alone does not establish KAN-13 completion.
- **Dependency follow-up** — The two moderate package findings share [GHSA-c5cf-gf4q-92vj / CVE-2026-126835](https://github.com/advisories/GHSA-c5cf-gf4q-92vj). The MongoDB driver 7.8.0 can disclose a callback token when MongoDB OIDC callback authentication is combined with an ENVIRONMENT. Mongoose 9.12.2 inherits the affected driver. No such callback is configured in backend code. Review a separate upgrade to Mongoose 9.13.6 (9.13.0 first uses ~7.9) and resolve mongodb >=7.9.0, then audit and run regression checks. No packages changed in Stage C.

## PPRRF 2.5 Phase 1 — December 26, 2026

- **KAN-6 / KAN-67** — The owner-only backend endpoints for manual notes and typed documents are implemented and verified on `feature/backend-api`. Sources holds the original. Processing stays at `not_started`. See the README manual sources section for the frontend contract.
- **Safeguards** — The API requires explicit approval on each submission as a provisional implementation of KAN-30 / KAN-31. Unicode limits are provisional. Household-scoped duplicate checks and KAN-72 transactional cleanup are in place.
- **Verification** — All 15 live Postman requests passed with zero failures, errors or skipped tests. All 561 backend tests across 63 files passed, along with typecheck and build. A temporary isolated replica set verified concurrent duplicates, rollback, deletion races and household isolation. Frontend integration checks remain pending.
- **Proposed KAN-13 design** — One **Add Information** interface offers **Quick note** and **Write a document** modes. KAN-13 adds optional attachments to either mode and supports file-only submission. Parent-provided context is stored separately from original document contents for future AI extraction.
- **Open** — Final consent wording and scope, co-parent permissions, repeated reminders, KAN-8 retention and individual deletion. Uploads, connected email ingestion and KAN-21 extraction remain future work.

## Milestone: PPRRF 2.3/2.4 — December 4, 2026

### Backend handoff — KAN-80 and integration at eb5e9d5

These results supersede earlier pending checks for the same scenarios. They do not establish end-to-end Jira completion.

- **Implemented and backend ready for frontend integration** ? KAN-70 Calendar create/update, KAN-71 single-event deletion and KAN-72 immediate development account deletion. Password-bearing accounts require the current password. Google-only accounts require verified same-user Google authentication within five minutes. See README for contracts and restrictions.
- **Integration test count** — The prior root run included 491 backend cases in 59 files and 92 client cases in 26 files. The merge scopes root Vitest to `src/**/*.test.ts` and adds 12 backend cases. The merged backend inventory is 503 cases in 60 files. CI runs the frontend suite separately.
- **OAuth integration review** — The corrected Calendar assertion expects HTML and a session-correlated failure code when the popup flow returns `403 CALENDAR_WRITE_SCOPE_MISSING`. Explicit JSON assertions now cover standard Calendar write success, missing scope, and Gmail connection success. The review and automated tests found no material unresolved backend regression. Frontend lint, build and 143 tests passed during the earlier integration.
- **KAN-80 backend** — Registration and reset share validation for 8–32 Unicode code points with a letter, a decimal digit and a punctuation mark or symbol. Existing credentials remain valid for login. Google-only account flows and deletion safeguards passed their existing tests. Frontend validation remains pending for KAN-7 and KAN-12.
- **KAN-80 verification** — 190 focused tests, all 517 backend tests and all 143 frontend integration tests passed. Backend typecheck and build passed. The user confirmed that all manual KAN-80 Postman checks passed, including live registration and password reset. Browser OAuth verification remains pending.
- **Manually verified** ? User reported live KAN-70 Postman success, KAN-71 HTTP 204 and confirmed event removal, all 16 KAN-72 email/password requests passing and separate Google-only deletion success.
- **Integrated locally** ? Merge `eb5e9d5` includes the five incoming commits through `b2f2ba0`. Google deletion reauthentication, password and household safeguards, Calendar event writes and standard OAuth JSON responses were preserved. Popup completion, dashboard household setup and CI were integrated. Account deletion feedback persistence was deferred.
- **Requires client confirmation** ? Production retention, backup erasure and shared-household deletion behavior. Immediate deletion is for development and retesting.

### Implemented (backend scope only)

- [x] Initial User account Mongoose schema and focused schema-validation tests added
- [x] Vitest excludes generated tests under `dist/`
- [x] Email/password registration endpoint implemented and automated-test verified
- [x] Parent registration requires first name and accepts an optional last name
- [x] Email-verification token model and internal generation foundation implemented
- [x] Email-verification endpoint implemented and automated-test verified
- [x] Resend transactional email delivery and generic resend endpoint implemented
- [x] Verified Resend sender configured for verification and co-parent invitation email paths
- [x] Email/password login, current-user, logout, and MongoDB-backed sessions implemented
- [x] Household model and authenticated create/retrieve APIs implemented
- [x] Household-scoped family-member CRUD implemented
- [x] User-owned Gmail OAuth connection, labels, and disconnect APIs implemented
- [x] Bounded Gmail sender discovery, searchable labels, and per-connection preferences implemented
- [x] User-owned Google Calendar connection, calendar selection, bounded paginated reads, and explicitly authorized event create/update APIs implemented
- [x] Authenticated single-event Calendar deletion with selected-calendar, write-scope, ownership, and recurring-series protections implemented (KAN-71)
- [x] Authenticated immediate account deletion for eligible isolated accounts implemented (KAN-72); co-parent and shared-household safeguards enforced
- [x] Owner-managed co-parent invitations and shared household/family-member access implemented
- [x] Development-only CLI for creating a pending household invitation without Resend implemented
- [x] Per-user daily/weekly summary preferences and time-zone-aware next-delivery preview implemented
- [x] Session-scoped dashboard API with setup status and owner/co-parent privacy implemented
- [x] Initial Node.js project scaffold created
- [x] Clean backend-focused package manifest prepared
- [x] Project documentation created for status and decisions
- [x] Dependencies and development tools installed and verified
- [x] Express app and environment variables configured
- [x] Health endpoint responds successfully
- [x] PostgreSQL and Prisma artifacts removed after the architecture decision changed
- [x] MongoDB and Mongoose configuration added
- [x] MongoDB connection validated against the team development instance
- [x] Minimal automated health endpoint test added and passing
- [x] Backend build and test validation completed successfully

### Status

The backend foundation and account workflows are implemented, including email verification, MongoDB-backed sessions, household/family-member APIs, owner-managed co-parent invitations/shared household access, and separate user-owned Gmail and Google Calendar integrations. Parent registration requires a first name and accepts a missing or blank last name; existing full-name accounts remain supported. KAN-12 acceptance criteria should be aligned with this rule. The in-app Privacy Policy currently says neither name is required, so its approved wording and policy version need review before changing that legal copy. Gmail now supports bounded recent-sender discovery, searchable labels, and per-connection sender/label preferences; this does not start message monitoring or read bodies/attachments. Summary preferences are private to each User, with a calculated local-time next-delivery preview; no delivery scheduler or email sending is implemented. The authenticated dashboard combines stored setup and connection state, while unimplemented activity sections are explicitly marked unavailable. Both Google integrations use encrypted credentials and remain independent; Calendar supports selected-calendar event retrieval with bounded pagination, explicitly authorized create/update APIs, and explicit single-event deletion. Calendar selections and OAuth grants are MongoDB-backed, while access and refresh tokens remain encrypted. Co-parent invitations require a verified account with a matching email and do not grant access before single-use acceptance. KAN-70 event creation and updating were manually verified live with Postman per the user; broader provider, account, and persistence verification remains tracked below. KAN-72 immediately removes eligible accounts and their active-database-owned records; deletion is blocked for co-parent accounts and owners with another accepted household adult. This development/testing behavior does not erase backups; production retention timelines and backup handling remain separate policy decisions. A real registration verification email was received from Resend, but the frontend `/verify-email` route/token-submission flow and co-parent invitation acceptance remain pending manual verification. Broader session persistence and two-account Postman checks remain pending. Google Identity Sign-In and explicitly authorized Calendar writes are implemented; background synchronization and email-body processing are not implemented.

### Verification

- `npm run typecheck` — passed for Task 7
- `npm run build` — passed for Task 7
- `npm test` — 27 source test files and 169 tests passed for Session 10; Gmail tests use provider/database mocks
- Session 11: `npm run typecheck` and `npm run build` passed; `npm test` passed 33 files and 201 tests; tests use provider/database mocks
- Session 11 Google Calendar changes: focused Gmail/Calendar regression tests passed (12 files, 59 tests); tests use provider and database mocks
- Session 12: `npm run typecheck` and `npm run build` passed; `npm test` passed 39 files and 237 tests. Tests use mocked persistence/email and do not call MongoDB or Resend.
- Session 12 Postman collection/environment JSON and request scripts parsed; invitation request ordering, automatic ID capture, blank private variables, and `git diff --check` passed.
- Development invitation issuer: `npm run typecheck` and `npm run build` passed; focused tests passed (2 files, 18 tests); full `npm test` passed (40 files, 243 tests). Tests do not connect to MongoDB or Resend.
- Session 13 Gmail discovery/preferences: `npm run typecheck` and `npm run build` passed; `npm test` passed 41 files and 265 tests. Postman JSON/scripts, required request variables, and `git diff --check` passed.
- Session 14 Summary Preferences: `npm run typecheck` and `npm run build` passed; `npm test` passed 45 files and 281 tests. Postman request names, body JSON, variables, and assertions parsed; `git diff --check` passed.
- Session 15 Dashboard: `npm run typecheck` and `npm run build` passed; `npm test` passed 47 files and 295 tests. Dashboard Postman requests, scripts, session sequence, and environment JSON validated; `git diff --check` passed.
- Resend sender configuration: focused tests passed (7 files, 77 tests); typecheck/build passed; full suite passed (47 files, 301 tests); `git diff --check` passed. All Resend calls in tests are mocked.
- `npm test` — 21 source test files and 141 tests passed after building with `dist/` present
- `npm exec vitest -- list` — discovered only source tests; no compiled tests under `dist/`
- `npm test -- src/models/EmailVerificationToken.test.ts src/services/emailVerificationTokens.test.ts` — 2 files and 14 token tests passed
- `npm test -- src/routes/auth.test.ts src/services/registerUser.test.ts src/services/passwordHasher.test.ts` — 3 files and 26 registration tests passed
- KAN-64 optional last name: `npm test` passed 47 files and 307 tests; backend typecheck/build passed.
- KAN-64 live Postman: expanded folder passed 10 requests/13 assertions; existing Registration folder plus KAN-64 child passed 18 requests/23 assertions, zero failures. Against fresh local MongoDB `parentsos_kan64_final_test`, observed HTTP statuses were 201 (first-name-only/full-name/blank last name), 400 (missing/blank first name, invalid last-name type, missing age/Terms/Privacy), and 409 (duplicate email). Stored records verified; synthetic addresses and invalid Resend configuration prevented email delivery.
- KAN-66 profile-name editing: added authenticated `PATCH /api/auth/me`, strict name-only updates, blank-surname clearing, and backend/API handoff documentation. `npm test` passed 48 files/329 tests; typecheck/build and `git diff --check` passed. Isolated Newman run passed 14 requests/14 assertions with zero failures on port 4001 and MongoDB `parentsos_kan66_test_20261204`: unauthenticated `401`; login and successful update/readback operations `200`; invalid inputs/protected fields `400`; unapproved origin `403`. Direct database inspection confirmed the updated first name persisted and `lastName` was unset. No email endpoint was called or email sent.

- KAN-65 Calendar pagination: focused tests passed (3 files/39 tests); full suite passed (48 files/344 tests); typecheck/build passed. Newman passed four KAN-65 request scripts/assertions against a temporary loopback mock API; these synthetic `200` results do not represent live backend or Google API verification. Manual Postman testing with an authenticated Google-connected account remains pending.

- KAN-70 Calendar create/update integration: user-reported live Postman verification of event creation and updating succeeded. This pass automated the dedicated test-calendar ID capture and selected-calendar guard in the five-request Postman folder, documented the frontend readiness/authorization flow, and reviewed MongoDB-backed persistence in the model and service. Automated tests mock persistence; no live cross-login/backend-restart persistence check was run in this pass.
- KAN-71 Calendar event deletion: added an authenticated, single-event DELETE API reusing selected-calendar ownership and write-access checks; recurring-series masters are refused. The existing Postman collection targets only the explicitly created KAN-70 dedicated test event. See the subsequent live result above.
- KAN-72 initial deletion-request foundation (superseded): this first version added authenticated request/status APIs and reauthentication; it was replaced by the immediate-deletion update below.
- KAN-72 immediate-deletion update: replaced the pending-request behavior with a transaction that removes the user and account tokens, sessions, OAuth connection records, preferences, and eligible owner-only household data. Co-parent accounts and owners with another accepted adult are rejected without deleting shared data. The old status endpoint and persisted request field were removed; a successful response reports completed active-database deletion. This does not erase backups or change retention policy.

- KAN-65 manual verification update: per user report, the First Page and Next Page Postman requests returned `200 OK` with real Google events; this supersedes the earlier pending manual-test note above.

### Blockers

Shared-household deletion remains blocked. Production retention and backup handling require client confirmation.

Remaining manual checks include two-account invitation, acceptance and removal, Gmail flows, browser verification, provider credential persistence across restarts and direct MongoDB inspection. The frontend /verify-email route and token submission exist in AppRoutes.jsx and VerifyEmail.jsx. Registration verification email delivery was previously confirmed. EMAIL_VERIFICATION_TOKEN_TTL_SECONDS has no default. Transactions require a MongoDB replica set or Atlas. Mocked tests cannot establish live transaction, session-store, index, provider or browser cookie behavior.
