# Project Status

## Milestone: PPRRF 2.3/2.4 — December 4, 2026

### Completed

- [x] Initial User account Mongoose schema and focused schema-validation tests added
- [x] Vitest excludes generated tests under `dist/`
- [x] Email/password registration endpoint implemented and automated-test verified
- [x] Email-verification token model and internal generation foundation implemented
- [x] Email-verification endpoint implemented and automated-test verified
- [x] Resend transactional email delivery and generic resend endpoint implemented
- [x] Email/password login, current-user, logout, and MongoDB-backed sessions implemented
- [x] Household model and authenticated create/retrieve APIs implemented
- [x] Household-scoped family-member CRUD implemented
- [x] User-owned Gmail OAuth connection, labels, and disconnect APIs implemented
- [x] Bounded Gmail sender discovery, searchable labels, and per-connection preferences implemented
- [x] User-owned Google Calendar read-only connection, calendar selection, and upcoming-event APIs implemented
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

The backend foundation and account workflows are implemented, including email verification, MongoDB-backed sessions, household/family-member APIs, owner-managed co-parent invitations/shared household access, and separate user-owned Gmail and Google Calendar integrations. Gmail now supports bounded recent-sender discovery, searchable labels, and per-connection sender/label preferences; this does not start message monitoring or read bodies/attachments. Summary preferences are private to each User, with a calculated local-time next-delivery preview; no delivery scheduler or email sending is implemented. The authenticated dashboard combines stored setup and connection state, while unimplemented activity sections are explicitly marked unavailable. Both Google integrations use encrypted credentials and remain independent; Calendar currently provides read-only calendar selection and upcoming-event retrieval. Co-parent invitations require a verified account with a matching email and do not grant access before single-use acceptance. Live Google provider access and manual Postman verification remain pending for this feature; Google OAuth credentials are not configured locally. Manual Resend delivery, verification-link/invitation acceptance, session verification, live household/family-member persistence, and two-account Postman verification also remain pending. Google Sign-In, Calendar write access, background synchronization, and email-body processing are not implemented.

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
- `npm test` — 21 source test files and 141 tests passed after building with `dist/` present
- `npm exec vitest -- list` — discovered only source tests; no compiled tests under `dist/`
- `npm test -- src/models/EmailVerificationToken.test.ts src/services/emailVerificationTokens.test.ts` — 2 files and 14 token tests passed
- `npm test -- src/routes/auth.test.ts src/services/registerUser.test.ts src/services/passwordHasher.test.ts` — 3 files and 26 registration tests passed

### Blockers

Manual Postman verification of login/logout, household APIs, family-member CRUD, co-parent invitation/acceptance/removal, Gmail and Calendar APIs, Resend delivery, and MongoDB inspection of verification transactions and household/member/integration persistence are pending. Google OAuth credentials/test-user consent are not configured. `EMAIL_VERIFICATION_TOKEN_TTL_SECONDS` has no default. Transaction execution requires a MongoDB replica set or Atlas; automated tests mock persistence and do not establish live transaction, session-store, unique-index, Google provider, email delivery, or browser cookie behavior.
