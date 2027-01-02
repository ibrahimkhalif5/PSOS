# Development Log

## 2026-11-16

- Created the initial backend project scaffold for ParentSOS.
- Removed stale prototype files and artifacts from the workspace so the repository matches the clean backend path.
- Installed the foundation dependency set for Express, Prisma, PostgreSQL, dotenv, CORS, Helmet, Morgan, TypeScript, and Vitest.
- Verified the dependency installation with `npm ls --depth=0 --silent`.
- Created the Express app, safe logging layer, environment config, and health endpoint.
- Verified the API responds at `/api/health` using the local development server.
- Added a minimal automated health endpoint test and verified the backend build and test pipeline.
- Team decision changed the database from PostgreSQL/Prisma to MongoDB/Mongoose.
- Removed PostgreSQL/Prisma dependencies, schema, client, and scripts.
- Added configurable MongoDB connection lifecycle and the `npm run db:check` verification script.
- Configured the approved team MongoDB URI in the local ignored `.env` file without adding credentials to the repository.
- Verified `npm run db:check`: MongoDB connection established and status reported as connected.
- Status: MongoDB migration and environment verification are complete.

## 2026-11-25

- Objective: Add the initial User account Mongoose schema and isolated schema-validation tests.
- Files changed: `src/models/User.ts`, `src/models/User.test.ts`, `README.md`, `PROJECT_STATUS.md`, `DECISIONS.md`, `DEVLOG.md`.
- Work completed: Added normalized unique email identity, email/password and Google registration-method support, optional password hashes, verification timestamp, age confirmation, separate versioned terms/privacy consent records, and timestamped documents. Password hashes are excluded from normal query selection; password hashes and registration method are omitted from object/JSON serialization.
- Tests: `npm run typecheck` and `npm run build` passed. `npm test -- src/models/User.test.ts` passed all 10 source model tests. At that time, `npm test` reported 22 tests because Vitest also discovered compiled copies under `dist/`; the 11 source tests (10 User, 1 health) were the unique coverage. Task 2 below records the discovery fix and updated results. Tests use synthetic documents and do not connect to MongoDB.
- Limitations: MongoDB uniqueness is declared through an explicit unique index but was not tested with an insertion; registration, login, email verification delivery, Google Sign-In, and household features remain unimplemented.
- Next task: Review the User model and approve the next account workflow task.

## 2026-11-25 — Task 2: Vitest test discovery

- Issue: Vitest discovered both source tests and their TypeScript build output under `dist/`, doubling the reported test count.
- Fix: Added `vitest.config.ts` to preserve Vitest's default exclusions and exclude generated files under `dist/`.
- Verification: `npm run typecheck` and `npm run build` passed. After building with `dist/` present, `npm exec vitest -- list` found only `src/app.test.ts` and `src/models/User.test.ts`; `npm test` passed 2 files and 11 tests. `git diff --check` passed.

## 2026-11-25 — Task 3: Email/password registration

- Objective: Implement `POST /api/auth/register` without adding login, email delivery, OAuth, or household features.
- Work completed: Added allowlisted input validation, normalized email and name handling, an asynchronous PBKDF2-HMAC-SHA256 password hasher, and a registration service that records server-configured consent versions and timestamps. The endpoint returns safe success and error responses, maps duplicate-key errors to a generic conflict, and requires explicit age and legal-consent confirmations. Added isolated route, service, and hasher tests, plus a Postman collection and local environment template.
- Policy configuration: No approved Terms of Service or Privacy Policy versions are configured. Registration returns `503` until both are configured. README instructions use clearly synthetic development-only values for local Postman testing; they are not approved legal versions and are rejected in production.
- Verification: `npm run typecheck` passed; `npm run build` passed; targeted registration tests passed (3 files, 26 tests); after the build with `dist/` present, `npm test` passed (5 source files, 37 tests) and `npm exec vitest -- list` showed only source tests. Postman JSON files parsed successfully. `git diff --check` passed.
- Safety and limitations: Automated registration tests use mocks/injected persistence and did not connect to MongoDB or create user records. Duplicate handling in automated tests uses a mocked MongoDB duplicate-key error. The developer subsequently confirmed manual Postman verification and registration persistence in MongoDB Atlas. No verification email is sent by this endpoint.
- Next task: Consolidate Postman requests into the master ParentSOS API collection.

## 2026-11-25 — Task 4: Postman collection consolidation

- Objective: Maintain a single feature-organized `postman/ParentSOS.postman_collection.json` without adding requests for unimplemented APIs.
- Work completed: Moved the eight existing registration requests under `Authentication > Registration`, preserved their methods, variable-based URLs, bodies, pre-request email generation, and all eight test scripts. Added a `GET {{baseUrl}}/api/health` request under `Health Check`; its route and response fields were confirmed in `src/routes/health.ts`. Added empty folders for future API features and retained the local Postman environment.
- Verification: Parsed the master collection as JSON; compared the registration request objects against the original and confirmed all eight requests and scripts are identical. Confirmed the health request uses `{{baseUrl}}`, all requested feature folders exist, and collection variables are preserved (the source collection had none). No API requests were executed during consolidation.

## 2026-11-25 — Task 4A: Email-verification token foundation

- Objective: Add an internal token challenge model and generator only; no verification route, email delivery, or Postman request was introduced.
- Files changed: `.env.example`, `DECISIONS.md`, `DEVLOG.md`, `PROJECT_STATUS.md`, `README.md`, `src/config/env.ts`; added `src/models/EmailVerificationToken.ts`, its test, `src/services/emailVerificationTokens.ts`, and its test.
- Security design: Generate 32 cryptographically random bytes and encode as base64url. Hash the raw value with SHA-256 before persistence; `tokenHash` is unique, excluded from normal queries and serialization, and persistence failures return a generic safe error. Challenges reference the User, record `createdAt`, `expiresAt`, and nullable `consumedAt`, and reject already-verified accounts.
- Expiration/indexing: `EMAIL_VERIFICATION_TOKEN_TTL_SECONDS` is required as a positive whole number with no default. The schema declares token-hash and user lookup indexes plus a TTL cleanup index on `expiresAt`. TTL cleanup is asynchronous; future redemption must check expiration itself.
- Verification: `npm run typecheck` and `npm run build` passed. Targeted token tests passed (2 files, 14 tests). After building with `dist/` present, `npm test` passed (7 source files, 51 tests); Vitest discovery listed source tests only. Tests use synthetic users and injected persistence; no MongoDB records or live index behavior were tested.
- Open decisions: The approved token lifetime, resend/replacement behavior, and policy for multiple active challenges remain unresolved. No route or email delivery is implemented. For Task 4B, use a conditional atomic token-consumption update and update `User.emailVerifiedAt` in the same MongoDB transaction so concurrent attempts cannot both succeed or leave a consumed token without a verified account.

## 2026-11-25 — Task 4B: Email verification endpoint

- Objective: Add a transactional email-verification endpoint and a guarded local token issuer without implementing email delivery or a resend workflow.
- Work completed: Added strict request validation and `POST /api/auth/verify-email`. Token consumption and the `User.emailVerifiedAt` update occur in one MongoDB transaction, with no nontransactional fallback. Added a development-only CLI requiring explicit environment/database confirmation and synthetic `.test` accounts, plus six manual Postman requests under `Authentication > Email Verification`.
- Verification: `npm run typecheck` and `npm run build` passed. After the build with `dist/` present, `npm test` passed 9 source test files and 67 tests; `npm exec vitest -- list` showed source tests only. Postman collection/environment JSON parsed, all six requests had test scripts and variable-based URLs, and the eight existing registration requests matched the baseline. `git diff --check` passed.
- Limitations: Manual Postman verification and live MongoDB transaction/rollback behavior remain unverified. Automated tests use mocks and do not write to the configured development database. Email delivery and resend/replacement policy remain unimplemented or undecided.

## 2026-11-25 — Task 4C: Email verification delivery and resend

- Objective: Deliver verification links through Resend after registration and support safe resend requests using the existing token and verification flow.
- Work completed: Added the Resend SDK integration, environment-based API key/sender/frontend URL configuration, text and HTML email content, and HTTPS validation for production links. Registration now attempts delivery after creating the account; provider failures are logged generically without changing the existing account-created response. Added `POST /api/auth/resend-verification`, which normalizes the email and always returns the same `202` response for valid inputs. It uses a 60-second cooldown based on recent active challenges and an in-process guard for concurrent requests. Existing unexpired challenges remain independently usable. Added the Postman request and an optional local registration-email override while retaining synthetic automatic addresses by default.
- Verification: `npm run typecheck` and `npm run build` passed. With `dist/` present, `npm test` passed 11 source test files and 80 tests; `npm exec vitest -- list` discovered source tests only. Focused delivery/resend tests passed (3 files, 37 tests). Postman JSON and request/environment structure were validated.

## 2026-11-30 — Resend verified sender configuration

- Objective: Use the verified `notifications@parentsos.ai` sender consistently for account verification and household invitation emails.
- Work completed: Replaced the legacy `EMAIL_FROM` lookup with validated `RESEND_FROM_EMAIL`; plain addresses are formatted with the `ParentSOS` display name, while valid preformatted senders are preserved. Startup now rejects a missing/malformed sender when Resend is configured and in production. Updated `.env.example` and the existing Resend manual verification documentation; the private local `.env` value was retained and not displayed.
- Tests: Added sender formatting/configuration assertions and updated mocked delivery tests for both email templates. No tests send real email.
- Verification: Focused Resend/account/invitation tests passed (7 files, 77 tests); `npm run typecheck` and `npm run build` passed; `npm test` passed 47 files and 301 tests. `git diff --check` passed. Tests use mocked email delivery and sent no real messages.
- Manual verification: A real registration verification email was subsequently received from the configured Resend sender. The frontend `/verify-email` route and token-submission flow remain unimplemented; automated tests use mocks and do not contact Resend or the development database.

## 2026-11-25 — Task 5: Email login, logout, and sessions

- Objective: Add email/password login, current-user lookup, logout, and persistent server-managed sessions without changing the frontend or existing account workflows.
- Work completed: Reused the PBKDF2 password format with constant-time verification; added verified email/password account authentication, generic invalid-credential responses, session regeneration, safe `/api/auth/me` profiles, and idempotent logout. Sessions use `connect-mongo` with a 24-hour lifetime and an HttpOnly cookie. CORS is restricted to the configured frontend origin; login/logout reject unapproved browser origins. Added required `SESSION_SECRET` and `FRONTEND_ORIGIN` configuration guidance.
- Postman: Added five login/logout requests with assertions and variable-based URLs. The local environment includes blank `loginEmail` and `loginPassword` values for the developer to populate with an existing verified account; no credentials were added. Collection/environment JSON and request scripts were validated, but requests were not sent.
- Verification: `npm run typecheck` passed; `npm run build` passed; after building with `dist/` present, `npm test` passed 13 source test files and 98 tests. Session tests mock the Mongo store with Express MemoryStore and do not connect to or write to the development database.
- Limitations: Live MongoDB session persistence and manual Postman verification are pending. Netlify and separately hosted API deployments may encounter browser third-party-cookie restrictions; a same-site custom domain or same-origin reverse proxy is documented as the preferred topology. Google Sign-In, password recovery, and household features remain unimplemented.

## 2026-11-25 — Task 6: Household setup

- Objective: Implement the first household model and authenticated create/retrieve APIs from the December 4 demo's household setup page.
- Work completed: Added a separate `Household` model with an immutable `ownerUserId` reference and a unique owner index. Slide 13 fields—household name, city/province, and postal code—are optional; no child or full street-address data is stored. Added strict input validation, session-derived ownership, conflict handling for existing/racing household creation, and `GET /api/households/me` scoped to the current session. No family-member, membership, or invitation features were added.
- Postman: Added Create Household, Get My Household, and Create Duplicate Household requests with example data from the fictional demo and response assertions. They reuse the login session cookie; the manual sequence is **Login → Create Household → Get My Household → Create Duplicate Household**. Requests were not executed.
- Verification: `npm run typecheck` passed; `npm run build` passed; after building with `dist/` present, `npm test` passed 17 source test files and 117 tests. Model, service, and route tests use validation or mocks and did not connect to the development database.
- Limitations: Live MongoDB persistence and unique-index duplicate insertion, plus manual Postman verification, remain pending. Co-parent invitations, household membership, and family-member records remain future tasks.

## 2026-11-25 — Session 09: Family member management

- Objective: Add household-scoped family-member CRUD using the existing authenticated owner-to-household flow.
- Work completed: Added a separate `FamilyMember` model linked to one household. Name is required; nickname, relationship category, and school are optional, following Slides 16–17. Relationship values cover child, partner, parent, self, and other. No DOB, street address, child User account, or global name deduplication was added. All member queries, updates, and deletes include the resolved household ID; missing or inaccessible members return the same not-found response. The shared household resolver is the extension point for future accepted co-parent memberships.
- Postman: Added Add, List, Get, Update, and Delete requests under Family Members. Add captures `familyMemberId` automatically; subsequent requests reuse it and the existing login cookie. Requests were not executed.
- Verification: `npm run typecheck` passed; `npm run build` passed; after building with `dist/` present, `npm test` passed 21 source test files and 141 tests. Tests use synthetic documents and mocks without connecting to the development database.
- Limitations: Manual Postman verification and live MongoDB persistence/household-isolation checks remain pending. Co-parent membership/invitations and linked-item merge/removal behavior are outside this task.

## Session 10: Gmail OAuth integration

- Objective: Add authenticated Gmail OAuth authorization-code flow, encrypted credential storage, mailbox label listing, connection status, and disconnect without implementing Google Sign-In, Calendar, or message processing.
- Work completed: Added a user-owned `GmailConnection` model with a globally unique Google mailbox address, AES-256-GCM encrypted access/refresh tokens, lazy Google configuration validation, session-bound one-use OAuth state, Gmail profile/scope validation, labels retrieval, reconnect-required handling, and best-effort Google revocation with local deletion. OAuth callback query logging is suppressed and responses are non-cacheable. Added a local-only browser login/consent helper and safe Postman requests for list, labels, and disconnect.
- Documentation: Added the Google Cloud test-audience, test-user, Web OAuth client, redirect URI, readonly scope, encryption-key setup, browser sequence, Postman sequence, and cross-site cookie limitation.
- Verification: `npm run typecheck` passed; `npm run build` passed; `npm test` passed 27 source test files and 169 tests. All tests use mocks or synthetic model documents; they do not call Google or write to MongoDB.
- Limitations: Google OAuth credentials are not configured in the local environment, so real browser consent, live token encryption in MongoDB, Gmail labels, and Postman requests remain pending. Google testing-mode refresh tokens for external apps may expire after seven days.

## Session 11: Google Calendar integration

- Objective: Add optional, user-owned Google Calendar read access using the existing Google OAuth client, encrypted-token utility, and authenticated session infrastructure while preserving Gmail independence.
- Work completed: Added a separate Calendar connection model and callback/state, requested only Calendar list/events read scopes plus account email identity, and implemented connection listing, available-calendar retrieval, selected-calendar persistence, capped upcoming-event reads, reconnect-required handling, and local-only Calendar disconnect. Calendar credentials and selection remain separate from Gmail; Calendar disconnect never revokes shared Google authorization. Extended the local browser helper and master Postman collection with Calendar consent support and six authenticated API requests.
- Documentation: Added the Calendar API contract, Google Cloud callback/scope setup, browser/Postman test sequences, and read-only/privacy limitations. No Calendar write scopes or event mutations were added.
- Verification: `npm run typecheck` and `npm run build` passed. Focused Calendar/Gmail regression tests passed (12 files, 59 tests); the full suite passed (33 files, 201 tests). `git diff --check` and Calendar Postman JSON/request-variable checks passed. Tests use Google and database mocks and do not verify live OAuth or MongoDB persistence.
- Limitations: Google OAuth credentials are not configured locally; real consent, Calendar API access, live MongoDB persistence, and Postman requests remain pending. Google-wide revocation is intentionally not attempted on Calendar-only disconnect because it could disrupt Gmail.

## Session 12: Co-parent invitations and shared household access

- Objective: Add owner-managed, secure co-parent invitations and let one verified co-parent share household and family-member access without sharing personal Google integrations or changing household ownership.
- Work completed: Added minimal invitation and membership models, seven-day single-use invitations stored as token hashes, Resend delivery with token in the URL fragment, verified-email acceptance, owner-only invitation administration/removal, and per-request shared household access for accepted co-parents. Household and Family Member APIs now resolve owner or accepted membership from the authenticated session; removed memberships lose access immediately. Existing accounts and household/member data are retained, and Google integration code remains unchanged.
- Postman: Added the **Co-parent Invitations** folder to the master collection with owner/co-parent login, invitation creation/list/cancel, acceptance, shared access checks, removal, and revocation assertions. Added blank local environment variables only; no credentials or invitation token values are stored.
- Documentation: Updated README with the owner/co-parent permission model, endpoint/error contracts, cookie and token-fragment behavior, Resend configuration, and a two-account Postman sequence.
- Verification: `npm run typecheck` and `npm run build` passed; `npm test` passed 39 source test files and 237 tests. Postman JSON and all invitation scripts parsed, request ordering/ID capture/private blank variables were verified, and `git diff --check` passed. Tests use database/email mocks and do not call MongoDB or Resend.
- Limitations: Automated tests mock database and email delivery. Live MongoDB transaction/index behavior, Resend delivery, and two-account Postman verification require a configured disposable/development database and controlled email inboxes.

## 2026-11-26 — Development-only household invitation issuer

- Objective: Enable local Postman testing when Resend's development sender cannot deliver to the co-parent test address.
- Work completed: Added `households:issue-invitation`, a CLI restricted to explicit development mode and an interactive `CONFIRM` for the configured development database. It verifies the owner household, delegates invitation eligibility/token hashing/expiry to the existing service, skips Resend, and prints the raw token once after database disconnection. Normal HTTP invitation delivery and verified-session acceptance are unchanged.
- Documentation: Added the exact PowerShell invocation, local Postman token handling, and acceptance/shared-access/removal sequence to README. The tracked environment keeps `invitationToken` blank.
- Verification: `npm run typecheck` and `npm run build` passed; focused issuer/service tests passed (2 files, 18 tests); full `npm test` passed (40 files, 243 tests). All persistence/email behavior in tests is mocked.
- Limitations: Live CLI execution and Postman acceptance/removal remain pending confirmation against an approved development database; no Resend request is made by this CLI.

## Session 13: Gmail sender discovery and selection preferences

- Objective: Let each Gmail connection owner discover bounded recent senders, search Gmail labels, and save explicit sender/label sources for future monitoring without reading message content.
- Work completed: Added bounded sender discovery using Gmail message metadata and only the `From` header, case-insensitive local matching, normalized-email deduplication, continuation tokens, and rate-limit/reconnect handling. Added searchable label results and per-connection sender/label preferences with input normalization, account-owned label validation, and preference retention across reconnect status changes. Empty selections match nothing; combined sender/label selections use union semantics. No monitoring, body/attachment reads, or summary processing was added.
- Postman: Added sender/label search and preference save/get/update/clear requests under **Gmail Integration**, using `gmailConnectionId` and synthetic example values.
- Documentation: Updated README with the Slide 22 selection behavior, search bounds/limitations, API errors, preference semantics, Postman sequence, and frontend handoff.
- Verification: `npm run typecheck` and `npm run build` passed; `npm test` passed 41 source test files and 265 tests. Postman collection JSON and scripts parsed, request variables/assertions were checked, and `git diff --check` passed.
- Limitations: Real Gmail/provider and manual Postman checks are not part of automated tests; sender search is limited to paged, recent message metadata.

## Session 14: Summary preferences

- Objective: Let each authenticated parent independently configure daily or weekly summary frequency, local delivery time, time zone, weekday, and pause state.
- Work completed: Added a unique per-User preference record, strict full-replacement validation, authenticated GET/PUT APIs, and deterministic next-occurrence previews with IANA time-zone and daylight-saving handling. Paused settings return no preview; no scheduler or email delivery is started.
- Product assumption: Slide 26 shows weekly Monday at 18:00 in `America/Toronto` but says defaults and pause behavior require client confirmation. Those values are used as illustrative defaults, with summaries paused by default; confirm with the client before enabling delivery defaults.
- Postman: Added default retrieval, daily save/get, weekly change, pause, and resume requests with assertions plus synthetic local-environment and collection variables under **Summary Preferences**.
- Documentation: Added endpoint contract, defaults/assumptions, DST preview rules, Postman sequence, and frontend handoff to README.
- Verification: `npm run typecheck` and `npm run build` passed; `npm test` passed 45 files and 281 tests. Postman request names, body JSON, variables, and assertions parsed; `git diff --check` passed.

## Session 15: Dashboard and setup status

- Objective: Provide a session-scoped dashboard combining existing account, household, integration, and summary preference state.
- Work completed: Added a read-only dashboard service and authenticated `GET /api/dashboard/me`. It uses current household access, member counts, per-User Gmail/Calendar connections, and summary preference previews without provider calls or a dashboard model. Removed or pending co-parents receive no shared-household data.
- Setup rules at initial implementation followed Slide 27: a verified account was the only required setup step. UAT-107 / AC22 clarifies that a verified account must also be associated with a household; family members, integrations, and preferences remain optional. Future ingestion/action sections return explicit `not_implemented` states rather than fabricated empty activity.
- Postman: Added owner, active co-parent, and unauthenticated dashboard requests with response assertions.
- Documentation: Added response contract, owner/co-parent rules, completion criteria, incomplete-user and completed-owner response examples, and frontend mapping guidance.
- Verification: `npm run typecheck` and `npm run build` passed; `npm test` passed 47 files and 295 tests. Dashboard Postman requests, scripts, session sequence, and environment JSON validated; `git diff --check` passed.

## KAN-64: Optional last name in registration

- Work completed: Made `firstName` required and `lastName` optional in registration validation, persistence, the User schema, authenticated profiles, dashboard display names, and co-parent status serialization. Missing and whitespace-only last names are omitted; existing full-name accounts remain unchanged. Updated backend documentation and the master Postman collection; React work is assigned to Ibrahim.
- Preserved: Age confirmation, required Terms/Privacy acknowledgements, password rules, email verification, session authentication, and existing full-name profiles.
- KAN-12 follow-up: Align acceptance criteria with required first name and optional last name. The in-app Privacy Policy currently claims neither name is required; that approved/legal copy and its policy version need review before it is changed.
- Verification: `npm test` passed 47 files and 307 tests; `npm run typecheck` and `npm run build` passed. The expanded KAN-64 Newman folder passed 10 requests/13 assertions; the existing Registration folder plus KAN-64 child passed 18 requests/23 assertions with zero failures.
- Live KAN-64 Postman evidence: Used the existing local environment and master collection. First-name-only, full-name, and blank-last-name registrations returned `201`; missing/blank first name, invalid last-name type, missing age confirmation, missing Terms acceptance, and missing Privacy acceptance returned `400`; duplicate email returned `409`. Responses remained `data.user: { id, email, emailVerified }` and validation failures returned their respective field details.
- Persistence evidence: Ran against fresh local MongoDB database `parentsos_kan64_final_test` with zero matching test accounts before the run. Six KAN-64 synthetic registrations (two runs of the folder) and one synthetic existing-registration regression account were stored. Stored-name checks confirmed omitted/blank last names were absent and full names retained; age, consent, password-hash, and unverified-account fields were checked. No real accounts were modified.
- Email/environment isolation: Requests used reserved `.invalid` addresses and the backend process used a deliberately invalid Resend key; delivery attempts failed and no verification emails were delivered. The private Postman environment was loaded but not saved or edited; no private environment values or `.env` values were displayed.
- Frontend handoff for Ibrahim: Keep `firstName` required; make `lastName` optional; omit blank values from registration payloads; handle an absent `lastName` in authenticated profiles and display names. Registration responses remain unchanged and do not return either name. Frontend changes are out of backend scope; the three uncommitted KAN-64 client edits authored during the previous task were reviewed and restored to their original state.

## KAN-66: Basic profile name editing

- Work completed: Added authenticated `PATCH /api/auth/me` for partial `firstName` and `lastName` updates. The route reuses the MongoDB-backed session and safe profile serializer; blank `lastName` is removed, omitted fields are preserved, and all fields outside the two-name allowlist are rejected.
- Security and validation: Requires an authenticated session and the existing authorized-origin guard. Blank/non-string `firstName`, non-string `lastName`, empty updates, and protected or unknown fields return `400 VALIDATION_ERROR`; unapproved origins return `403 ORIGIN_NOT_ALLOWED`.
- API handoff for Ibrahim: Continue using the current session; PATCH only changed name fields and consume the returned `data.user`. `firstName` is required/non-empty, `lastName` is optional and can be cleared with an empty string. No frontend files were changed.
- Postman: Added `Authentication > KAN-66 - About You Profile Name Editing` with unauthenticated, partial-update, persistence-readback, clear-surname, validation, mass-assignment, and origin scenarios. It uses `kan66TestEmail` and `kan66TestPassword` variables; no private environment values are embedded.
- Verification: `npm test` passed 48 files and 329 tests; `npm run typecheck` and `npm run build` passed. Newman passed all 14 requests and 14 assertions with zero failures against the isolated local database `parentsos_kan66_test_20261204`; `git diff --check` passed.
- Live API results: Unauthenticated PATCH returned `401`; login returned `200`; first-name update/readback, last-name update/readback, surname clear/readback, and final profile readback returned `200`; blank first name, invalid last-name type, protected fields, and empty update returned `400`; unapproved origin returned `403`. Direct MongoDB inspection confirmed `firstName` persisted, `lastName` was unset, and the synthetic account remained verified. No registration or email-delivery endpoint was called.

## KAN-65: Google Calendar event pagination

- Root cause: The Calendar route accepted and clamped `maxResults` to 10, and the Google fields selector omitted `nextPageToken`; clients could not request larger bounded pages or continue pagination.
- Work completed: Kept `maxResults` as the page-size parameter (default 10, maximum 100), added RFC3339 `timeMin`/`timeMax` validation and Google `pageToken` forwarding, and returned `data.nextPageToken` only when another page exists. Preserved `data.events`, selected-calendar authorization, chronological ordering, recurring-event expansion, and the existing read-only event fields. Invalid Google continuation tokens return `400 CALENDAR_PAGE_TOKEN_INVALID`. Calendar event query strings are excluded from request logs.
- Postman and handoff: Added four ready-to-send requests under `KAN-65 - Calendar Event Pagination`: list connections, get selected calendars, get first event page, and get next event page. Collection scripts set the date window and carry the connection, calendar, and continuation token between requests. Updated the API contract and Ibrahim's pagination instructions in the README.
- Verification: Focused Calendar tests passed (3 files, 39 tests); full backend suite passed (48 files, 344 tests); `npm run typecheck`, `npm run build`, collection JSON/script parsing, and `git diff --check` passed. Newman passed all four KAN-65 request scripts/assertions against a temporary loopback mock API (four `200` mock responses, zero failures), including continuation-token handoff.
- Limitations: No live Calendar API/Postman request or MongoDB persistence test was executed. The Newman run used synthetic mock responses, not the backend or a Google-connected account. Manual verification with an authenticated local Postman session and a selected calendar remains pending; no Google OAuth credentials were configured or exposed.

## KAN-70: Calendar create/update integration polish

- Postman: Removed the private-environment test-calendar ID requirement. The five-request KAN-70 flow now captures the eligible connection ID, requires exactly one calendar with the dedicated test name and a `writer`/`owner` role, confirms it is selected before writes, and captures the created event ID for the update request. Collection variables are only a test-flow convenience; normal API usage does not depend on Postman scripts or test variables.
- Frontend handoff: Documented the one-time explicit Calendar write-consent and calendar-selection flow, session-cookie/authorized-origin requirements, connection readiness fields, create/update contracts, and recovery from reconnect, missing write permission, uneditable calendars, or missing selection.
- Persistence review: Selected calendar IDs and granted OAuth scopes are stored on the MongoDB Calendar connection; OAuth access/refresh credentials are encrypted and omitted from normal serialization. These values are not session-only and persist when the service reconnects to the same database with the configured encryption key. No live database restart check was run in this pass; automated persistence tests use mocks.
- Verification results: Focused Calendar tests passed (5 files/64 tests); all five KAN-70 requests and their Postman scripts parsed, with no environment-only test-calendar variable; typecheck/build passed. Automated persistence tests use mocks, and no live cross-login/backend-restart persistence check was run.

## KAN-71: Google Calendar event deletion

- Work completed: Added authenticated `DELETE /api/integrations/calendar/connections/:id/events/:eventId?calendarId=...`, reusing the owned connection, selected calendar, recorded `calendar.events` grant, and current Google writer/owner checks. The route checks the requested event, blocks recurring-series master deletion, deletes only the specified event, and returns `204`.
- Safety and handoff: Request logging excludes calendar event paths. The KAN-71 Postman request requires the connection, verified dedicated test-calendar ID, and event ID captured by the KAN-70 test flow; live deletion was not run during this task.

## KAN-72 initial implementation: deletion-request foundation (superseded)

- Work completed: Added authenticated `POST` and `GET /api/auth/account-deletion` endpoints. Requests require explicit confirmation and a predefined reason; email/password users re-enter their current password, while Google-only users need authentication within five minutes. Household scope is restricted to the primary owner.
- Data safety: The request is private on the User record and stored atomically to prevent duplicate submissions. Responses always report `deletionCompleted: false`; no account, household, integration, session, or backup data is removed. Rate limiting and authorized-origin protection are applied to the write endpoint.
- Frontend/Postman handoff: Documented request/status contracts, credentialed-session use, owner and reauthentication errors, pending state, and the isolated synthetic-account Postman flow. The proposed 30-day account deletion, 90-day backup expiration, and household/co-parent lifecycle remain policy blockers; no erasure worker or cancellation endpoint is implemented.

## KAN-72 update: immediate development/test deletion

- Replaced the request-only operation with transactional active-database deletion through the existing `POST /api/auth/account-deletion` endpoint. Success reports `deletionCompleted: true`, clears the session, and allows re-registration with the same email. The obsolete GET status endpoint and persisted request field were removed.
- Cleanup removes the User, verification and reset tokens, all MongoDB sessions, Gmail/Calendar connection records, summary preferences, user memberships/invitations, and an isolated owner household with its family members and household records. Google data is not changed or revoked.
- Safety: requests from active co-parents are rejected; owners with an accepted co-parent are blocked without data changes. Google-only accounts still require recent authentication. This is active-database deletion for local development/testing only; backups and production retention remain separate.
- Postman now provides the disposable registration → verification → login → household/data setup → delete → old-session/credential/token checks → same-email re-registration → fresh-household sequence. Tokens and test credentials stay in a private local environment.

## 2026-12-26 — PPRRF 2.5 Phase 1 (KAN-6 / KAN-67)

- Added owner-only creation, cursor listing and original retrieval for manual sources. Approval on every submission and Unicode limits are provisional development safeguards. The approval record is separate from registration consent.
- Enforced a household-scoped unique key for kind and line-ending-normalized text. Source creation increments the household document version inside the transaction so deletion conflicts with concurrent inserts. Eligible KAN-72 cleanup includes sources.
- Added focused validation, service, HTTP and deletion tests plus 15 Postman requests. A logging regression test caught a mounted router path mismatch. The access log filter now uses the original URL to exclude source requests.
- On a temporary replica set, five concurrent equivalent submissions produced one creation and four conflicts. Forced deletion failure restored the account and originals. Concurrent deletion left zero sources in the deleted household and preserved the other household's source.
- All 15 live Postman requests passed with zero failures, errors or skipped tests. The previous 561 backend tests, typecheck and build passed on the same application code.
- Proposed for KAN-13 is one **Add Information** interface with **Quick note** and **Write a document** modes, optional attachments in either mode, and file-only submission. Keep parent-provided context separate from the original document contents for future AI extraction.

## 2026-12-26 — KAN-82 secure household attachments

- Stages A and B added private local/S3 storage, durable MongoDB cleanup, approved owner-only multipart submissions, PDF/image/XLSX validation, mandatory ClamAV checks and authorized downloads. No extraction or live AWS operations.
- Stage C added fresh synthetic fixtures and 22 ordered Desktop requests. The file-only originals change on every preparation. A local manifest supplies the expected PDF SHA-256. Both KAN-67 list tests now require zero attachments on text-only sources.
- The full suite passed 605 tests across 68 files. The separate HTTP harness initially saw a connection reset with file-backed Supertest bodies. Preparing the bytes before submission allowed all 22 requests and 23 assertions to pass without changing the API or assertions. The harness uses isolated MongoDB and storage, injected sessions and a scanner double.
- Typecheck and build passed. No live ClamAV or Desktop run yet. README covers Windows scanner configuration, frontend contracts and the manual sequence. Two moderate audit findings trace to the same MongoDB driver advisory. Dependency updates were deferred.

## 2026-12-27 — KAN-82 Postman Free and local verification

- Fixture preparation now embeds the run ID, PDF size and SHA-256 in a local collection. Import the fresh copy before each run. No iteration data file is needed.
- Two isolated runs passed. The developer then verified real ClamAV and local storage in Postman Desktop Free with 22 requests and 23 assertions passing, no failures, errors or skips. AWS and frontend verification remain pending.

## 2026-12-28 - PPRRF 2.5 / KAN-83 A-E and F1

- Integrated explicit Gmail monitoring, bounded manual and optional automatic metadata sync, deduplicated Source references and separately approved on-demand content with scanned attachments. The worker defaults off.
- F1 fixed unchanged preference saves hiding Sources, Gmail request logging and lost Retry-After and reconnect information on content failures. Kept the privacy boundary at the first whole second at or after approval. Exact local checks and bounded overlap remain in place.
- Passed 93 focused tests and one complete run of 694 tests in 75 files, typecheck and build. Verified offline Postman scripts, the synthetic PDF hash and isolated setup and shutdown. [Live verification](./KAN83_LIVE_TEST.md) is pending. No live mailbox, production service or application database operations. Frontend integration, product decisions, deployment and sign-off remain open.

## 2026-12-29 - KAN-83 F2 backend delivery

- The developer confirmed all 27 Postman Desktop requests, including expected denials, using synthetic messages in an existing controlled Gmail mailbox. The mailbox was not empty or dedicated. Live checks covered Google OAuth, monitoring approval, sender and label precedence, unrelated mail exclusion, manual sync, deduplication, Source listing and detail, per-message approval and withdrawal, text retrieval, automatic polling and monitoring deactivation.
- Request 18 initially returned 404. The opaque ID now binds the Source, MIME path and part ID. Only the latest authorized Gmail read supplies the external attachment ID for download. The live PDF download passed real ClamAV scanning and both Postman and independent PowerShell SHA-256 checks.
- Final backend regression passed 696 tests in 75 files, including four disposable replica-set suites. Typecheck, build and whitespace checks passed. Frontend integration and production rollout remain pending. Resolve consent, retention, co-parent visibility and notification decisions with the client. Production Google OAuth verification is still required.

## 2026-12-29 - KAN-83 approved display fields

- Added subject, sender name and address, sent and received times and match category to approved content using existing reads. The previous 27 live requests at `3a1d57a` predate these fields. See README for the short pending frontend check.
- The final full run passed all 700 tests across 76 files without code changes. The first run passed 699 of 700. The timing-sensitive Gmail sync concurrency test passed in both the isolated 29-test rerun and the final suite. Typecheck, build, whitespace checks, 254 Postman script syntax checks and offline contract simulations passed.
