# Project Status

## Milestone: PPRRF 2.3/2.4 — December 4, 2026

### Completed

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
- [x] User-owned Google Calendar read-only connection, calendar selection, and bounded paginated event APIs implemented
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

The backend foundation and account workflows are implemented, including email verification, MongoDB-backed sessions, household/family-member APIs, owner-managed co-parent invitations/shared household access, and separate user-owned Gmail and Google Calendar integrations. Parent registration requires a first name and accepts a missing or blank last name; existing full-name accounts remain supported. KAN-12 acceptance criteria should be aligned with this rule. The in-app Privacy Policy currently says neither name is required, so its approved wording and policy version need review before changing that legal copy. Gmail now supports bounded recent-sender discovery, searchable labels, and per-connection sender/label preferences; this does not start message monitoring or read bodies/attachments. Summary preferences are private to each User, with a calculated local-time next-delivery preview; no delivery scheduler or email sending is implemented. The authenticated dashboard combines stored setup and connection state, while unimplemented activity sections are explicitly marked unavailable. Both Google integrations use encrypted credentials and remain independent; Calendar supports selected-calendar read-only event retrieval with bounded pagination and date-range filters. Co-parent invitations require a verified account with a matching email and do not grant access before single-use acceptance. Live Google provider access and manual Postman verification remain pending for this feature; Google OAuth credentials are not configured locally. A real registration verification email was received from Resend, but the frontend `/verify-email` route/token-submission flow and co-parent invitation acceptance remain pending manual verification. Session verification, live household/family-member persistence, and two-account Postman verification also remain pending. Google Sign-In, Calendar write access, background synchronization, and email-body processing are not implemented.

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

### Blockers

Manual Postman verification of login/logout, household APIs, family-member CRUD, co-parent invitation/acceptance/removal, Gmail and Calendar APIs, and MongoDB inspection of verification transactions and household/member/integration persistence are pending. Registration verification email delivery has been manually confirmed; the frontend verification route/token-submission flow remains unimplemented. Google OAuth credentials/test-user consent are not configured. `EMAIL_VERIFICATION_TOKEN_TTL_SECONDS` has no default. Transaction execution requires a MongoDB replica set or Atlas; automated tests mock persistence and do not establish live transaction, session-store, unique-index, Google provider, email delivery, or browser cookie behavior.
