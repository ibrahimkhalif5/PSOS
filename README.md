# ParentsOS

ParentsOS (ParentSOS) is a family coordination web application with a React/Vite frontend and a Node.js, TypeScript, Express, and MongoDB backend.

## System overview

- **Frontend:** React/Vite provides account, household, family, calendar, connected-account, and dashboard experiences. In production, Express serves the built frontend; browser API requests use `/api` and the authenticated session cookie.
- **Backend:** Express validates requests, enforces session and household access, and uses Mongoose to read and write application data.
- **Database and sessions:** MongoDB stores user accounts, households, family-member profiles, co-parent invitations and memberships, Google connection metadata, preferences, and server-side sessions.
- **External services:** Google Identity Services handles Google sign-in. Separate OAuth connections provide user-authorized Gmail metadata and Google Calendar access. Resend delivers account verification, password-reset, and household-invitation email.

## Current capabilities

- Email/password and Google sign-in, email verification, password reset, and secure MongoDB-backed sessions.
- Household creation, household-scoped family-member management, and owner-managed co-parent invitations and access.
- Separate, user-owned Gmail and Google Calendar connections. Gmail access is used for bounded sender/label metadata; Calendar access supports selected calendars and events, with event writes requiring additional consent.
- A dashboard with household and connection summaries, setup progress, family profiles, and Family Insights based on selected Calendar events.
- Profile management and guarded account deletion with household-access restrictions.

## Features not yet available

Shared task management, document uploads and processing, AI document analysis, a persistent notification center, and scheduled family-summary delivery are not implemented. Summary timing preferences can be saved, but delivery is not scheduled or active.

## Starter installation guide

### Prerequisites

- Node.js 22.13 or newer
- npm
- Access to the approved MongoDB development database

### Install

```powershell
git clone https://github.com/ibrahimkhalif5/PSOS.git
cd PSOS
npm install
npm ci --prefix client
```

### Configure environment

Create a local environment file from the template:

```powershell
Copy-Item .env.example .env
```

Set `MONGODB_URI` in `.env` to the approved development MongoDB connection string. Production requires a non-local MongoDB URI. Configure `VITE_API_BASE_URL` at frontend build time with the HTTPS backend origin and set `FRONTEND_ORIGIN` to the deployed frontend origin. Keep `.env` private; it is ignored by Git and must never be committed.

Set `SESSION_SECRET` to a random value of at least 32 bytes. Generate one locally with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Copy the result into `.env`; do not commit or share it. `FRONTEND_ORIGIN` must be the exact frontend origin (scheme, host, and optional port, with no path). It defaults to `http://localhost:3000` outside production; set it explicitly for deployment.

To run the frontend locally at `http://localhost:5173`, start the backend with `FRONTEND_ORIGIN` set for that process and use Vite's port override in a second PowerShell terminal. Run both commands from the repository root.

```powershell
$env:FRONTEND_ORIGIN = 'http://localhost:5173'
npm.cmd run dev
```

```powershell
npm.cmd --prefix client run dev -- --port 5173
```

The API stays at `http://localhost:4000`. Use `http://localhost:5173` for the Postman `frontendOrigin` and for frontend links in the private `FRONTEND_VERIFICATION_URL`, `FRONTEND_PASSWORD_RESET_URL` and `FRONTEND_INVITATION_URL` settings when testing those flows.

### Verify the setup

Run the MongoDB connection check, type check, build, and tests:

```powershell
npm run db:check
npm run typecheck
npm run build
npm test
```

The build command creates the React frontend in `client/dist` and compiles the API into `dist`. Install frontend dependencies with `npm ci --prefix client` before building.

## Railway deployment

The Railway configuration builds both the React frontend and Express API in one service. The service serves the frontend at `/`, supports client-side routes such as `/about`, and keeps API endpoints under `/api`. The frontend uses the same deployed origin for API calls unless `VITE_API_BASE_URL` is explicitly set.

Set the Railway backend variable `FRONTEND_ORIGIN` to the exact public origin assigned to this service (for example, `https://psos-production.up.railway.app`). Keep the health check path set to `/api/health`.

## Continuous integration

GitHub Actions runs the `CI` workflow on pushes to branches and on pull requests targeting `main`. It installs dependencies from both lockfiles, runs backend type-checks, tests, and build, then runs frontend tests, lint, and build. CI does not require production credentials or a live MongoDB database.

View results in the repository's **Actions** tab or in the **Checks** section of a pull request. If a check fails, inspect the failed step, run the corresponding command locally from the repository root or `client/`, fix the issue, and push the update. These checks provide automated validation for pull requests targeting `main`; branch protection must be enabled separately to require them before merging.

### Run the API

Start the development server:

```powershell
npm run dev
```

The API listens on `http://localhost:4000`. Verify it with:

```powershell
curl.exe http://localhost:4000/api/health
```

The health response reports the application status and MongoDB connection state. The [`ParentSOS API` Postman collection](./postman/ParentSOS.postman_collection.json) contains the health request and is the master collection for current and future API requests.

## Email/password registration

`POST http://localhost:4000/api/auth/register` creates an unverified email/password account. It requires a non-empty `firstName`, `email`, a password that meets the policy below, `ageConfirmed: true`, `acceptTermsOfService: true`, and `acceptPrivacyPolicy: true`. `lastName` is optional; missing or blank values are omitted from the stored account. The `201` response shape remains `data.user: { id, email, emailVerified }`; authenticated profiles may omit `lastName`, so clients should compose display names from non-empty name parts. Use the master Postman collection above and the [local environment template](./postman/ParentSOS%20Local.postman_environment.json) for requests; registration requests are organized under `Authentication > Registration`.

### KAN-80 password policy

Registration and password reset require 8–32 Unicode code points, counted with `Array.from(password).length`. Include at least one Unicode letter (`\p{L}`), one decimal digit (`\p{Nd}`) and one punctuation mark or symbol (`[\p{P}\p{S}]`). Use the `u` flag for these regular expressions. Lowercase letters qualify. Whitespace contributes to length only, and the API preserves the password exactly as entered. Existing email/password accounts can sign in with their original credentials, and Google-only accounts use Google authentication.

Policy failures return `400 VALIDATION_ERROR`. Display the field message from `error.details.password` on registration and `error.details.newPassword` on reset. The message lists the unmet requirements.

The server requires `TERMS_OF_SERVICE_VERSION` and `PRIVACY_POLICY_VERSION`. These are server-controlled, non-secret configuration values; the API does not accept policy versions from the request. If either is missing, registration returns `503` without hashing or creating an account. Synthetic versions are rejected in production.

This repository does not provide approved policy versions. For local manual testing only, set clearly synthetic values in the PowerShell session before starting the API:

```powershell
$env:NODE_ENV = 'development'
$env:TERMS_OF_SERVICE_VERSION = 'DEV-UNAPPROVED-TERMS'
$env:PRIVACY_POLICY_VERSION = 'DEV-UNAPPROVED-PRIVACY'
npm run db:check
npm run dev
```

These values are test markers, not approved legal-policy versions, and must never be used in production. Registration sends a verification email when Resend is configured. If delivery fails, the account remains created and unverified, and the response remains safe; the resend endpoint can be used after its cooldown.

## Email-verification token foundation

The internal token service generates 32 bytes of cryptographically secure randomness, returns a URL-safe raw token only to its internal caller, and stores only a SHA-256 hash. The model excludes the hash from normal queries and serialization and declares a TTL index for asynchronous cleanup after `expiresAt`. A future redemption workflow must check `expiresAt` explicitly; MongoDB TTL deletion is not an expiration check.

Token generation requires `EMAIL_VERIFICATION_TOKEN_TTL_SECONDS` to be configured as a positive whole number. There is no default because the approved token lifetime has not been decided. Resend handles transactional delivery, and the endpoint uses a 60-second cooldown based on the latest active challenge. New challenges may coexist with earlier unexpired challenges; each is still single-use and expires according to the configured token lifetime.

## Email verification API

`POST http://localhost:4000/api/auth/verify-email` accepts only this JSON body:

```json
{
  "token": "{{verificationToken}}"
}
```

No authentication, cookie, or session is required. A successful response is `200` with:

```json
{
  "message": "Email verified successfully.",
  "data": {
    "emailVerified": true
  }
}
```

Malformed input returns `400 VALIDATION_ERROR`. Unknown, expired, consumed, or otherwise unusable tokens share a generic `400 INVALID_VERIFICATION_TOKEN` response. Transaction/database failures return `500 EMAIL_VERIFICATION_FAILED`. No raw token or account details are returned. The verification transaction requires a MongoDB deployment that supports multi-document transactions (replica set or Atlas); there is no nontransactional fallback.

`POST http://localhost:4000/api/auth/resend-verification` accepts `{"email":"person@example.com"}` with `Content-Type: application/json`. It requires no authentication. Valid requests always return `202` with the same generic message, whether the address is unknown, already verified, cooling down, or delivery fails. Invalid email input returns `400 VALIDATION_ERROR`. A resend is eligible after the 60-second cooldown if the account is still unverified.

## Forgot password and secure reset

`POST /api/auth/forgot-password` accepts only `{"email":"person@example.com"}`. Valid email requests always return `202` with the same generic response for existing, unknown, Google-only, unverified, or cooling-down accounts. Invalid input returns `400 VALIDATION_ERROR`; more than 10 reset requests from one IP within 15 minutes returns `429 PASSWORD_RESET_RATE_LIMITED`. Eligible verified email/password accounts receive a single-use reset link after the per-account 60-second cooldown. Delivery failures are logged generically and do not change the response.

Reset links contain a cryptographically random 32-byte token. MongoDB stores only its SHA-256 hash; links expire after 30 minutes by default. Configure `PASSWORD_RESET_TOKEN_TTL_SECONDS` to override the lifetime and `FRONTEND_PASSWORD_RESET_URL` to the frontend `/reset-password` page (for example `http://localhost:3000/reset-password` in local development). Production reset URLs must use HTTPS. The page reads the `token` query parameter and submits it in the request body; the API never returns or logs the raw token.

`POST /api/auth/reset-password` accepts only:

```json
{
  "token": "<single-use token from the email link>",
  "newPassword": "<new password>"
}
```

The new password follows the KAN-80 password policy above. Success returns `200` with `{"message":"Password has been reset successfully."}`. Invalid, expired, and previously consumed links share `400 INVALID_PASSWORD_RESET_TOKEN`; malformed request data returns `400 VALIDATION_ERROR`, excessive requests return `429 PASSWORD_RESET_RATE_LIMITED`, and persistence failures return `500 PASSWORD_RESET_FAILED`. Token consumption, password hash replacement, and deletion of the user's MongoDB-backed sessions occur in one transaction. The user must log in again; reset does not automatically create a session. MongoDB transactions require a replica set or Atlas.

The master Postman collection contains **Authentication > KAN-63 - Forgot Password & Secure Password Reset** with four requests in this order: **Request Password Reset → Complete Password Reset → Reject Old Password → Accept New Password**. Configure the environment variables `baseUrl`, `frontendOrigin`, `kan63TestEmail`, `kan63OldPassword`, `kan63NewPassword`, and `kan63ResetToken` locally; do not add real credentials to the collection. For a manual Resend test, use a verified disposable email/password account routed to the approved test inbox. After initiating the reset request, copy the token from the email into `kan63ResetToken` once, then send the remaining three requests. No real email is sent by automated tests; do not run the first request until ready to initiate the manual test.

For KAN-80, use an isolated development replica set, an approved disposable test inbox and a private Postman environment with `baseUrl=http://localhost:4000` and `frontendOrigin` matching the backend. Run **Authentication > KAN-80 - Password Validation** as follows.

1. Send both **Reject** requests. Expect `400 VALIDATION_ERROR` with `Must include at least one special character.` on `password` or `newPassword`.
2. Set `kan80TestEmail` to a fresh disposable inbox address. Send **Register with a compliant eight-character lowercase password** and expect `201`. Put its email verification token into `verificationToken` and send **Email Verification > Verify valid token** for `200`.
3. Set `kan63TestEmail` to that same address and send **Request Password Reset** from the KAN-63 folder for `202`. Put the fresh token in `kan80ResetToken` and send **Complete reset with a compliant eight-character lowercase password** for `200`.
4. For the login check, set `kan63OldPassword` to `abcdef1!` and `kan63NewPassword` to `uvwxyz2?`. Run **Reject Old Password** and **Accept New Password** in KAN-63 for `401` and `200`. Clear the temporary tokens, credentials and test session cookie after the run. Leave any database cleanup to the authorized owner of the isolated test database.

For local manual testing, point the API at a disposable MongoDB database that supports transactions and configure the reset page URL before starting the backend:

```powershell
$env:MONGODB_URI = 'mongodb://127.0.0.1:27017/parentsos_kan63_test?replicaSet=rs0'
$env:FRONTEND_PASSWORD_RESET_URL = 'http://localhost:3000/reset-password'
npm run dev
```

**Frontend handoff for Ibrahim.** Apply the KAN-80 policy to the password fields in registration and `/reset-password`. On reset, read the `token` query parameter and submit `{ "token": token, "newPassword": password }` to `POST /api/auth/reset-password`. Show field-level validation messages and direct the user to sign in again after a successful reset. Keep accepting existing credentials on the login form. `POST /api/auth/forgot-password` should always show the same confirmation for any syntactically valid email.

## Email login and sessions

The email/password session endpoints are:

| Endpoint | Success | Errors |
| --- | --- | --- |
| `POST /api/auth/login` | `200` with the safe user profile; sets the session cookie | `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `403 EMAIL_NOT_VERIFIED`, `500 LOGIN_FAILED` |
| `POST /api/auth/google` | `200` with the safe user profile and `isNewUser`; sets the session cookie | `400 VALIDATION_ERROR` / `GOOGLE_REGISTRATION_CONSENT_REQUIRED` / `GOOGLE_PROFILE_INCOMPLETE`, `401 GOOGLE_CREDENTIAL_INVALID`, `403 ORIGIN_NOT_ALLOWED`, `409 GOOGLE_ACCOUNT_CONFLICT`, `503 GOOGLE_SIGN_IN_UNAVAILABLE`, `500 GOOGLE_SIGN_IN_FAILED` |
| `GET /api/auth/me` | `200` with the current safe user profile | `401 UNAUTHENTICATED`, `500 CURRENT_USER_FAILED` |
| `PATCH /api/auth/me` | `200` with the updated safe user profile | `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 ORIGIN_NOT_ALLOWED`, `500 PROFILE_UPDATE_FAILED` |
| `POST /api/auth/logout` | `204`; destroys the session and clears the cookie | `500 LOGOUT_FAILED` |

Login accepts `{"email":"person@example.com","password":"..."}`. Email is normalized before lookup. Invalid credentials share one generic response; Google accounts and unverified accounts cannot use email/password login. The API does not return password hashes or authentication internals.

Login, `GET /api/auth/me`, and `PATCH /api/auth/me` return this safe profile shape in `data.user`:

```json
{
  "id": "65f1a4b2c3d4e5f678901234",
  "firstName": "Maya",
  "lastName": "Chen",
  "email": "maya@example.com",
  "emailVerified": true
}
```

Login is an unauthenticated `POST` with JSON; `/me` is a `GET` with the session cookie; logout is a `POST` with the current cookie and no request body. Logout returns an empty `204` response. Unauthenticated `/me` returns `401 UNAUTHENTICATED`. Frontend calls must use credentialed requests so the browser sends and stores the HttpOnly session cookie.

`PATCH /api/auth/me` requires the existing authenticated session and accepts only `firstName` and/or `lastName`. Omitted fields are left unchanged; `firstName` must be a non-empty string; an empty or whitespace-only `lastName` clears the optional surname. Unknown fields (including email, role, household ownership, and password fields) are rejected. Examples:

```json
{ "firstName": "Maya" }
```

```json
{ "lastName": "" }
```

For browser clients, send `Content-Type: application/json`, include the session cookie (`credentials: 'include'` / Axios `withCredentials: true`), and use the configured frontend origin. The updated response has the same safe shape as `GET /api/auth/me`; after clearing `lastName`, that property is omitted. An unauthenticated request returns `401 UNAUTHENTICATED`; an unapproved supplied origin returns `403 ORIGIN_NOT_ALLOWED`.

### Immediate account deletion (KAN-72)

| Endpoint | Success | Errors |
| --- | --- | --- |
| `POST /api/auth/account-deletion` | `200` with `deletionCompleted: true`; clears the current session cookie | `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED` / `INVALID_CREDENTIALS`, `403 ORIGIN_NOT_ALLOWED` / `RECENT_AUTHENTICATION_REQUIRED` / `GOOGLE_REAUTHENTICATION_REQUIRED` / `HOUSEHOLD_OWNER_REQUIRED` / `COPARENT_ACCOUNT_DELETION_NOT_ALLOWED`, `409 SHARED_HOUSEHOLD_DELETION_BLOCKED`, `429 ACCOUNT_DELETION_RATE_LIMITED`, `500 ACCOUNT_DELETION_FAILED` |

This immediate-deletion endpoint is for the current development/testing release and requires the authenticated session; it never accepts a target user ID. Include the session cookie and an authorized `Origin`. Email/password accounts and any account with a password hash must provide their current password. Google-only accounts may omit `currentPassword` or send `""`; they must have a server-verified Google sign-in for the same user and session within the previous five minutes. Otherwise the API returns `403 GOOGLE_REAUTHENTICATION_REQUIRED`. The existing `scope` (`account` or `household`) and predefined `reason` fields remain accepted for request compatibility. Only an owner may choose household scope; reasons are `not_using_service`, `privacy_concerns`, `technical_issues`, `too_many_notifications`, and `other`. The reason is validated but is not retained.

```json
{
  "confirmDeletion": true,
  "scope": "account",
  "reason": "not_using_service",
  "currentPassword": "<current password for an email/password account>"
}
```

For a Google-only account:

```json
{
  "confirmDeletion": true,
  "scope": "account",
  "reason": "not_using_service"
}
```

```json
{
  "data": {
    "deletionCompleted": true,
    "alreadyDeleted": false
  }
}
```

Deletion runs transactionally. It removes the user (freeing the unique email for a new registration), the user's verification/password-reset tokens, MongoDB sessions, Gmail/Calendar connection records, summary preferences, memberships, and invitations they created. It does not revoke tokens or delete anything from the external Google account. An owner’s household, family members, invitations, and memberships are removed only if no other adult has an accepted membership. A co-parent account is rejected with `403 COPARENT_ACCOUNT_DELETION_NOT_ALLOWED`; an owner with an accepted co-parent is rejected with `409 SHARED_HOUSEHOLD_DELETION_BLOCKED`, with no account or shared data removed. A missing account on a retry is treated as already deleted. The former `GET /api/auth/account-deletion` request-status endpoint has been removed; there is no persisted deletion status after completion.

The development/test deletion is active-database cleanup only. It does not erase database backups or define production retention. MongoDB transactions require a replica set or Atlas. Do not use this endpoint against production or personal accounts.

**Frontend handoff for Ibrahim:** present explicit confirmation and request a current password for password accounts. On `GOOGLE_REAUTHENTICATION_REQUIRED`, use the existing Google Identity Services sign-in and send its fresh credential to `POST /api/auth/google` with the same cookie-enabled client. Compare the returned `data.user.id` with the user who initiated deletion: Google sign-in replaces the session, so if the IDs differ, stop and do not send the deletion request. After a match, repeat the confirmed request within five minutes. Send requests with credentials and an authorized `Origin`. Show completion only after `200` and `deletionCompleted: true`; sign the user out locally. Handle `RECENT_AUTHENTICATION_REQUIRED`, `INVALID_CREDENTIALS`, `COPARENT_ACCOUNT_DELETION_NOT_ALLOWED`, and `SHARED_HOUSEHOLD_DELETION_BLOCKED`. Do not show or poll a deletion-status endpoint.

For manual Google-only testing, use only a disposable Google identity and an isolated local test database: sign in through Google Identity Services, send its credential to `POST /api/auth/google` in the same Postman cookie session, and verify `data.user.id` is the intended disposable account. Follow the guarded Google-only requests in the collection; never delete a personal or production account.

The proposed 30-day account erasure and 90-day backup expiry remain separate client retention-policy decisions; this development/testing endpoint does not claim backup erasure.

Sessions use a MongoDB-backed `sessions` collection and expire after 24 hours. The `parentsos.sid` cookie is HttpOnly, host-only, and Secure/SameSite=None in production; local HTTP uses a non-Secure SameSite=Lax cookie. CORS allows only `FRONTEND_ORIGIN` and credentialed requests. Browser clients must send credentials (for example, `fetch(..., { credentials: 'include' })` or Axios `withCredentials: true`); Postman keeps the cookie automatically.

Cross-site cookies may still be blocked by browser third-party-cookie policies when a Netlify frontend and separately hosted API use different sites. Both deployments must use HTTPS in production. The simplest reliable topology is a same-site custom domain for frontend and API, or a same-origin reverse proxy that forwards `/api` to the backend. No proxy or deployment configuration is implemented here. Vitest tests mock the session store and do not verify browser cookie policy; the KAN-66 Newman scenarios exercise profile persistence against an isolated local MongoDB database.

For manual Postman verification, set `loginEmail` and `loginPassword` in the local environment to an existing verified development account, and ensure `frontendOrigin` matches `FRONTEND_ORIGIN`. Postman manages the session cookie automatically. Run **Login - Valid Account → Get Current User - Authenticated → Logout → Get Current User - After Logout**; expect `200 → 200 → 204 → 401`. The separate **Login - Invalid Password** request expects a generic `401 INVALID_CREDENTIALS`.

To manually test name editing, log in with an isolated development account, then send `PATCH http://localhost:4000/api/auth/me` with `Content-Type: application/json`, `Origin: http://localhost:3000`, and the session cookie established by login. Try `{"firstName":"Updated"}`, `{"lastName":"Surname"}`, and `{"lastName":""}`. Follow each successful update with `GET http://localhost:4000/api/auth/me` to confirm persistence. The master Postman collection includes **Authentication → KAN-66 - About You Profile Name Editing**; provide `kan66TestEmail` and `kan66TestPassword` for a verified isolated development account before running it. The sequence includes unauthenticated, partial-update, persistence, clear-surname, validation, protected-field, and origin checks.

**Frontend handoff for Ibrahim (KAN-66):** use the existing session and `GET /api/auth/me` profile. Submit only changed `firstName` and/or `lastName` to `PATCH /api/auth/me`; do not send account, role, household, or password fields. Preserve an omitted surname in display formatting, and treat a successful response as the authoritative updated safe profile.

## Google account sign-in (KAN-62)

`POST http://localhost:4000/api/auth/google` accepts a Google Identity Services ID-token credential. The backend verifies its signature and validates the configured client audience, issuer, expiration, stable Google `sub`, and verified email before looking up or creating an account. It then regenerates the existing MongoDB-backed `parentsos.sid` session; no JWT session or Gmail/Calendar permission is involved.

```json
{
  "credential": "<Google Identity Services credential>",
  "ageConfirmed": true,
  "acceptTermsOfService": true,
  "acceptPrivacyPolicy": true
}
```

For a new account, all three confirmations must be `true`; the server records the configured `TERMS_OF_SERVICE_VERSION` and `PRIVACY_POLICY_VERSION` with acceptance timestamps. Returning accounts are looked up by the unique Google subject and do not need to resubmit registration consent. Success is `200` with `{ "data": { "user": { "id", "firstName", "lastName?", "email", "emailVerified" }, "isNewUser": true|false } }`; the response never contains the credential or Google subject. Invalid credentials return `401 GOOGLE_CREDENTIAL_INVALID`, missing new-account consent returns `400 GOOGLE_REGISTRATION_CONSENT_REQUIRED`, an incomplete provider name returns `400 GOOGLE_PROFILE_INCOMPLETE`, an existing email/password account or different Google identity returns `409 GOOGLE_ACCOUNT_CONFLICT`, missing provider/policy configuration or provider certificate outages return `503 GOOGLE_SIGN_IN_UNAVAILABLE`, and a configured client-audience mismatch returns `503 GOOGLE_SIGN_IN_CONFIGURATION`. Unapproved origins return `403 ORIGIN_NOT_ALLOWED`; unexpected server failures return `500 GOOGLE_SIGN_IN_FAILED`.

Google identities are never linked to an existing account solely because the verified emails match. A conflicting user must sign in with their existing method; safe account linking remains a product decision and is not implemented. Email/password login, Gmail OAuth, and Calendar OAuth remain separate.

**Google Cloud setup:** use an OAuth 2.0 **Web application** client. Add the exact frontend origins (for local development, `http://localhost:3000`) under **Authorized JavaScript origins**. Set the same client ID as `GOOGLE_OAUTH_CLIENT_ID` in the backend's private `.env`; do not put the client secret in frontend code or Postman. For an External consent screen in Testing mode, add the development Google account as a test user. Identity sign-in requests only `openid`, `email`, and `profile`; it does not need Gmail/Calendar scopes. Gmail and Calendar continue using their separately configured callback URLs.

**Manual verification:** obtain a fresh `credential` from the Google Identity Services callback on an approved frontend origin; never put it in source control, the shared collection, chat, or logs. Set `googleSignInCredential` only in a private local Postman environment and set `baseUrl`/`frontendOrigin` to the local values. In **Authentication → Google Sign-In**, send **Sign In or Register with Google** first, then **Sign In Returning Google User**; the second request reuses the same credential and expects `isNewUser: false`. **Reject Invalid Google Credential** requires no setup. To verify the no-auto-link rule, use a Google identity whose verified email belongs to an existing email/password account; the endpoint must return `409` without creating or changing an account. No live Google account test is part of automated verification.

**Frontend handoff for Ibrahim:** Login and Registration use the same Google authentication component and `POST /api/auth/google` flow. Existing users are authenticated without registration consent; new users are shown the shared age and Terms/Privacy consent dialog, and account creation is blocked until all confirmations are accepted. Send browser requests with credentials enabled so the `parentsos.sid` cookie is retained; verify `/api/auth/me` before continuing; use the standard safe `data.user` profile and `data.isNewUser`. Handle `409 GOOGLE_ACCOUNT_CONFLICT` by directing the user to their existing sign-in method—do not merge accounts in the client.

## Household management API

The household setup fields follow Slide 13: household name, city/province, and postal code are optional. `POST /api/households` requires the existing session cookie and accepts an object containing any of these fields, for example:

```json
{
  "name": "Chen Household",
  "cityProvince": "Toronto, Ontario",
  "postalCode": "M1L 0C4"
}
```

An empty object is valid. The API derives the primary account holder from the authenticated session; `ownerUserId` and other unrecognized fields are rejected. Success returns `201` with `{ "data": { "household": { "id": "...", "name": "...", "cityProvince": "...", "postalCode": "...", "createdAt": "...", "updatedAt": "..." } } }`. `400 VALIDATION_ERROR` indicates invalid fields, `401 UNAUTHENTICATED` indicates no valid session, `409 HOUSEHOLD_ALREADY_EXISTS` means the account already owns a household, and `500 HOUSEHOLD_CREATION_FAILED` indicates a server error.

`GET /api/households/me` uses the session to find only the current account's household. It returns `200` with the same `data.household` shape, `401 UNAUTHENTICATED` without a session, `404 HOUSEHOLD_NOT_FOUND` before household creation, or `500 HOUSEHOLD_LOOKUP_FAILED`.

The model stores a required, immutable `ownerUserId` reference to `User` and a unique index on that owner to enforce one household per account. Family members are stored in their own household-scoped collection; no family data is embedded in the household or User model. An accepted co-parent membership also grants access to the existing household; ownership remains with the primary account. The Postman requests expect **Login - Valid Account → Create Household → Get My Household → Create Duplicate Household**, producing `201 → 201 → 200 → 409`. They reuse Postman's login cookie jar. Automated tests mock persistence; live MongoDB index and duplicate-insertion behavior have not been integration-tested.

## Family member API

Family members are household records, not User accounts. The fields follow Slides 16–17: `name` is required; `nickname`, `relationship`, and `school` are optional. `relationship`, when supplied, accepts `child`, `partner`, `parent`, `self`, or `other`. School is optional and can be omitted. No date of birth, address, or other child profile data is collected. Names are not globally deduplicated.

All family-member endpoints require the signed-in session cookie and access to a household as its owner or an accepted co-parent. The household is resolved from the session; clients must not send a `householdId` or owner ID.

| Method and path | Success response |
| --- | --- |
| `POST /api/family-members` | `201` with `{ "data": { "familyMember": { "id": "...", "name": "...", "nickname": "...", "relationship": "child", "school": "..." } } }` |
| `GET /api/family-members` | `200` with `{ "data": { "familyMembers": [] } }` |
| `GET /api/family-members/:id` | `200` with `{ "data": { "familyMember": { ... } } }` |
| `PATCH /api/family-members/:id` | `200` with the updated `data.familyMember` |
| `DELETE /api/family-members/:id` | `204` with no response body |

The `201` create response and `200` single-member responses use:

```json
{
  "data": {
    "familyMember": {
      "id": "65f1a4b2c3d4e5f678901242",
      "name": "Ella",
      "nickname": "Ellie",
      "relationship": "child",
      "school": "Maple Grove School",
      "createdAt": "2026-11-25T12:00:00.000Z",
      "updatedAt": "2026-11-25T12:00:00.000Z"
    }
  }
}
```

Create request example:

```json
{
  "name": "Ella",
  "nickname": "Ellie",
  "relationship": "child",
  "school": "Maple Grove School"
}
```

`GET /api/family-members` returns `{ "data": { "familyMembers": [ ... ] } }`, with each array item using the same member fields shown above. `PATCH /api/family-members/:id` accepts only supplied fields, for example `{"nickname":"E"}`; `null` clears optional `nickname`, `relationship`, or `school`. Invalid input returns `400 VALIDATION_ERROR`; missing authentication returns `401 UNAUTHENTICATED`; an account without a household returns `404 HOUSEHOLD_NOT_FOUND`. Missing, invalid, or inaccessible member IDs share `404 FAMILY_MEMBER_NOT_FOUND`, preventing cross-household disclosure. Server failures return `500` with `FAMILY_MEMBER_CREATION_FAILED`, `FAMILY_MEMBERS_LIST_FAILED`, `FAMILY_MEMBER_LOOKUP_FAILED`, `FAMILY_MEMBER_UPDATE_FAILED`, or `FAMILY_MEMBER_DELETION_FAILED` for the corresponding operation.

The Postman sequence is **Login → (if needed, Create Household) → Add Family Member → List Family Members → Get Family Member → Update Family Member → Delete Family Member**. Postman captures the created ID in `familyMemberId` and uses the login cookie automatically.

## Manual sources (PPRRF 2.5 Phase 1, KAN-6 / KAN-67)

Sources holds original notes and typed documents. Recently Found is reserved for future extracted information. A source starts at `not_started`. Saving it schedules no processing.

### Frontend handoff for Ibrahim

Use the existing login cookie with `credentials: 'include'` or Axios `withCredentials: true`. For local testing use API `http://localhost:4000`, UI `http://localhost:5173` and matching backend `FRONTEND_ORIGIN`. Phase 1 restricts all three calls to the current household owner. The server derives user and household from the session. Responses use `Cache-Control: no-store`.

KAN-30 / KAN-31 require explicit approval for sensitive information. **Provisional safeguard** — ask for approval on every manual submission. Show an initially unchecked control such as “I approve saving this content, including any sensitive information it contains, in ParentSOS.” Reset approval when content changes or a new draft starts. Send boolean `submissionApproved: true` only after this action. Registration consent is separate. The server records approval time and submitter with the original. It performs no sensitive-content classification. Final wording and consent policy require review.

`POST /api/sources` accepts only the following fields. Omit an unused title. Example requests for the two kinds follow.

```json
{"kind":"note","title":"School notice","text":"Bring a water bottle.","submissionApproved":true}
```

```json
{"kind":"typed_document","text":"Field trip\r\nMeet at the entrance.","submissionApproved":true}
```

- **201** returns `data.source` with `id`, `kind`, optional `title`, `processingStatus` and ISO `createdAt`. Keep the ID for opening the original.
- **GET /api/sources?limit=20** returns **200** with `data.sources` (summaries) and `data.nextCursor`. Pass the opaque cursor as `cursor` on the next request until it is `null`. Newest first, with ID breaking ties. The default page size is 20 and the allowed range is 1–50.
- **GET /api/sources/:id** returns **200** with `data.source` including the exact original `text`. Render it as plain text. Keep source content out of client logs, URLs and analytics.
- **Development limits** are 5,000 Unicode code points for a note, 50,000 for a typed document and 200 for an optional title. Count with `Array.from(value).length`. Reject blank values. Both kinds fit the existing 1 MB JSON ceiling, including escaped Unicode. Oversized JSON returns **413** `PAYLOAD_TOO_LARGE`.
- **400** `VALIDATION_ERROR` includes field messages in `error.details`, including `submissionApproved`. Malformed JSON returns `INVALID_JSON`. **401** `UNAUTHENTICATED`, **403** `ORIGIN_NOT_ALLOWED` or `HOUSEHOLD_OWNER_REQUIRED`, and **404** `HOUSEHOLD_NOT_FOUND` follow the existing conventions. Missing, invalid and other-household IDs return **404** `SOURCE_NOT_FOUND`.
- **409** `SOURCE_DUPLICATE` means this household already has the same kind and text after CRLF and CR are converted to LF for comparison only. Title changes do not bypass the check. Case and other whitespace matter. Repeated reminders remain a product decision.

MongoDB transactions require a replica set or Atlas. Source creation and eligible KAN-72 household deletion both write the household document to prevent orphaned sources. Eligible deletion removes household sources in the same transaction. Existing shared-household and reauthentication rules apply. KAN-8 retention, backup handling and individual source deletion remain open. There is no automatic expiration.

### Postman verification

All 15 live requests in **KAN-67 - Manual Source Ingestion** passed with zero failures, errors or skipped tests.

1. Use a disposable owner with an isolated development database. Set the existing `baseUrl` and `frontendOrigin` to the URLs above. Run **Login - Valid Account** and **Get My Household**. If the account has no household, run **Create Household** first.
2. Run only **KAN-67 - Manual Source Ingestion** in order, keeping cookies enabled. The folder generates a fresh identifier, captures both source IDs and the cursor, and checks the following sequence. Avoid concurrent submissions to that household during pagination.
   - Create note (201), reject duplicate (409), create typed document (201).
   - List first page, list next page, read note, read typed document (all 200).
   - Reject missing approval, blank text, submitted household, invalid kind and invalid cursor (all 400), missing source (404), unapproved origin (403) and missing session (401). The final request disables cookies for that call.
3. Log out and clear the local `kan67*` collection values after testing. Each run saves two synthetic originals. Database cleanup requires separate authorization. The folder contains no deletion request.

### KAN-82 — private storage and uploads

Use Node 22.13+ and a MongoDB replica set. Keep `PORT=4000` and set `FRONTEND_ORIGIN=http://localhost:5173` for the requested UI. The existing JSON endpoint rejects attachment fields. Upload and download return 503 while storage is disabled.

- `UPLOADS_ENABLED=false` (default) requires no storage settings. When disabled, physical cleanup pauses and MongoDB jobs persist.
- For development or tests only, set `UPLOADS_ENABLED=true`, `UPLOAD_STORAGE=local` and `UPLOAD_LOCAL_DIRECTORY` to a dedicated absolute path outside every checkout and web root. The parent must exist. Use a trusted, link-free path. Restrict the Windows parent ACL to the service account before use. On Linux use an owner-only directory (0700). Files use generated names and exclusive creation.
- Production requires `UPLOAD_STORAGE=s3`, `UPLOAD_S3_REGION` (proposed `ca-central-1`) and `UPLOAD_S3_BUCKET` when enabled. Use a dedicated private S3 Standard bucket per environment, Block Public Access, TLS, SSE-S3 and the standard AWS credential chain with a workload role. Limit read, write, delete and applicable version permissions to `parentsos/uploads/`. Verify missing-key versus access-denied responses under the chosen IAM policy. Startup validates settings, without contacting AWS to verify bucket policy or availability. No local fallback.

**Lifecycle.** The authenticated parser streams into private RAM, bounded to three 8 MiB buffers per request. The entire multipart body including overhead must fit in 16 MiB and finish within 60 seconds. Fields may follow files. Only approved and validated input reaches private storage. SHA-256 and length bind the stored original to the scan and download. Failed batches cannot publish partial sources.

**Recovery.** Each object has a MongoDB reservation before writing. Committed eligible account deletion removes sources and queues physical cleanup together. The in-process worker checks the configured location every minute, up to 20 jobs per pass. Pending writes retain their deadline to allow late completion. The provisional 30-minute deadline applies only to unfinished submissions. Expired leases recover automatically. Six attempts with exponential backoff lead to operator review on exhaustion. Inspect failed jobs, active source references, storage location, claim and version before any authorized retry. Never purge by listing a bucket. Drain jobs before changing storage locations. Backup, version retention and residency require client approval.

**Focused lifecycle tests.** Set `PARENTSOS_TEST_MONGOD` to a local `mongod` executable and run `npm test -- src/services/attachmentLifecycle.test.ts`. The integration cases start and remove their own loopback replica set in a temporary directory and skip without the executable setting. Adapter tests use temporary files and mocked S3 only.

### Windows local scanning

Use an up-to-date [official Windows x64 ClamAV ZIP](https://www.clamav.net/downloads) approved for the machine. Verify the download and extract it so the executables and `conf_examples` are directly under `$env:LOCALAPPDATA\ParentSOS\ClamAV`. No service installation, firewall change or public scanner is needed.

1. In PowerShell, create the signature directory and missing [configuration files](https://docs.clamav.net/manual/Usage/Configuration.html). Preserve any existing configuration.

   ```powershell
   Set-Location "$env:LOCALAPPDATA\ParentSOS\ClamAV"
   New-Item -ItemType Directory -Force -Path .\database | Out-Null
   foreach ($name in 'freshclam.conf','clamd.conf') {
     if (-not (Test-Path -LiteralPath $name)) {
       Copy-Item -LiteralPath ".\conf_examples\$name.sample" -Destination $name
     }
   }
   (Resolve-Path .\database).Path
   ```

2. Remove the standalone `Example` directive in **both** files. Set `DatabaseDirectory` to the absolute path printed above in both files. Use the literal path, without PowerShell variables. Ensure `DatabaseMirror database.clamav.net` is active in `freshclam.conf`. In `clamd.conf` enable these directives once, with no other listening addresses. The [INSTREAM protocol](https://docs.clamav.net/manual/Usage/ClamdProtocol.html) has no application authentication. Keep it on loopback.

   ```text
   TCPSocket 3310
   TCPAddr 127.0.0.1
   StreamMaxLength 16M
   MaxFileSize 32M
   MaxScanSize 128M
   MaxFiles 1000
   MaxRecursion 10
   AlertExceedsMax yes
   ScanArchive yes
   ScanPDF yes
   ScanXMLDOCS yes
   ```

3. Initialize signatures and start the daemon in that terminal. Resolve update failures before starting. Maintain current signatures. Confirm [limit alerts](https://github.com/Cisco-Talos/clamav/blob/main/etc/clamd.conf.sample) because the backend can only act on what the daemon reports.

   ```powershell
   .\freshclam.exe --config-file=.\freshclam.conf
   if ($LASTEXITCODE -ne 0) { throw 'Signature update failed' }
   .\clamd.exe --config-file=.\clamd.conf
   ```

4. From a second PowerShell terminal at the repository root, prepare the fixtures, then check the daemon and a harmless file. Expect a loopback listener, a successful ping and an `OK` scan with exit code 0. These commands use the local [clamdscan client](https://manpages.debian.org/testing/clamdscan/clamdscan.1.en.html).

   ```powershell
   node --import tsx src/scripts/prepareKan82.ts
   $clam = "$env:LOCALAPPDATA\ParentSOS\ClamAV"
   Get-NetTCPConnection -LocalPort 3310 -State Listen | Select-Object LocalAddress, LocalPort
   & "$clam\clamdscan.exe" "--config-file=$clam\clamd.conf" --ping=5:1
   & "$clam\clamdscan.exe" "--config-file=$clam\clamd.conf" --stream "$HOME\Postman\files\parentsos-kan82\permission.pdf"
   ```

5. Start the backend in the second terminal. These process-only settings leave `.env`, existing replica-set configuration and session secrets untouched. Use an isolated development replica set and disposable owner for the runner. If the configured database contains real data, switch to an isolated environment first. The private directory must have a restricted Windows ACL. No separate PDF or Office installation is needed.

   ```powershell
   $env:NODE_ENV = 'development'
   $env:PORT = '4000'
   $env:FRONTEND_ORIGIN = 'http://localhost:5173'
   $env:UPLOADS_ENABLED = 'true'
   $env:UPLOAD_STORAGE = 'local'
   $env:UPLOAD_LOCAL_DIRECTORY = Join-Path $env:LOCALAPPDATA 'ParentSOS\objects'
   $env:CLAMAV_PORT = '3310'
   npm.cmd run dev
   ```

For `503 SCANNER_UNAVAILABLE`, check that signatures loaded, the listener is only on 127.0.0.1, the configured ports match and the synthetic scan completes within 20 seconds. Review daemon errors and size alerts. Do not disable scanning. For `503 STORAGE_UNAVAILABLE`, check upload enablement, storage path permissions, replica-set connectivity and backend restart. Closing the development shell removes the temporary settings.

### Stage B API for Ibrahim

Use the owner session, matching Origin and `credentials: 'include'`. Keep JSON for text alone. For selected or dropped files, send `POST /api/sources/upload` using browser FormData. Let the browser set the multipart boundary.

- Append one to three binary parts under `files`. Supply `kind` as `file` (omit text), `note` or `typed_document` (include original `text` using KAN-67 limits). Optional `title` allows 200 code points. Append `submissionApproved` as the exact string `true` after consent. Reset consent on draft changes. Never send ownership, scan or storage fields.
- **201** returns `data.source` with summary fields and `attachments[]` containing `id`, `originalFilename`, `verifiedMimeType`, `sizeBytes` and `uploadStatus`. List items include `attachmentCount`. Details include original parent text when present and attachment metadata. Use returned IDs for `GET /api/sources/:id/attachments/:attachmentId/download`. The backend checks both records, verifies one bounded file before streaming and forces attachment disposition. Missing or inaccessible files return 404.
- **400** `VALIDATION_ERROR` or `APPROVAL_REQUIRED`, **408** `UPLOAD_TIMEOUT`, **409** `SOURCE_DUPLICATE`, **413** `PAYLOAD_TOO_LARGE`, **415** `UNSUPPORTED_FILE_TYPE`, **422** `FILE_UNREADABLE`, `FILE_PASSWORD_PROTECTED` or `FILE_UNSAFE`, **429** `UPLOAD_LIMIT`, **503** `SCANNER_UNAVAILABLE` or `STORAGE_UNAVAILABLE`. Preserve draft text for retry or manual entry. Keep filenames and content out of analytics and logs.
- PDF.js checks structure, encryption and page access (500 pages maximum). Sharp decodes JPEG/PNG up to 20 million pixels. XLSX support covers XML-only schedules with up to 256 ZIP entries, 16 MiB per expanded entry and 32 MiB expanded total. Embedded media, macros and external relationships are unsupported. Formulas are never evaluated. Structural validation cannot certify malware safety or extraction success.
- Per process, allow two concurrent uploads and four downloads, with ten upload attempts per user per minute. Document workers have an eight-second deadline. Scans require an explicit full clean result within 20 seconds per file. Review distributed rate controls, memory quotas, scan policy and operational monitoring before deployment.

### FormData examples and downloads

Only build a submission after the parent approves the current files and text. Never set the multipart Content-Type header manually. Change the approval control back to unchecked whenever the draft changes.

```js
async function upload(files, kind, approved, text, title) {
  if (!approved) throw new Error('Approval required');
  const form = new FormData();
  for (const file of files) form.append('files', file);
  form.append('kind', kind);
  if (kind !== 'file') form.append('text', text);
  if (title) form.append('title', title);
  form.append('submissionApproved', 'true');
  const response = await fetch('http://localhost:4000/api/sources/upload', {
    method: 'POST', credentials: 'include', body: form
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error.code);
  return payload.data.source;
}

// Independent examples using files from the browser selection or drop event.
const original = await upload([pdf], 'file', approval.checked);
const schedule = await upload([xlsx], 'note', contextApproval.checked,
  'Use only the Full-Time Junior schedule.', 'Rehearsals');
```

Use IDs returned by the API. Fetch the download with `credentials: 'include'`, check `response.ok` before reading `response.blob()`, save using the authorized detail's display filename and revoke any temporary object URL. Treat 401 as a sign-in prompt, 403 as an origin or owner access issue and 404 as unavailable. After failure, offer retry or switch to the existing JSON text editor with fresh approval. Never silently resubmit parent text.

### KAN-82 Postman Desktop Free verification

On December 27, 2026, the developer verified local filesystem storage and real ClamAV scanning in Desktop Free. All 22 requests and 23 assertions passed with no failures, errors or skips. Frontend integration and live AWS verification remain pending.

1. Before **each** run, including retries after a partial run, execute this command from the repository root.

   ```powershell
   node --import tsx src/scripts/prepareKan82.ts
   ```

   The command refreshes seven synthetic files and prints the path and name of a ready-to-import collection. Its variables contain the run identifier and the original PDF's size and SHA-256. Fresh identifiers inside the PDF and workbook change both file-only hashes. The generator checks its previous files before replacing them. Leave its internal `run.json` receipt in place. Postman never needs that file.
2. Set the [Desktop working directory](https://learning.postman.com/latest-v-12/docs/getting-started/installation/settings/working-directory) to `$HOME\Postman\files`. Import **`$HOME\Postman\files\parentsos-kan82\KAN-82.postman_collection.json`** after each preparation. Choose the collection named **ParentSOS KAN-82 - <run label>** matching the terminal. Only this local copy has the expected digest for the current files. The master folder supplies its template. Keep files local and leave all relative paths unchanged.
3. In the existing master collection use **Login - Valid Account** and **Get My Household** for a disposable owner, unless that owner already has an active session. Keep the Desktop cookie jar enabled. Both collections use `http://localhost:4000` and origin `http://localhost:5173`. The generated copy includes these defaults. If an active environment overrides them, choose the matching local environment.
4. Run **KAN-82 - Secure Household File Uploads** in the new local collection, in order, with **one iteration**, **4000 ms delay** and **no data file**. Allow one minute without previous upload attempts by this owner before starting. The delay respects the ten-attempt window. Avoid persisting responses and run variables.
5. Expect **22 requests and 23 tests**. The runner captures IDs, checks metadata and parent text, verifies the downloaded PDF against the original local hash and disables cookies only for the final request. If you see the old data-file prompt, select the freshly imported collection.

| Requests | Expected HTTP |
|---|---|
| 01–05 PDF, JPEG with note, PNG with document, XLSX, two files with context | 201 |
| 06–12 List, five details, verified PDF download | 200 |
| 13 Duplicate PDF | 409 |
| 14–15 Missing approval, injected household | 400 |
| 16–17 Unsupported text, corrupt PNG | 415, 422 |
| 18–19 Over 8 MiB, four attachments | 413 |
| 20–22 Wrong source/attachment pair, unapproved origin, missing session | 404, 403, 401 |

Log out when finished. Five synthetic sources remain after each successful iteration. No deletion requests are included. Any data removal needs separate authorization. Scanner interruption and second-account checks belong in separate isolated tests.

For the opt-in HTTP harness set `PARENTSOS_TEST_MONGOD` to the local executable and `PARENTSOS_TEST_KAN82_RUNNER=1` in a temporary shell, then run `npm.cmd test -- src/services/attachmentLifecycle.test.ts -t "runs the local KAN-82 collection"`. The harness generates and runs two successive local collections without iteration data against the same isolated owner. It uses the real router, synthetic session identities, a disposable replica set, private temporary storage and deterministic scanner results. Desktop file handling, the real cookie jar and live scanning require a manual run.

Before production, obtain client approval for a private Canadian S3 region, least-privilege roles, encryption, scanning, monitoring, funding, backups, residency and version-aware deletion. Verify those controls in approved infrastructure before release.

## Co-parent invitations and shared household access

The primary account remains the household owner. The owner may invite one additional adult; invitation expiry is seven days. The invitation stores only a SHA-256 token hash and is single-use. The invited adult must sign in to their own verified account, and the account email must exactly match the invited address. A new invitee can use the existing registration and email-verification APIs before signing in. Sending an email alone does not grant household access.

The accepted co-parent can retrieve the same `GET /api/households/me` response and use all Family Member CRUD endpoints. The owner alone can invite/cancel invitations or remove the co-parent. One adult account may own or belong to at most one household. Pending, expired, cancelled, closed, and removed records do not grant access. Household ownership is unchanged, and there is no household deletion endpoint. Gmail and Calendar connections remain private to each User.

| Method and path | Success | Main errors |
| --- | --- | --- |
| `POST /api/households/invitations` | `201` with safe pending invitation metadata | `400 VALIDATION_ERROR` / `SELF_INVITATION_NOT_ALLOWED`, `401 UNAUTHENTICATED`, `403 OWNER_REQUIRED` / `ORIGIN_NOT_ALLOWED`, `404 HOUSEHOLD_NOT_FOUND`, `409 HOUSEHOLD_INVITATION_CONFLICT`, `503 INVITATION_EMAIL_UNAVAILABLE` |
| `GET /api/households/invitations` | `200` with invitation history and current/last co-parent status; never includes token or hash | `401 UNAUTHENTICATED`, `403 OWNER_REQUIRED`, `404 HOUSEHOLD_NOT_FOUND` |
| `POST /api/household-invitations/accept` | `200` with `{ "data": { "accepted": true } }` | `400 VALIDATION_ERROR` / `INVALID_INVITATION_TOKEN`, `401 UNAUTHENTICATED`, `403 EMAIL_NOT_VERIFIED` / `INVITATION_EMAIL_MISMATCH` / `ORIGIN_NOT_ALLOWED`, `409 HOUSEHOLD_MEMBERSHIP_CONFLICT` |
| `DELETE /api/households/invitations/:id` | `204`; cancels a pending invitation | `401 UNAUTHENTICATED`, `403 OWNER_REQUIRED` / `ORIGIN_NOT_ALLOWED`, `404 HOUSEHOLD_INVITATION_NOT_FOUND`, `409 INVITATION_NOT_PENDING` |
| `DELETE /api/households/co-parent` | `204`; removes the accepted co-parent | `401 UNAUTHENTICATED`, `403 OWNER_REQUIRED` / `ORIGIN_NOT_ALLOWED`, `404 COPARENT_NOT_FOUND` |

Invitation creation accepts `{"email":"adult@example.test"}`. Acceptance accepts only `{"token":"<token>"}` and identifies the account from the session, never a client-supplied user ID. All endpoints use the existing `parentsos.sid` HttpOnly session cookie; browser requests must include credentials. State-changing endpoints require the authorized frontend origin. Removing a co-parent marks their membership removed, closes the accepted invitation, and the shared-household resolver checks accepted membership on every protected request.

Example create response:

```json
{
  "data": {
    "invitation": {
      "id": "65f1a4b2c3d4e5f678901242",
      "email": "adult@example.test",
      "status": "pending",
      "createdAt": "2026-11-25T12:00:00.000Z",
      "expiresAt": "2026-12-02T12:00:00.000Z"
    }
  }
}
```

The owner status endpoint returns `{ "data": { "invitations": [ ... ], "coParent": null } }`. Invitation items contain the same safe metadata as above, with optional `acceptedAt`; a past membership is represented by `coParent` with status `removed`. The co-parent status is `accepted` or `removed` and contains the account's ID, email, first/last name, `acceptedAt`, and `removedAt`. Invitation lifecycle statuses are `pending`, `accepted`, `cancelled`, `expired`, and `closed`. The token and token hash are never included. Other server failures return operation-specific `500` codes: `HOUSEHOLD_INVITATION_FAILED`, `HOUSEHOLD_INVITATIONS_LOOKUP_FAILED`, `HOUSEHOLD_INVITATION_ACCEPTANCE_FAILED`, `HOUSEHOLD_INVITATION_CANCELLATION_FAILED`, or `COPARENT_REMOVAL_FAILED`.

Set `FRONTEND_INVITATION_URL` in the private `.env` to the frontend acceptance page, for example `http://localhost:3000/accept-invitation` locally; production requires HTTPS. Resend uses the existing `RESEND_API_KEY` and `RESEND_FROM_EMAIL`. The invitation link carries its one-time token in the URL fragment (`#token=...`), not the query string, so browsers do not send it to the frontend server in the HTTP request. The React `/accept-invitation` page reads and clears the fragment, then submits the token in the JSON body to the accept endpoint. The invitee must be signed in to a verified account with the invited email address.

### Two-account Postman verification

Set the blank `ownerLoginEmail`, `ownerLoginPassword`, `coParentLoginEmail`, and `coParentLoginPassword` values in a private local Postman environment to two verified accounts; the co-parent account must not already own or belong to another household. Do not save real values in the tracked environment, export/share the filled environment, or commit credentials. Ensure the owner already has a household, and configure Resend to deliver to an inbox you control.

Run **Login as Owner → Send Co-parent Invitation → (optional) Create Duplicate Invitation → List Household Invitation Status → Login as Co-parent → Accept Household Invitation → Get Shared Household → List Shared Family Members → Login as Owner Before Removal → Remove Co-parent → Login as Co-parent After Removal → Verify Co-parent Household Access Revoked → Verify Co-parent Family Access Revoked**. Postman keeps the session cookie automatically; each login switches the cookie to that adult's own session. To accept, copy the token after `#token=` in the invitation email into the private `invitationToken` environment value. The successful Postman test clears that value. Do not paste the token into chat or a tracked file.

To test cancellation instead, send an invitation and run **Cancel Pending Invitation** before accepting it; the token then becomes invalid. Send a new invitation to continue the acceptance test. Automated tests use mocked persistence and do not send email or write to MongoDB.

### Development-only invitation token issuer

When Resend cannot deliver to a test address, issue a pending invitation directly in an approved development database without sending email. The CLI requires `NODE_ENV=development`, an interactive terminal, and typing `CONFIRM` at the database prompt. It verifies the owner's account and household and reuses the normal invitation service for eligibility checks, seven-day expiry, secure token generation, and hash-only persistence. The raw token is printed once after database disconnection; it is never returned by an API, sent to Resend, stored, or logged. Acceptance still requires the matching verified co-parent account and authenticated session.

In PowerShell, set the local development database configuration in `.env`, then run this command with the actual email addresses of the existing household owner and invited account:

```powershell
$env:NODE_ENV = 'development'
npm run households:issue-invitation -- --owner-email "owner@example.test" --invited-email "coparent@example.test"
```

Confirm that the configured MongoDB database is disposable or explicitly approved for development by typing `CONFIRM`. Copy the printed token into the **local** Postman environment's `invitationToken` value only; do not save/export the filled environment or change the tracked blank placeholder. Then run **Login as Co-parent → Accept Household Invitation → Get Shared Household → List Shared Family Members → Login as Owner Before Removal → Remove Co-parent → Login as Co-parent After Removal → Verify Co-parent Household Access Revoked → Verify Co-parent Family Access Revoked**. Skip **Send Co-parent Invitation** in this flow because the CLI already created the pending invitation. The acceptance request clears the local token after success.

### Resend setup

1. Create a Resend account, add a domain you control in the [Resend Domains dashboard](https://resend.com/domains), and publish the DNS records Resend provides until the domain is verified.
2. Create an API key in the [Resend API Keys dashboard](https://resend.com/api-keys). Set `RESEND_API_KEY` in the ignored local `.env`; do not commit or share it.
3. Set `RESEND_FROM_EMAIL` to a sender address on the verified domain, such as `notifications@your-domain.example`. A plain address is sent as `ParentSOS <notifications@your-domain.example>`; an already formatted sender such as `ParentSOS <notifications@your-domain.example>` is passed through without double-wrapping.
4. Set `FRONTEND_VERIFICATION_URL` to the frontend verification page. The backend adds the raw token as a `token` query parameter. Set `FRONTEND_INVITATION_URL` to the frontend invitation-acceptance page; the backend adds the invitation token as a URL fragment. Production URLs must use HTTPS. Each page must submit its token to the corresponding existing endpoint.
5. Configure `EMAIL_VERIFICATION_TOKEN_TTL_SECONDS` and the existing registration policy versions. If `RESEND_API_KEY` is configured, the backend validates `RESEND_FROM_EMAIL` at startup. Production startup requires a valid sender address and stops with a clear configuration error if it is missing or malformed. The API key remains private and is never logged.

### Local Postman testing

Manual verification is required; automated tests do not connect to MongoDB or Resend. Configure `.env` for an approved development/disposable database, `RESEND_API_KEY`, `RESEND_FROM_EMAIL` on the verified domain, the frontend URL, and the existing registration consent versions. In a PowerShell session, configure a clearly synthetic test lifetime (not an approved production duration), then check the database and start the backend:

```powershell
$env:NODE_ENV = 'development'
$env:EMAIL_VERIFICATION_TOKEN_TTL_SECONDS = '900'
npm run db:check
npm run dev
```

Import the master collection and local environment. To receive a real email, set the local `registrationEmailOverride` variable to a fresh address in an inbox you control and use a sender domain verified in your Resend account. The “Register valid account” prerequest uses this override when set; otherwise, it keeps generating a synthetic `.test` address. Registration stores the chosen address in `registeredEmail` and sends the first verification message automatically.

For one controlled delivery check, start the backend on port `4000`, select the private **ParentSOS Local** Postman environment, set `registrationEmailOverride` to a fresh address you control, and send **Authentication → Registration → Register valid account** once. The endpoint does not require login and returns `201` with `emailVerified: false`; it sends the verification message after account creation. Do not run registration in a repeated or collection-wide test because the email address is unique. Open the Resend dashboard's **Emails** page and confirm the message shows sender `ParentSOS <notifications@parentsos.ai>` and a delivered/accepted status; then check that inbox (including spam). Postman's other requests and automated tests do not send real messages.

If you already have an unverified development account, the alternative is **Authentication → Email Verification → Resend verification email** with `registeredEmail`, provided no challenge was sent in the last 60 seconds. It requires no session and returns generic `202`; it sends only if the account is eligible. A verified account does not receive a verification email from this endpoint.

To test resend, wait at least 60 seconds after registration, then send **Authentication > Email Verification > Resend verification email**. The Postman test checks the generic `202` response; it does not assert delivery. Check the recipient inbox and spam folder. For verification through Postman, copy the `token` query value from the email link into the local `verificationToken` variable, then send “Verify valid token.” The frontend page must perform this same API call when a user opens the link.

“Reuse consumed token” should be sent after successful verification. “Unknown token,” “Malformed token,” and “Missing token” exercise generic errors and request validation. To test expiration, use an unverified account and wait longer than its configured token lifetime before sending “Expired token.” Do not run these state-changing requests as a collection-wide automatic sequence.

The guarded CLI token issuer remains available only for synthetic `.test` accounts without an unexpired challenge. It can be used after a previous challenge expires if delivery is unavailable; it requires `NODE_ENV=development` and interactive confirmation that the database is disposable or approved. It prints a raw token once. Never save a token in a shared/exported environment, source control, or logs.

For Compass verification, inspect the synthetic account in `users` and its token document in `emailverificationtokens`: after success, `emailVerifiedAt` and `consumedAt` should be timestamps; `tokenHash` should remain a hash. TTL cleanup is asynchronous, so an expired record may disappear later. Never include a raw token or full token hash in screenshots or shared reports.

## Gmail connection

**KAN-83 verification.** Follow the [F1 Windows and Postman Desktop Free procedure](./KAN83_LIVE_TEST.md) for one sequence on ports 4000 and 5173. Use the new **KAN-83 F1 - Controlled Gmail verification** folder (27 requests). Earlier per-stage folders remain available for individual checks. Never run the entire master collection. The worker has database-wide scope across eligible connections. A test mailbox variable alone cannot isolate it.

Gmail connection is a separate, authenticated OAuth flow, not Google Sign-In. Each connection belongs to one ParentSOS `User`; one Google mailbox can be connected only once, and one ParentSOS user can connect multiple Gmail addresses. The Gmail flow requests only `https://www.googleapis.com/auth/gmail.readonly`. It stores access and refresh tokens encrypted with AES-256-GCM and never returns them. Connection setup reads no message bodies or attachments. Stage D permits separate approved, on-demand access.

Configure these values in the ignored local `.env`:

| Variable | Value |
| --- | --- |
| `GOOGLE_OAUTH_CLIENT_ID` | OAuth 2.0 Web application client ID |
| `GOOGLE_OAUTH_CLIENT_SECRET` | OAuth 2.0 Web application client secret |
| `GOOGLE_OAUTH_CALLBACK_URL` | `http://localhost:4000/api/integrations/gmail/callback` locally; use the registered HTTPS URL in deployment |
| `GOOGLE_CALENDAR_OAUTH_CALLBACK_URL` | `http://localhost:4000/api/integrations/calendar/callback` locally; this is separate from the Gmail callback |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | Base64url-encoded random 32-byte key; generate locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` |

Google configuration is validated only when that provider is used, so missing credentials do not stop the existing API or health endpoint. Keep the shared encryption key stable and private; losing or changing it makes stored credentials undecryptable and affected accounts must reconnect.

### Google Cloud setup

1. In [Google Cloud Console](https://console.cloud.google.com/), select project `parentsos-515017` and confirm both the Gmail API and Google Calendar API are enabled.
2. Open **Google Auth Platform > Branding** and configure the app name and support details. Under **Audience**, choose **External** and keep the app in **Testing** while developing.
3. Under **Audience > Test users**, add the designated Gmail test account that will complete the consent flow.
4. Under **Data Access**, add `https://www.googleapis.com/auth/gmail.readonly` for Gmail, plus these Calendar scopes: `https://www.googleapis.com/auth/calendar.calendarlist.readonly`, `https://www.googleapis.com/auth/calendar.events.readonly`, `https://www.googleapis.com/auth/calendar.events`, and `https://www.googleapis.com/auth/userinfo.email`. The Calendar write scope is requested only after an authenticated user explicitly starts the separate write-authorization flow.
5. Under **Clients**, create an **OAuth client ID** of type **Web application**. Add both exact backend callback URLs to **Authorized redirect URIs**: `http://localhost:4000/api/integrations/gmail/callback` and `http://localhost:4000/api/integrations/calendar/callback`. Use their registered HTTPS equivalents in deployment. No browser-origin client or JavaScript secret is needed.
6. Put the client ID, secret, both callback URLs, and generated encryption key in local `.env`. Never paste secrets into chat or commit them. Restart the backend after changing the environment.

Google testing-mode refresh tokens for external apps can expire after seven days when using Gmail scopes; expect to reconnect the test account if that occurs. Production consent-screen verification and credential deployment are not implemented here.

### Local browser verification

For the current local configuration, serve the development OAuth page on `http://localhost:5173` using [the F1 browser command](./KAN83_LIVE_TEST.md#3-browser-postman-and-mailbox-selection) with `FRONTEND_ORIGIN=http://localhost:5173` and backend port 4000. The older standalone script uses port 3000.

Open `http://localhost:5173`, enter a verified ParentSOS test account and its password, choose **Gmail** or **Google Calendar**, then select **Sign in and continue to Google**. The page sends credentials only in the JSON login body; it does not put credentials or cookies in URLs or save them. The browser stores the HttpOnly session cookie, redirects through Google consent/account selection, and returns to a safe connection summary. To inspect connections in that same browser, open `http://localhost:4000/api/integrations/gmail/connections` or `http://localhost:4000/api/integrations/calendar/connections`. Each callback requires the same browser session that started its OAuth flow.

For production, separately hosted sites may encounter browser third-party-cookie restrictions; see the session guidance above and use a same-site custom domain or same-origin reverse proxy.

### Gmail API contract

All operations except the callback require the authenticated ParentSOS session cookie (`parentsos.sid`). Login with `POST /api/auth/login` first. The callback is a browser navigation from Google and validates a short-lived, single-use state bound to that same server-side session.

| Method and path | Success | Errors |
| --- | --- | --- |
| `GET /api/integrations/gmail/authorize` | `302` redirect to Google consent/account selection | `401 UNAUTHENTICATED`, `503 GMAIL_INTEGRATION_NOT_CONFIGURED`, `500 GMAIL_AUTHORIZATION_FAILED` |
| `GET /api/integrations/gmail/callback` | `200` with safe `data.connection` metadata for the standard flow, or safe completion HTML with a popup ID; correlates to the initiating popup, posts status only, closes, or uses the same-origin bridge | `400 INVALID_OAUTH_STATE`, `400 GMAIL_AUTHORIZATION_CANCELLED`, `400 GMAIL_AUTHORIZATION_CODE_MISSING`, `401 UNAUTHENTICATED`, `500 GMAIL_OAUTH_FAILED`, `502 GMAIL_OAUTH_FAILED`, `503 GMAIL_INTEGRATION_NOT_CONFIGURED` |
| `GET /api/integrations/gmail/connections` | `200` with `{ "data": { "connections": [...] } }` | `401 UNAUTHENTICATED`, `500 GMAIL_CONNECTIONS_FAILED` |
| `GET /api/integrations/gmail/connections/:id/labels?search=inbox` | `200` with matching label metadata | `401 UNAUTHENTICATED`, `404 GMAIL_CONNECTION_NOT_FOUND`, `409 GMAIL_RECONNECT_REQUIRED`, `429 GMAIL_RATE_LIMITED`, `502 GMAIL_LABELS_FAILED`, `503 GMAIL_INTEGRATION_NOT_CONFIGURED` |
| `DELETE /api/integrations/gmail/connections/:id` | `204`; removes the local connection before attempting Google revocation | `401 UNAUTHENTICATED`, `404 GMAIL_CONNECTION_NOT_FOUND`, `500 GMAIL_DISCONNECT_FAILED` |

Connection summaries contain `id`, `email`, `status` (`connected` or `reconnect_required`), `createdAt`, and `updatedAt`. The Postman list request selects a single unambiguous connection. Multiple accounts require a private local `gmailTestMailbox` match. OAuth consent itself must be completed in a browser, not by pasting a code into Postman. Postman has its own cookie jar: run **Login - Valid Account** there before **List Gmail Connections → Get Gmail Labels → Disconnect Gmail Connection**. This accesses the same account data but does not share the browser cookie.

Expired or revoked authorization detected during Gmail API calls marks the connection `reconnect_required`; start the browser authorization flow again to restore access. Disconnect removes local access even if Google revocation is unavailable. Tests mock Google and persistence; live OAuth requires the Google credentials and test user above.

### Gmail sender discovery and monitoring preferences

These APIs use the session cookie `parentsos.sid` and resolve the Gmail connection using both its ID and the signed-in User ID. Household or co-parent access does not grant access to another adult's Gmail connection. Sender discovery fetches at most 25 messages per request by default (maximum 50), and requests only `metadata` with the `From` header. It locally filters sender display names and normalized addresses case-insensitively, then deduplicates by normalized email. Search is limited to each bounded recent-message page; it is not Gmail-wide exhaustive substring search. Use `nextPageToken` as the `pageToken` query value to continue through older messages. Deleted messages during a page scan are skipped. Message bodies and attachments are not retrieved or stored.

| Method and path | Success | Main errors |
| --- | --- | --- |
| `GET /api/integrations/gmail/connections/:id/senders?search=school&limit=25` | `200` with `{ "data": { "senders": [{ "name": "School Office", "email": "office@school.example" }], "nextPageToken": "..." } }` | `400 VALIDATION_ERROR` / `INVALID_GMAIL_PAGE_TOKEN`, `401 UNAUTHENTICATED`, `404 GMAIL_CONNECTION_NOT_FOUND`, `409 GMAIL_RECONNECT_REQUIRED`, `429 GMAIL_RATE_LIMITED`, `502 GMAIL_SENDERS_FAILED`, `503 GMAIL_INTEGRATION_NOT_CONFIGURED`; unexpected database failures can return `500 GMAIL_SENDERS_FAILED` |
| `GET /api/integrations/gmail/connections/:id/labels?search=inbox` | `200` with matching existing label metadata; an empty search returns all available labels | `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `404 GMAIL_CONNECTION_NOT_FOUND`, `409 GMAIL_RECONNECT_REQUIRED`, `429 GMAIL_RATE_LIMITED`, `502 GMAIL_LABELS_FAILED`, `503 GMAIL_INTEGRATION_NOT_CONFIGURED` |

### KAN-83 Stage A - monitoring authorization (KAN-11)

Use the authenticated session cookie, `credentials: 'include'`, backend `http://localhost:4000` and UI / `FRONTEND_ORIGIN` `http://localhost:5173`. Keep sender discovery and label search separate from monitoring. Each account has its own settings. Never submit owner or household IDs. Preference writes and both monitoring endpoints enforce the existing origin check.

| Endpoint | Successful response |
| --- | --- |
| `GET /api/integrations/gmail/connections/:id/preferences` | 200 with `data.preferences` |
| `PUT /api/integrations/gmail/connections/:id/preferences` | 200 with the saved `data.preferences` |
| `GET /api/integrations/gmail/connections/:id/monitoring` | 200 with `data.monitoring` including the effective selections for review |
| `PUT /api/integrations/gmail/connections/:id/monitoring` | 200 with the updated `data.monitoring` |

**Save preferences.** Send both approved arrays. Each optional blocked array retains its stored value when omitted. An explicit `[]` clears that array. Missing legacy block lists read as empty. Use at most 100 entries per array. Submit a single bare address per sender, with no display name. Addresses are trimmed, lowercased and deduplicated. Label IDs are case-sensitive. Newly introduced IDs are checked against this connection. Replace the example IDs with labels from that mailbox.

```json
{
  "senderEmails": ["office@school.example"],
  "labelIds": ["Label_123"],
  "blockedSenderEmails": ["other@school.example"],
  "blockedLabelIds": ["Label_456"]
}
```

Example preferences response

```json
{"data":{"preferences":{"senderEmails":["office@school.example"],"labelIds":["Label_123"],"blockedSenderEmails":["other@school.example"],"blockedLabelIds":["Label_456"],"connectionStatus":"connected","revision":2}}}
```

**Review and approve.** Load monitoring after saving preferences and when switching accounts. Display all four lists for that specific connection. New and existing connections start disabled with `approvedAt: null`. Only the connection owner who also owns a household can enable. A co-parent can manage their own Gmail account and disable monitoring. Membership grants no access to another person's connection.

Use an initially unchecked approval control. Send the exact revision and policy version returned with the reviewed scope. Reset approval on edits or account changes. Enabling checks the current Gmail grant and all selected labels via the labels API, including a grant check for sender-only selections.

```json
{"enabled":true,"monitoringApproved":true,"revision":2,"policyVersion":"gmail-monitoring-v1"}
```

Example monitoring response after approval

```json
{
  "data": {
    "monitoring": {
      "enabled": true,
      "connectionStatus": "connected",
      "revision": 3,
      "policyVersion": "gmail-monitoring-v1",
      "approvedAt": "2026-12-27T15:00:00.000Z",
      "scope": {
        "senderEmails": ["office@school.example"],
        "labelIds": ["Label_123"],
        "blockedSenderEmails": ["other@school.example"],
        "blockedLabelIds": ["Label_456"]
      }
    }
  }
}
```

**Disable immediately** with `{"enabled":false}`. No Gmail call, household check or revision is required. Local disconnect deletes the connection before attempting Google revocation. Reauthorization preserves preferences on an existing record and requires new monitoring approval. Detected revocation clears approval and sets `reconnect_required`.

**Authorization boundary.** The connection revision advances on scope changes, explicit clearing, approval changes and grant changes. Saving the same nonempty selections preserves it. A missing legacy revision is zero. Approval stores the server time, user, household, approved selections, revision and technical policy version. Adding an approved source, removing a block or clearing all approvals disables monitoring. Reductions keep the existing time boundary while invalidating old work. Future intake must verify the current owner, household, connection, revision and active approval, and reject provider receipt times before approval. Require a single unambiguous sender mailbox and complete message labels. Blocks win across categories, then an exact sender **or** any approved label qualifies. Empty selections match nothing.

Google OAuth, monitoring approval and sensitive-content processing approval are separate. This stage defines no final consent wording, sensitive-content permission, synchronization, ingestion, attachment processing or retention policy.

**Errors.** Handle `400 VALIDATION_ERROR` for missing approval, invalid fields, empty activation or conflicts (including retained blocks), and `400 INVALID_GMAIL_LABEL_IDS` for unknown IDs. A missing session returns 401, disallowed origin or ineligible owner 403, and missing or foreign connection 404. On `409 GMAIL_MONITORING_CHANGED` reload and request a fresh review. On `409 GMAIL_RECONNECT_REQUIRED` prompt for reconnection. Handle 429 throttling, 502 provider failure, 503 missing configuration and 500 internal errors without automatic consent retries.

**Postman Desktop Free.** Use a disposable household owner and an empty test Gmail connection authorized through the browser. Log in separately in Postman. Set `baseUrl`, `frontendOrigin` and set `gmailTestMailbox` privately, then list connections to populate `gmailMonitoringConnectionId`. Send the five **KAN-83** requests individually. Save synthetic preferences, review disabled scope, approve only that test scope, disable and clear the test selections. Expect 200 throughout and a server timestamp only while approved. Stop before approval if the account or selections differ. The existing Gmail folder includes disconnect. Avoid running that folder as cleanup.

### KAN-83 Stage B - Gmail Source persistence (KAN-11)

**Internal contract.** `persistGmailSource` in `src/services/gmailSources.ts` accepts trusted job context plus one provider metadata candidate. There is no new endpoint or worker. The service checks the current owner, household, connection, approval, exact revision, receipt boundary and Stage A sender/label rules. It writes both the connection and household in the insert transaction so concurrent permission changes or deletion force a retry or rejection. Results are `created`, `duplicate` or `ineligible`. Validation and infrastructure errors abort the operation.

**Source schema.** `gmail_email` requires private `gmail` provenance. It contains the original connection ID, owner-scoped mailbox digest, message ID, optional thread ID, receipt time, match category, approval and monitoring revisions, availability and optional MIME part references. A part ID identifies an inline part when no separate attachment ID exists. References carry no scan verdict, filename, body, subject, sender, raw MIME or bytes. Availability starts as `referenced` and can represent `unavailable`. Access always depends on current authorization. Processing remains `not_started`. Manual approval, text, title and KAN-82 stored attachments are forbidden on this kind.

**Uniqueness and privacy.** Reuse the unique `(householdId, dedupeKey)` index. The `gmail:v1:` key hashes the owner ID, stable mailbox digest and case-sensitive Gmail message ID with SHA-256. The mailbox digest uses the owner and normalized, provider-confirmed Gmail address. It is pseudonymous and stable across same-address reconnections. Address renames or reassignment need a future identity policy. A duplicate never returns, changes or reauthorizes the original. A disconnected reference stays bound to its original connection. The household pagination and sparse unique storage-key indexes are unchanged. No TTL was added.

**Sync state.** Each GmailConnection can contain one private `syncState` subdocument. The connection ID already enforces uniqueness. Monitoring approval owns the activation time, owner, household and approved scope. The parent owns the current revision. Optional progress includes `checkpointAt`, `lastSuccessfulAt`, a decimal string `historyId`, failure count, sanitized failure category and retry time. Activation initializes fresh state. Reductions preserve progress under the original approval. Disable, expansion, revocation and OAuth renewal clear it. Disconnect and transactional account deletion remove it with the connection. Stage C adds bounded checkpoint advancement and a per-connection lease.

**Compatibility.** Manual create and upload endpoints cannot submit Gmail records. Stage D extends owner-visible list and detail responses with minimal Gmail metadata and keeps provider-backed downloads separate from stored files.

**Isolated checks.** Set `PARENTSOS_TEST_MONGOD` to a local executable and run `npm test -- src/models/GmailSource.test.ts src/services/gmailSources.test.ts src/services/attachmentLifecycle.test.ts`. The two integration suites each spawn and verify a loopback replica set in their own temporary directory, then stop it and remove the fixtures. Without the executable setting those integration cases skip. No application database is used.

### KAN-83 Stage C - manually triggered Gmail synchronization

Use the ParentSOS session cookie, `Origin: http://localhost:5173` and backend `http://localhost:4000`. Both operations enforce the existing origin policy, return `Cache-Control: no-store` and accept no query parameters or work settings. Only the connection owner who also owns the approved household can run sync. A missing or foreign connection returns 404. Status reads never call Gmail.

| Operation | Contract |
| --- | --- |
| `POST /api/integrations/gmail/connections/:id/sync` | Send no body or `{}`. Runs one synchronous bounded request. 200 includes the outcome, including partial progress. |
| `GET /api/integrations/gmail/connections/:id/sync-status` | 200 with the same safe summary. Possible states are `disabled`, `reconnect_required`, `idle`, `running`, `partial`, `complete` and `failed`. |

Example POST body and example 200 payload for either operation

```json
{}
```

```json
{
  "data": {
    "sync": {
      "status": "partial",
      "lastSuccessfulAt": "2026-12-27T15:00:00.000Z",
      "eligible": 3,
      "registered": 2,
      "duplicates": 1,
      "hasMore": true,
      "failure": null,
      "failureCount": 0,
      "workerEnabled": true,
      "trigger": "manual",
      "paused": false,
      "nextRunAt": "2026-12-27T15:00:32.000Z",
      "retryAt": null
    }
  }
}
```

Counts describe the latest request, with zero counts during a running claim. `lastSuccessfulAt` starts null and changes only after a complete window. When `hasMore` is true on a successful POST, the enabled worker schedules continuation. With the worker off, send another POST manually. An overlapping run returns 409. Calls never start an asynchronous job. Mail arriving after the fixed upper boundary belongs to a subsequent window, even when `hasMore` is false.

**Provider requests.** Existing `gmail.readonly` only. With approval at the start of the synthetic interval [1767225600123, 1767229200000) ms, one sender and two labels generate three independent `users.messages.list` searches. Each uses `userId=me`, `fields=messages(id),nextPageToken`, `includeSpamTrash=false`, at most 10 results and an opaque page token only on continuation.

```json
[
  {"q":"from:\"office@school.example\" after:1767225601 before:1767229200"},
  {"q":"after:1767225601 before:1767229200","labelIds":["Label_1"]},
  {"q":"after:1767225601 before:1767229200","labelIds":["Label_2"]}
]
```

Searches are generated from validated settings only. Ambiguous search syntax is rejected. Candidate IDs are deduplicated within each request. Each distinct candidate uses `users.messages.get` with the following parameters.

```json
{"userId":"me","id":"synthetic_1","format":"metadata","metadataHeaders":["From"],"fields":"id,internalDate,labelIds,payload(headers(name,value))"}
```

The provider filter rounds the lower bound down and the upper bound up to seconds, with a strict floor at approval rounded up. Locally require exact epoch milliseconds within the approved half-open interval, one unambiguous From mailbox and Stage A eligibility. Spam, trash and blocks win. No thread reads, subjects, snippets, recipients, bodies, MIME data or attachment references are requested. Stage B stores minimal eligible provenance. Its unique index handles repeated candidates across requests. Stage D exposes eligible references through the Sources API.

**Server limits.** Positive integer settings are optional. Invalid limits fail before any message request.

| Setting | Default | Maximum |
| --- | ---: | ---: |
| `GMAIL_SYNC_WINDOW_MINUTES` | 1440 | 10080 |
| `GMAIL_SYNC_MAX_PAGES` | 8 | 50 |
| `GMAIL_SYNC_MAX_CANDIDATES` | 40 | 200 |
| `GMAIL_SYNC_CONCURRENCY` | 3 | 5 |
| `GMAIL_SYNC_TIMEOUT_MS` | 20000 | 60000 |

**Recovery.** Windows progress oldest first, starting at the current approval time. With automatic polling disabled, later windows overlap by the smaller of one minute and 10% of the configured window. See Stage E for enabled recovery. Never move the checkpoint by a message timestamp. Embedded private state pins the window, revision, query position and next page token. Each completed page can resume independently. Only completion of every search advances the checkpoint. A failed page can replay safely. A replacement lease fences stale writes. Disabling, disconnect, account deletion, approval changes and preference revisions invalidate stale work. Token refresh is conditional on the live claim and existing credentials. An omitted refresh token is preserved.

**Errors.** Standard `error.code` and `error.message` apply. 400 rejects parameters, 401 requires login and 403 denies origin or household access. For 409, inspect the code before retrying. Review monitoring when disabled, changed or invalid. Wait for `GMAIL_SYNC_BUSY`, reconnect for `GMAIL_RECONNECT_REQUIRED`, or repeat after `GMAIL_SYNC_PAGE_RESET` restarts the affected search within its pinned window. Deleted messages are skipped. Quota failures return 429, interactive transient reads retry at most once before 502, missing configuration returns 503, and deadline expiry returns 504. Interrupted leases expire. Database cleanup and HTTP completion can take longer than the provider deadline.

**Postman Desktop Free, future verification only.** Use a disposable owner and test mailbox. Log in, run **Gmail Integration / List Gmail Connections**, then send individual requests. A single mailbox selects the sync target. For multiple mailboxes, set `gmailTestMailbox` privately to the exact intended address and list again. Selection is also required to populate the Stage A monitoring target. Check the reviewed scope and explicitly approve only test senders or labels. The Stage C folder never activates monitoring. Send synthetic messages after approval with approved, blocked and unrelated examples. Run **Run one bounded Gmail sync** then **Get Gmail sync status**. Check 200, expected counts, continuation and no additional registrations on replay. Disable monitoring and clear only disposable selections. Avoid the disconnect request unless specifically authorized. No source deletion policy is implied.

### KAN-83 Stage D - Gmail content and attachment access

**Frontend handoff for Ibrahim.** Use the session cookie with `credentials: 'include'`, backend `http://localhost:4000` and UI / `FRONTEND_ORIGIN` `http://localhost:5173`. All operations require the current household owner. Gmail access also requires that same adult's original active connection, matching mailbox, active approval, household, original approval revision and exact monitoring revision. No new Google scope is needed.

| Endpoint | 200 response |
| --- | --- |
| `GET /api/sources?limit=20` | Mixed, cursor-paginated `data.sources` and `data.nextCursor`. Gmail visibility is filtered before pagination. |
| `GET /api/sources/:id` | `data.source` with minimal metadata. Neither GET grants access or fetches provider content. |
| `POST /api/sources/:id/content-approval` | Save or withdraw per-message approval. Send the authorized Origin and JSON body. |
| `GET /api/sources/:id/content` | On-demand plain text and unverified attachment information after approval. |
| `GET /api/sources/:id/attachments/:attachmentId/download` | Authenticated binary attachment after validation and a clean scan. Use the opaque ID from the content response. |

**List and detail.** Existing note, typed document and file response shapes are unchanged. For `gmail_email`, render a generic label and the receipt time. The connection ID is the same ParentSOS identifier as in List Gmail Connections. No provider ID, subject, snippet, filename or body appears here. A null attachment count means unknown until opened. Example list and detail responses follow.

```json
{"data":{"sources":[{"id":"640000000000000000000001","kind":"gmail_email","connectionId":"640000000000000000000002","receivedAt":"2026-12-27T14:30:00.000Z","availability":"referenced","contentApproved":false,"processingStatus":"not_started","createdAt":"2026-12-27T14:31:00.000Z","attachmentCount":null}],"nextCursor":null}}
```

```json
{"data":{"source":{"id":"640000000000000000000001","kind":"gmail_email","connectionId":"640000000000000000000002","receivedAt":"2026-12-27T14:30:00.000Z","availability":"referenced","contentApproved":false,"processingStatus":"not_started","createdAt":"2026-12-27T14:31:00.000Z"}}}
```

**Provisional approval.** Ask for a separate affirmative action for this message and its attachments. Never approve on page load or infer consent from OAuth, monitoring, login or another email. Do not preselect the control. The product team still needs to approve final wording and any standing sensitive-content permission. No permission for AI or sharing is implied.

Example POST body and response

```json
{"contentApproved":true}
```

```json
{"data":{"approval":{"id":"640000000000000000000001","contentApproved":true}}}
```

Send `{"contentApproved":false}` to withdraw. Clear displayed text and attachment state on withdrawal, account switch, authorization failure or logout. A private approval ID, server timestamp and revision are bound to the immutable source identity. Replacement or withdrawal invalidates in-flight reads. Repeated reads of this message are allowed while that approval and its scope remain valid. Changes to preference scope advance the monitoring revision, so earlier Gmail records are hidden even on reductions. A duplicate sync or reconnect never rebinds them. A future policy for reviewing older references remains open.

**Read content.** Only request after approval and an intentional open. Example 200 response

```json
{
  "data": {
    "content": {
      "id": "640000000000000000000001",
      "display": {
        "subject": "KAN83 M1 manual",
        "senderName": "Maple School",
        "senderEmail": "office@school.example",
        "sentAt": "2026-12-27T14:29:00.000Z",
        "receivedAt": "2026-12-27T14:30:00.000Z",
        "matchedBy": "sender"
      },
      "text": "KAN-83 synthetic notice",
      "attachments": [{
        "id": "g_0123456789abcdef0123456789abcdef",
        "displayName": "kan83-test.pdf",
        "contentType": "application/pdf",
        "sizeBytes": 832,
        "status": "unverified"
      }]
    }
  }
}
```

Render `text` as a plain React text node with preserved whitespace. Never inject HTML, auto-link, fetch remote resources or log content. Null means no readable body within limits. Attachment statuses are `unverified`, `unsupported`, `too_large`, `unavailable` and `calendar`. Only offer downloads for `unverified`. Display names and declared types are informational. Calendar files receive no parsing or actions. Use authenticated fetch for downloads and release any local blob URL immediately after use. Keep content out of persistent browser storage, analytics and exception reports.

**Provider and resource limits.** Check current local access and read minimal From, label and receipt metadata before one restricted FULL message and again before release. Verify identity and Stage A eligibility, including blocks, spam and trash. The FULL field mask selects message ID, labels and bounded MIME part headers, types, names, references and data. Gmail can include inline file bytes. These stay in request memory. Opening never fetches separate named files. Up to two external text-body parts may be requested. Plain text is preferred, with HTML converted to inert text using the existing SAX parser and supported charsets decoded via TextDecoder. No conversation, remote image or link is fetched.

**Approved display fields.** Render `data.content.display` as untrusted plain text. Never use HTML injection or log, persist or cache the response. The server reads only top-level Subject, From and Date for display from the existing FULL result. It uses the normalized sender address from the required eligibility check. A name is accepted only for that same mailbox. This address does not authenticate the sender. Missing or ambiguous eligibility information still blocks release.

- `subject`, `senderName` and `sentAt` can be null. Use a generic subject, fall back to the address and omit the sent date when absent. Duplicate or unsafe headers are ignored. Display limits are 500 for subject and 200 for name after decoding. The sent time accepts conventional mail dates with numeric offsets or UT, UTC or GMT. Render ISO timestamps in the user's time zone and label `receivedAt` as received.
- `matchedBy` is the original match category (`sender`, `label` or `both`). No label names, recipient lists, raw headers or Gmail IDs are included. List and detail remain minimal even after approval. Clear display fields on withdrawal or loss of access. The Stage D content request and controlled request 17 check this contract without saving header values.

**Short frontend verification for display metadata (pending).** The earlier 27-request live run covered the original content contract. For a future authorized check use a signed-in owner, a controlled connected mailbox with active monitoring and one identifiable synthetic Gmail Source. Use the frontend or individual API calls. The numbered F1 folder enforces sequence order.

1. Find the intended reference by connection and receipt time. Confirm list and detail omit `display`. For an unapproved test message, GET content should return 403 without data.
2. With explicit permission for that message only, POST `{"contentApproved":true}` to `/api/sources/:id/content-approval`. GET `/api/sources/:id/content` and expect 200. Compare the subject, sender, sent and received times and match category with the fixture. Verify plain-text rendering, nullable fallbacks where applicable and unchanged text and attachment behavior.
3. Withdraw that test approval with `{"contentApproved":false}`. Clear the view and verify that another content GET returns 403 without data. Record only pass/fail results. Do not export headers or cookies.

- Stream limits apply before JSON decoding, including errors. Allow 64 KiB for metadata, 12 MiB each for FULL and a requested file, and a 26 MiB request budget reserved by response ceiling. An oversized envelope can prevent opening the message.
- Limit MIME depth to 8, parts to 100, headers per part to 200 and decoded text input to 256 KiB. The provider deadline is 45 seconds. Allow two active content operations per process and one per user. Database and response completion can add time.
- A download re-reads the authorized message and resolves its opaque part ID. PDF, JPEG, PNG and XLSX require at most 8 MiB, matching type, signature and structural checks, then a clean ClamAV scan of the exact bytes. Start local clamd as documented for KAN-82. Gmail downloads require no local file store or S3. No manual three-file cap applies. Responses use no-store, attachment disposition and nosniff. No raw body, MIME, filename or binary is added to the database.

**Failures.** Handle 400 validation, 401 unauthenticated, 403 ownership/origin or `CONTENT_APPROVAL_REQUIRED`, 404 inaccessible source or missing part, 409 `GMAIL_ACCESS_CHANGED` or `GMAIL_RECONNECT_REQUIRED`, and 410 `GMAIL_MESSAGE_UNAVAILABLE` for a missing original. A reference is no guarantee of provider availability. GET requests do not create approvals or persist availability changes. Credential refresh and detected revocation still apply. File errors use 413 size, 415 type, 422 unreadable/password-protected/unsafe and 503 scanner unavailable. For 429 throttling, 502 provider failure or 504 timeout, offer a later retry without granting new permission. Example rejection

```json
{"error":{"code":"CONTENT_APPROVAL_REQUIRED","message":"Explicit approval is required for this message."}}
```

**Postman Desktop Free, future manual check only.** Use a disposable owner and explicitly selected `gmailTestMailbox` via List Gmail Connections. Follow Stages A and C with one new synthetic email containing `KAN-83 synthetic notice` and a benign `kan83-test.pdf`. Keep monitoring enabled for this test. Run Stage D requests individually. The listing requires one matching Gmail reference on a single page. Review its receipt time and verify the initial 403. Only for the intended fixture, edit the approval request's null value to true locally and send once. Leave the collection default unchanged. Expect 200 for approval, content and scanned PDF. Withdraw approval, verify denial again if desired, then disable monitoring and clear disposable preferences. No Gmail original is changed or deleted.

**Sources screen guidance**

- For optional written context with uploads, use multipart `note` or `typed_document` with `text` and one to three repeated `files` fields. A file-only submission accepts an optional title and omits text. There is no separate per-file description. Gmail may have multiple attachments. Use each current opaque ID independently.
- A Gmail reference with `availability: referenced` can become inaccessible. An unknown count is not zero. Treat `unverified` as requiring a validated and scanned download. Disable download for `unsupported`, `too_large`, `unavailable` and `calendar`. A `text/calendar` or `.ics` part is identified on approved open. Show an invitation indicator only. Structured invitation parsing belongs to future PPRRF 2.6 work. No Calendar event is created or changed.
- Preserve unsaved drafts on validation or upload errors. Clear stale content after 403, 404, 409 or 410. Review the specific error before prompting for approval, reconnect or a retry. Failed uploads have no saved Source history. A provider 410 does not update stored availability.
- **KAN-8 remains open.** No individual Source deletion or automatic Source expiry exists. Disconnect stops intake and hides affected references. Manual text and stored files have separate account cleanup. The proposed 30-day raw email period is unconfirmed. Decide retention and deletion of references, files, future extracted items, backups and suppression of re-ingestion with the client. Consent wording, co-parent visibility and notification behavior remain open.

### KAN-83 Stage E - Automatic Gmail metadata discovery

The backend starts the worker only when enabled and connected to MongoDB. Importing the Express app starts no timers. Each enabled process handles **all eligible connections in its database**. Only current household owners with connected Gmail, explicit current approval and a nonempty approved selection can sync. The worker uses the Stage C list and metadata calls. It never reads full messages, downloads attachments, grants content approval or changes Gmail. Stage D consent remains separate.

**Configuration** (also in `.env.example`). Times are milliseconds. Invalid values fail startup.

| Setting | Default | Accepted values |
| --- | ---: | --- |
| `GMAIL_SYNC_WORKER_ENABLED` | false | true or false |
| `GMAIL_SYNC_INTERVAL_MS` | 900000 | 60000 to 86400000 |
| `GMAIL_SYNC_TICK_MS` | 15000 | 5000 to 60000 |
| `GMAIL_SYNC_CONTINUATION_MS` | 30000 | 10000 to polling interval |
| `GMAIL_SYNC_WORKER_CONCURRENCY` | 2 | 1 to 5 simultaneous connections per process |
| `GMAIL_SYNC_BATCH_SIZE` | 8 | 1 to 50 connections per pass |
| `GMAIL_SYNC_RETRY_LIMIT` | 4 | 0 to 10 retries after the first failure |
| `GMAIL_SYNC_BACKOFF_MS` | 60000 | 10000 to 3600000 |
| `GMAIL_SYNC_MAX_BACKOFF_MS` | 3600000 | base backoff to 86400000 |
| `GMAIL_SYNC_LEASE_GRACE_MS` | 10000 | 1000 to 60000 beyond the request timeout |
| `GMAIL_SYNC_LOOKBACK_MS` | 3600000 | 60000 to 86400000 |
| `GMAIL_SYNC_SHUTDOWN_MS` | 5000 | 500 to 30000 for the worker to drain |

**Scheduling and recovery.** The partial `gmail_monitoring_due` index orders connected approvals by due time and ID. Existing unscheduled approvals are due on the first pass. Each batch gives each selected connection one bounded slice. The next pass waits a tick after completion. Startup, ticks and scheduled delays use jitter up to 10% of the corresponding interval. Manual and automatic runs share an atomic lease. Claims store expiry as the fallback due time. Restart preserves schedules and pinned pages. SIGINT and SIGTERM stop intake, abort active requests and wait up to the worker deadline. Expired claims cannot publish or release a replacement lease.

With the worker enabled, both paths revisit up to the configured lookback before the last completed boundary, capped at half a window and clipped at approval. Duplicate matches are expected. Later arrivals enter the next window. Indexing or label changes beyond that overlap can be missed. Gmail search uses whole seconds, so rounding approval forward can exclude messages in the first fractional second. This is bounded polling without History or Pub/Sub.

**Reading sync status.** `workerEnabled` describes the responding server. `trigger` records the current or latest run (`manual`, `automatic` or null). `nextRunAt` is the earliest scheduled time. Actual completion depends on the next available batch. It can be null during a run, before the first claim, while paused or when the worker or monitoring is off. Successful partial work resumes after the continuation delay. Logs contain startup, aggregate batch counts and generic operational warnings.

- Expiring tokens refresh when possible. A detected invalid grant or lost permissions clears monitoring and returns `reconnect_required`. Sync can distinguish `authorization` from `insufficient_permissions`. Reconnect and review monitoring again. KAN-79 can use the existing reconnect state. No notification email is sent.
- Check `failure`, `failureCount` and `paused` even if `hasMore` is true. Quota, network and timeout failures back off exponentially with jitter up to the configured cap. The worker makes no immediate retry. `retryAt` is the provider's Retry-After floor for either path and may extend beyond that cap. An interrupted run can resume after shutdown or lease expiry.
- Exhausted retries or configuration failures pause automatic attempts. Repair the cause, then use one successful manual sync to resume. Invalid selections or stale access require a fresh review. Disable clears scheduling immediately, disconnect removes the connection and account deletion removes it transactionally.

### KAN-83 Stage F2 - Integration verification

The backend implements monitoring and preferences, metadata-only discovery, private references, per-message approval, on-demand scanned downloads and opt-in polling. The pre-display baseline passed 696 tests in 75 files, including four disposable replica-set suites. Typecheck, build and whitespace checks passed.

The developer confirmed all 27 Postman Desktop requests, including expected denials, using synthetic messages in an existing controlled Gmail mailbox. The mailbox was not empty or dedicated. Live checks covered Google OAuth, monitoring approval, sender and label precedence, unrelated mail exclusion, manual sync, deduplication, Source listing and detail, per-message approval and withdrawal, text retrieval, automatic polling and monitoring deactivation.

Request 18 initially returned 404. The opaque ID now binds the Source, MIME path and part ID. Only the latest authorized Gmail read supplies the external attachment ID for download. The live PDF download passed real ClamAV scanning and both Postman and independent PowerShell SHA-256 checks. See the [live test guide](./KAN83_LIVE_TEST.md).

**Boundary decision.** Gmail documents [second-based search dates](https://developers.google.com/workspace/gmail/api/guides/filtering) and [millisecond internalDate](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages). A broader query could return pre-approval IDs. Screening them by receipt time would require requesting their metadata. Keep the initial provider lower bound rounded forward and recheck exact times locally. Overlap repairs delayed indexing within its window but cannot repair that first fractional second. Never substitute an unbounded historical scan.

**Frontend handoff.** Authenticate on the owner session. Review the exact preferences and server revision before activating. Reload on a stale revision, show reconnect and retry states, identify individual references by receipt time and explicitly collect per-message approval. Support withdrawal and display content as plain text. Keep the distinction between a Gmail reference and a stored manual attachment. A real preference change can hide prior references. Repeating the same nonempty selection, including a reordered set, preserves the revision and approvals.

**Still open.** Client decisions cover consent wording, retention, earlier revisions, co-parent access and notification policy. KAN-79 delivery is separate. Deployment requires a transaction-capable MongoDB, provisioned indexes including `gmail_monitoring_due` and Source uniqueness, private OAuth and encryption keys, production OAuth verification, current private scanner signatures, quota and concurrency sizing across instances, and observation of pauses and retries. Keep automatic polling off until approved. Neither KAN-83 nor PPRRF 2.5 is signed off.

## Summary preferences

Each signed-in ParentSOS User—including a co-parent—has independent summary settings. Preferences are stored against the session user, not the household, and do not require a Gmail connection. `GET /api/summary-preferences/me` returns the saved values or defaults without creating a record; `PUT /api/summary-preferences/me` replaces all settings. Both use the existing `parentsos.sid` session, and PUT also validates the request origin.

The demo's Slide 26 illustrates a weekly Monday 6 PM summary in `America/Toronto`, but explicitly says default frequency/time and pause rules need client confirmation. Until confirmed, the API uses these conservative defaults: weekly, Monday, 18:00, `America/Toronto`, and paused (`enabled: false`) to avoid implying that delivery is active. The weekly day is required for weekly settings and is `null` for daily settings. These are implementation assumptions, not confirmed product defaults.

| Method and path | Success | Main errors |
| --- | --- | --- |
| `GET /api/summary-preferences/me` | `200` with saved settings or defaults, calculated `nextSummaryAt` (or `null`), and `deliverySchedulingActive: false` | `401 UNAUTHENTICATED`, `500 SUMMARY_PREFERENCES_LOOKUP_FAILED` |
| `PUT /api/summary-preferences/me` | `200` with the saved settings and updated preview | `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 ORIGIN_NOT_ALLOWED`, `500 SUMMARY_PREFERENCES_UPDATE_FAILED` |

Example PUT body:

```json
{
  "frequency": "weekly",
  "deliveryTime": "18:00",
  "timeZone": "America/Toronto",
  "weeklyDay": "sunday",
  "enabled": true
}
```

`deliveryTime` uses 24-hour `HH:mm`, `timeZone` must be accepted by the runtime's IANA time-zone database, and `frequency` is `daily` or `weekly`. The response shape is `{ "data": { "preferences": { ... }, "nextSummaryAt": "2026-11-29T23:00:00.000Z", "deliverySchedulingActive": false } }`. `nextSummaryAt` is the next future occurrence converted to UTC; the selected time and weekday are interpreted in the selected zone, including daylight-saving changes. If a spring-forward gap makes the chosen local time nonexistent, the preview advances to the first valid local minute; if a fall-back time occurs twice, it uses the earlier occurrence and does not preview the repeated time a second time. Paused preferences have no next preview.

The date is a calculated preview only. `deliverySchedulingActive` remains false: there are no background jobs and no summary emails are sent by this feature. The master Postman **Summary Preferences** folder contains default retrieval, daily save/get, weekly update, pause, and resume requests; run them after **Authentication → Login - Valid Account**. The first request expects an account with no saved preference record. Postman reuses its login session cookie. The local environment and collection provide synthetic delivery-time, weekday, and time-zone variables; preview requests capture the calculated value in `summaryNextPreviewAt`.

Frontend handoff: GET the current settings to initialize daily/weekly selection, time picker, weekday (weekly only), time-zone control, and enabled/pause toggle. Submit the full preference object with PUT. Use `nextSummaryAt` for the preview in the selected time zone; when it is `null`, show no upcoming summary. Do not describe the preview as an active scheduled job while `deliverySchedulingActive` is false.

## Dashboard API

`GET /api/dashboard/me` requires the existing `parentsos.sid` session and returns `{ "data": { ...dashboard } }`. It reads only the signed-in User's account, Gmail, Calendar, and summary settings. Household access and family-member counts use the existing owner/accepted-co-parent rules. A user without a household still receives `200` with `household.id`, `name`, and `role` set to `null` and a family-member count of zero. It does not call Google APIs or create dashboard data. Missing session returns `401 UNAUTHENTICATED`; a missing account for a stale session returns the same code; database errors return `500 DASHBOARD_LOOKUP_FAILED`.

The stable response shape is:

```json
{
  "data": {
    "account": {
      "id": "65f1a4b2c3d4e5f678901234",
      "displayName": "Maya Chen",
      "email": "maya@example.test",
      "emailVerified": true,
      "registrationMethod": "email_password"
    },
    "household": {
      "id": "65f1a4b2c3d4e5f678901236",
      "name": "Chen Household",
      "role": "owner",
      "familyMemberCount": 2,
      "coParent": {
        "membershipStatus": "accepted",
        "latestInvitation": {
          "id": "65f1a4b2c3d4e5f678901237",
          "status": "accepted",
          "expiresAt": "2026-12-01T12:00:00.000Z"
        }
      }
    },
    "gmail": {
      "connectedAccountCount": 1,
      "reconnectRequiredCount": 0,
      "connections": [
        { "id": "65f1a4b2c3d4e5f678901238", "status": "connected" }
      ],
      "selectedSenderCount": 2,
      "selectedLabelCount": 1,
      "sourceSelectionComplete": true,
      "sourceSelectionStatus": "complete"
    },
    "calendar": {
      "optional": true,
      "connectedAccountCount": 1,
      "reconnectRequiredCount": 0,
      "connections": [
        {
          "id": "65f1a4b2c3d4e5f678901239",
          "status": "connected",
          "selectedCalendarCount": 1
        }
      ],
      "selectedCalendarCount": 1,
      "setupStatus": "connected"
    },
    "summaryPreferences": {
      "frequency": "weekly",
      "deliveryTime": "18:00",
      "timeZone": "America/Toronto",
      "weeklyDay": "monday",
      "enabled": true,
      "configured": true,
      "nextSummaryAt": "2026-11-30T23:00:00.000Z",
      "deliverySchedulingActive": false
    },
    "setup": {
      "complete": true,
      "steps": [
        {
          "id": "account",
          "title": "ParentSOS account",
          "status": "complete",
          "required": true,
          "actionable": false,
          "navigationId": "account-settings"
        },
        {
          "id": "household",
          "title": "Create or join a household",
          "status": "complete",
          "required": true,
          "actionable": true,
          "navigationId": "household-settings"
        },
        {
          "id": "family-members",
          "title": "Add family members",
          "status": "complete",
          "required": false,
          "actionable": true,
          "navigationId": "family-members"
        },
        {
          "id": "gmail-connection",
          "title": "Connect Gmail",
          "status": "complete",
          "required": false,
          "actionable": true,
          "navigationId": "connected-accounts"
        },
        {
          "id": "gmail-sources",
          "title": "Select Gmail sources",
          "status": "complete",
          "required": false,
          "actionable": true,
          "navigationId": "gmail-source-selection"
        },
        {
          "id": "calendar-connection",
          "title": "Connect and select calendars",
          "status": "complete",
          "required": false,
          "actionable": true,
          "navigationId": "connected-accounts"
        },
        {
          "id": "summary-preferences",
          "title": "Choose summary preferences",
          "status": "complete",
          "required": false,
          "actionable": true,
          "navigationId": "summary-preferences"
        }
      ],
      "incompleteSteps": []
    },
    "sections": {
      "recentlyFound": { "status": "not_implemented", "items": [] },
      "needsAttention": { "status": "not_implemented", "items": [] },
      "suggestedActions": { "status": "not_implemented", "items": [] },
      "recentSummaries": { "status": "not_implemented", "items": [] }
    }
  }
}
```

An account can be verified before it is associated with a household. Under AC22, required setup remains incomplete until the verified account creates or joins a household; the remaining steps are optional:

```json
{
  "data": {
    "account": {
      "id": "65f1a4b2c3d4e5f678901240",
      "displayName": "Jordan Lee",
      "email": "jordan@example.test",
      "emailVerified": true,
      "registrationMethod": "email_password"
    },
    "household": {
      "id": null,
      "name": null,
      "role": null,
      "familyMemberCount": 0,
      "coParent": null
    },
    "gmail": {
      "connectedAccountCount": 0,
      "reconnectRequiredCount": 0,
      "connections": [],
      "selectedSenderCount": 0,
      "selectedLabelCount": 0,
      "sourceSelectionComplete": false,
      "sourceSelectionStatus": "not_connected"
    },
    "calendar": {
      "optional": true,
      "connectedAccountCount": 0,
      "reconnectRequiredCount": 0,
      "connections": [],
      "selectedCalendarCount": 0,
      "setupStatus": "not_connected"
    },
    "summaryPreferences": {
      "frequency": "weekly",
      "deliveryTime": "18:00",
      "timeZone": "America/Toronto",
      "weeklyDay": "monday",
      "enabled": false,
      "configured": false,
      "nextSummaryAt": null,
      "deliverySchedulingActive": false
    },
    "setup": {
      "complete": false,
      "steps": [
        {
          "id": "account",
          "title": "ParentSOS account",
          "status": "complete",
          "required": true,
          "actionable": false,
          "navigationId": "account-settings"
        },
        {
          "id": "household",
          "title": "Create or join a household",
          "status": "not_started",
          "required": true,
          "actionable": true,
          "navigationId": "household-settings"
        },
        {
          "id": "family-members",
          "title": "Add family members",
          "status": "not_started",
          "required": false,
          "actionable": false,
          "navigationId": "family-members"
        },
        {
          "id": "gmail-connection",
          "title": "Connect Gmail",
          "status": "not_started",
          "required": false,
          "actionable": true,
          "navigationId": "connected-accounts"
        },
        {
          "id": "gmail-sources",
          "title": "Select Gmail sources",
          "status": "not_started",
          "required": false,
          "actionable": false,
          "navigationId": "gmail-source-selection"
        },
        {
          "id": "calendar-connection",
          "title": "Connect and select calendars",
          "status": "not_started",
          "required": false,
          "actionable": true,
          "navigationId": "connected-accounts"
        },
        {
          "id": "summary-preferences",
          "title": "Choose summary preferences",
          "status": "not_started",
          "required": false,
          "actionable": true,
          "navigationId": "summary-preferences"
        }
      ],
      "incompleteSteps": [
        {
          "id": "household",
          "title": "Create or join a household",
          "status": "not_started",
          "required": true,
          "actionable": true,
          "navigationId": "household-settings"
        },
        {
          "id": "gmail-connection",
          "title": "Connect Gmail",
          "status": "not_started",
          "required": false,
          "actionable": true,
          "navigationId": "connected-accounts"
        },
        {
          "id": "calendar-connection",
          "title": "Connect and select calendars",
          "status": "not_started",
          "required": false,
          "actionable": true,
          "navigationId": "connected-accounts"
        },
        {
          "id": "summary-preferences",
          "title": "Choose summary preferences",
          "status": "not_started",
          "required": false,
          "actionable": true,
          "navigationId": "summary-preferences"
        }
      ]
    },
    "sections": {
      "recentlyFound": { "status": "not_implemented", "items": [] },
      "needsAttention": { "status": "not_implemented", "items": [] },
      "suggestedActions": { "status": "not_implemented", "items": [] },
      "recentSummaries": { "status": "not_implemented", "items": [] }
    }
  }
}
```

Setup is complete when the account is verified and the user is associated with a household as its owner or accepted co-parent, matching AC22. Family members, Gmail connection/source selection, Calendar, and summary preferences remain optional. `setup.steps` lists each step and whether it is required; `setup.complete` reflects only required steps. `setup.incompleteSteps` contains up to five actionable incomplete steps in stable priority order. IDs and `navigationId` values are frontend navigation keys, not backend URLs. Gmail source selection is complete only when every currently connected Gmail account has at least one selected sender or label; reconnect-required connections remain separately visible. Sender/label totals count selections per connection, so the same address selected on two accounts counts twice. Calendar is optional; its `setupStatus` distinguishes `connected`, `selection_incomplete`, `reconnect_required`, and `not_connected`. Summary defaults do not count as configured until the user saves them.

Owners receive their latest co-parent membership and invitation status without invitation email addresses or tokens. Accepted co-parents see the shared household and family-member count, but not owner invitation details. Removed or pending co-parents receive a household object with null ID/name/role, zero members, and no co-parent details. Gmail/Calendar connection arrays and summary preferences are always filtered to the authenticated user. Connection arrays contain only IDs, statuses, and selected counts; token data is never read for dashboard responses.

The demo's Recently Found, Needs Attention, Suggested Actions, and Recent Summaries sections do not yet have ingestion/action data. They are returned with `status: "not_implemented"` and empty `items`, not as a claim that no items were found. The dashboard reads MongoDB only and does not call Google, generate summaries, or schedule delivery.

The Postman sequence is **Authentication → Login & Logout → Login - Valid Account → Dashboard → Get Owner Dashboard**. For the co-parent request, use **Co-parent Invitations → Login as Co-parent → Dashboard → Get Co-parent Dashboard** after acceptance. For the unauthenticated request, run **Authentication → Login & Logout → Logout** first, then **Dashboard → Get Dashboard Without Login**; Postman shares its cookie jar across the collection.

Frontend handoff: use `account.displayName` for the welcome section; render the household card from `household.role`, name, and count; show Gmail and Calendar card counts/statuses; render the summary preview from `summaryPreferences`; and build Finish Setup from `setup.incompleteSteps`. Map `navigationId` values in the frontend. Show each future section's unavailable state when `status` is `not_implemented`. Owners may display `household.coParent`; co-parents receive only their accepted membership state.

## Google Calendar connection

Calendar is optional and is authorized independently from Gmail, even when both use the same Google account. Calendar connections and selected calendar IDs are stored separately from Gmail, owned by the authenticated ParentSOS `User`, and use the shared encrypted-token utility. Initial Calendar authorization requests only `calendar.calendarlist.readonly`, `calendar.events.readonly`, and `userinfo.email` (to identify the connected account). It does not grant event writing. A connected user must explicitly request the additional `calendar.events` scope through the write-authorization endpoint; Google consent is incremental and existing connections are never upgraded automatically. Granted scopes are stored with the Calendar connection, while access and refresh tokens remain encrypted. Reauthorization updates only the same owned connection and preserves its selected calendars and stored refresh token when Google does not return a replacement. Gmail connections and credentials are not modified.

All endpoints require the authenticated ParentSOS session cookie (`parentsos.sid`) except the Google callback, which also requires that same session and its Calendar-specific, short-lived, single-use state.

| Method and path | Success | Errors |
| --- | --- | --- |
| `GET /api/integrations/calendar/authorize` | `302` redirect to Google consent/account selection | `401 UNAUTHENTICATED`, `503 CALENDAR_INTEGRATION_NOT_CONFIGURED`, `500 CALENDAR_AUTHORIZATION_FAILED` |
| `GET /api/integrations/calendar/connections/:id/authorize-write` | `302` to explicit incremental Google consent for `calendar.events` | `401 UNAUTHENTICATED`, `404 CALENDAR_CONNECTION_NOT_FOUND`, `409 CALENDAR_RECONNECT_REQUIRED` / `CALENDAR_WRITE_ALREADY_AUTHORIZED`, `503 CALENDAR_INTEGRATION_NOT_CONFIGURED`, `500 CALENDAR_AUTHORIZATION_FAILED` |
| `GET /api/integrations/calendar/callback` | `200` with safe `data.connection` metadata for the standard flow, or safe completion HTML with a popup ID; correlates to the initiating popup, posts status only, closes, or uses the same-origin bridge | `400 INVALID_OAUTH_STATE`, `400 CALENDAR_AUTHORIZATION_CANCELLED` / `CALENDAR_WRITE_AUTHORIZATION_CANCELLED`, `400 CALENDAR_AUTHORIZATION_CODE_MISSING`, `401 UNAUTHENTICATED`, `403 CALENDAR_WRITE_SCOPE_MISSING`, `404 CALENDAR_CONNECTION_NOT_FOUND`, `500 CALENDAR_OAUTH_FAILED`, `502 CALENDAR_OAUTH_FAILED`, `503 CALENDAR_INTEGRATION_NOT_CONFIGURED` |
| `GET /api/integrations/calendar/connections` | `200` with connection summaries and selected IDs | `401 UNAUTHENTICATED`, `500 CALENDAR_CONNECTIONS_FAILED` |
| `GET /api/integrations/calendar/connections/:id/calendars` | `200` with available calendar `id`, `summary`, `primary`, `timeZone`, and `accessRole` | `401 UNAUTHENTICATED`, `404 CALENDAR_CONNECTION_NOT_FOUND`, `409 CALENDAR_RECONNECT_REQUIRED`, `502 CALENDARS_LIST_FAILED`, `503 CALENDAR_INTEGRATION_NOT_CONFIGURED` |
| `GET /api/integrations/calendar/connections/:id/selected-calendars` | `200` with `{ "data": { "calendarIds": ["primary"] } }` | `401 UNAUTHENTICATED`, `404 CALENDAR_CONNECTION_NOT_FOUND`, `500 CALENDAR_SELECTION_FAILED` |
| `PUT /api/integrations/calendar/connections/:id/selected-calendars` | `200` with saved `calendarIds`; body is `{"calendarIds":["primary"]}` | `400 CALENDAR_SELECTION_INVALID`, `400 CALENDAR_NOT_AVAILABLE`, `401 UNAUTHENTICATED`, `403 ORIGIN_NOT_ALLOWED`, `404 CALENDAR_CONNECTION_NOT_FOUND`, `409 CALENDAR_RECONNECT_REQUIRED`, `500 CALENDAR_SELECTION_FAILED` |
| `GET /api/integrations/calendar/connections/:id/events?calendarId=primary&maxResults=10` | `200` with one bounded page of events and optional `nextPageToken` | `400 CALENDAR_EVENTS_INVALID` or `CALENDAR_PAGE_TOKEN_INVALID`, `401 UNAUTHENTICATED`, `404 CALENDAR_CONNECTION_NOT_FOUND` or `CALENDAR_NOT_SELECTED`, `409 CALENDAR_RECONNECT_REQUIRED`, `502 CALENDAR_EVENTS_FAILED` |
| `POST /api/integrations/calendar/connections/:id/events` | `201` with safe `data.event` details | `400 CALENDAR_EVENT_INVALID`, `401 UNAUTHENTICATED`, `403 ORIGIN_NOT_ALLOWED` / `CALENDAR_WRITE_AUTHORIZATION_REQUIRED` / `CALENDAR_NOT_EDITABLE`, `404 CALENDAR_CONNECTION_NOT_FOUND` / `CALENDAR_NOT_SELECTED` / `CALENDAR_NOT_AVAILABLE`, `409 CALENDAR_RECONNECT_REQUIRED`, `502 CALENDAR_EVENT_CREATE_FAILED`, `503 CALENDAR_INTEGRATION_NOT_CONFIGURED` |
| `PATCH /api/integrations/calendar/connections/:id/events/:eventId` | `200` with safe updated `data.event` details | `400 CALENDAR_EVENT_ID_REQUIRED` / `CALENDAR_EVENT_ID_INVALID` / `CALENDAR_EVENT_INVALID` / `CALENDAR_EVENT_TIME_INVALID`, `401 UNAUTHENTICATED`, `403 ORIGIN_NOT_ALLOWED` / `CALENDAR_WRITE_AUTHORIZATION_REQUIRED` / `CALENDAR_NOT_EDITABLE`, `404 CALENDAR_CONNECTION_NOT_FOUND` / `CALENDAR_NOT_SELECTED` / `CALENDAR_NOT_AVAILABLE` / `CALENDAR_EVENT_NOT_FOUND`, `409 CALENDAR_RECONNECT_REQUIRED`, `502 CALENDAR_EVENT_UPDATE_FAILED`, `503 CALENDAR_INTEGRATION_NOT_CONFIGURED` |
| `DELETE /api/integrations/calendar/connections/:id/events/:eventId?calendarId=primary` | `204` with no response body | `400 CALENDAR_EVENT_ID_INVALID` / `CALENDAR_EVENT_INVALID`, `401 UNAUTHENTICATED`, `403 ORIGIN_NOT_ALLOWED` / `CALENDAR_WRITE_AUTHORIZATION_REQUIRED` / `CALENDAR_NOT_EDITABLE`, `404 CALENDAR_CONNECTION_NOT_FOUND` / `CALENDAR_NOT_SELECTED` / `CALENDAR_NOT_AVAILABLE` / `CALENDAR_EVENT_NOT_FOUND`, `409 CALENDAR_RECONNECT_REQUIRED` / `CALENDAR_RECURRING_SERIES_DELETE_NOT_ALLOWED`, `502 CALENDAR_EVENT_DELETE_FAILED`, `503 CALENDAR_INTEGRATION_NOT_CONFIGURED` |
| `DELETE /api/integrations/calendar/connections/:id` | `204`; deletes only the local Calendar connection | `401 UNAUTHENTICATED`, `403 ORIGIN_NOT_ALLOWED`, `404 CALENDAR_CONNECTION_NOT_FOUND`, `500 CALENDAR_DISCONNECT_FAILED` |

`calendarIds` must be available to that Google account; an empty array clears the selection. Events may be requested only from a selected calendar. `maxResults` is the page size: it defaults to 10 and accepts integers from 1 to 100. `timeMin` and `timeMax` are optional RFC3339 date-times; `timeMin` defaults to now and `timeMax`, when provided, must be later. `nextPageToken` is returned only when Google has another page; send it as `pageToken` with the same calendar, page size, and date range to continue. An invalid provider continuation token returns `400 CALENDAR_PAGE_TOKEN_INVALID`, so clients should restart at the first page. Existing consumers can continue reading `data.events` and ignore the optional token.

The API requests chronological start-time ordering and expands recurring events into instances. The response includes only event ID, summary, status, and start/end date/time fields; descriptions, locations, attendees, and full event bodies are neither returned nor stored. Each request is bounded to at most 100 events; clients must paginate rather than request an unlimited result set.

### Calendar event creation and update

Before creating or updating events, an authenticated user must explicitly authorize the additional `https://www.googleapis.com/auth/calendar.events` scope. From the same signed-in browser session used to connect Calendar, navigate to `GET /api/integrations/calendar/connections/:id/authorize-write` (replace `:id` with the user's connection ID). Google displays the additional consent; the existing Calendar callback validates the session-bound state and only records the grant if Google returns the new scope. If consent is declined, the existing read-only connection remains usable and write endpoints return `403 CALENDAR_WRITE_AUTHORIZATION_REQUIRED`. Existing connections are not silently upgraded; records created before scope tracking default to `canWriteEvents: false` and need this explicit authorization. If a connection is `reconnect_required`, first reconnect it through the normal `/api/integrations/calendar/authorize` flow, then grant write access. The connection summary exposes `canWriteEvents`; it is `false` until the user completes this flow.

Both write endpoints require the authenticated session cookie and an authorized `Origin`. The request must specify a calendar ID that is already selected on that owned connection. Before each write the API verifies the stored write grant and retrieves the calendar's current `accessRole`; only `writer` and `owner` roles are accepted. Readers and free/busy-only users cannot write, even if the calendar was previously selected. The API never accepts attendees and always asks Google not to send updates/invitations (`sendUpdates: "none"`).

Create a timed event with `POST /api/integrations/calendar/connections/:id/events`:

```json
{
  "calendarId": "primary",
  "title": "School Parent Meeting",
  "start": "2026-12-18T10:00:00-05:00",
  "end": "2026-12-18T11:00:00-05:00",
  "timeZone": "America/Toronto",
  "description": "Meeting with school teacher",
  "location": "School Office"
}
```

`calendarId`, `title`, RFC3339 offset date-times `start`/`end`, and an IANA `timeZone` are required. The end must be later than the start. Description and location are optional. Success is `201` with safe details such as:

```json
{
  "data": {
    "event": {
      "id": "google-event-id",
      "summary": "School Parent Meeting",
      "htmlLink": "https://calendar.google.com/calendar/event?eid=...",
      "status": "confirmed",
      "start": {
        "dateTime": "2026-12-18T10:00:00-05:00",
        "timeZone": "America/Toronto"
      },
      "end": {
        "dateTime": "2026-12-18T11:00:00-05:00",
        "timeZone": "America/Toronto"
      },
      "description": "Meeting with school teacher",
      "location": "School Office"
    }
  }
}
```

Google attendee data and tokens are never returned.

Update an existing event with `PATCH /api/integrations/calendar/connections/:id/events/:eventId`. `calendarId` is required in the body and must remain selected; supply only allowed fields to change:

```json
{
  "calendarId": "primary",
  "title": "School Parent Meeting - Rescheduled",
  "start": "2026-12-18T14:00:00-05:00",
  "end": "2026-12-18T15:00:00-05:00",
  "timeZone": "America/Toronto"
}
```

Allowed update fields are `title`, `start`, `end`, `timeZone`, `description`, and `location`; unknown fields (including attendees) are rejected. At least one event field must be provided. If only one time endpoint changes, the API reads the existing timed event and confirms the effective start remains earlier than the end before patching only the supplied fields. Nonexistent events return `404 CALENDAR_EVENT_NOT_FOUND`; unsupported all-day time-range updates return `400 CALENDAR_EVENT_TIME_INVALID`. Updates preserve unrelated event properties and never delete events. Success returns `200` with the same safe `data.event` shape as creation.

Troubleshooting: `403 CALENDAR_WRITE_AUTHORIZATION_REQUIRED` means the connection has not completed incremental consent; `403 CALENDAR_NOT_EDITABLE` means the current Google `accessRole` is not `writer` or `owner`; `403 CALENDAR_WRITE_SCOPE_MISSING` from the OAuth callback means Google did not grant the requested scope. Confirm the scope is listed under Google Auth Platform **Data Access**, start the browser authorization again, and accept the additional Calendar permission. Never paste authorization codes, tokens, or secrets into Postman variables or logs.

### Calendar event deletion (KAN-71)

Delete one event with `DELETE /api/integrations/calendar/connections/:id/events/:eventId?calendarId=<selected-calendar-id>`. The `calendarId` query parameter is required; the connection must belong to the authenticated user, the calendar must be selected and currently writable, and the stored `calendar.events` grant must be present. The route requires the authenticated session cookie and an authorized `Origin`. Success returns `204 No Content`; no event or OAuth details are returned. Invalid event IDs return `400 CALENDAR_EVENT_ID_INVALID`, a missing/invalid calendar ID returns `400 CALENDAR_EVENT_INVALID`, a missing event returns `404 CALENDAR_EVENT_NOT_FOUND`, and provider failures return `502 CALENDAR_EVENT_DELETE_FAILED`. Missing write consent and lost edit access use the same errors as event creation/update. Expired credentials mark the connection `reconnect_required` and return `409 CALENDAR_RECONNECT_REQUIRED`.

The endpoint first verifies the target event and refuses to delete a recurring-series master (`409 CALENDAR_RECURRING_SERIES_DELETE_NOT_ALLOWED`). A single occurrence may be deleted by its own occurrence event ID. The API accepts only one event ID and never performs bulk or automatic deletion. Frontend callers should obtain the connection and selected calendar from the existing connection/selection APIs, use the event ID returned when an event is created/read, and invoke DELETE only after an explicit user action or approval. No frontend or Suggested Actions workflow is included.

Calendar disconnect intentionally removes only the local Calendar connection and does **not** call Google's token revocation endpoint, because revocation can remove a shared Gmail grant for the same Google account. To revoke the Google app's overall grant, use the Google Account security settings; that can also affect Gmail.

For browser verification, use the local helper and select **Google Calendar**, complete Google consent, then open the connections endpoint above. For existing connection checks, log in in Postman and run **Google Calendar Integration → List Calendar Connections → List Available Calendars → Get Selected Calendars → List Upcoming Events**. For KAN-65 pagination, use **KAN-65 - Calendar Event Pagination** in this order: **List Calendar Connections - KAN-65 setup → Get Selected Calendars - KAN-65 setup → Get Calendar Events - First Page → Get Calendar Events - Next Page**. The first two requests populate the existing collection variables; the first-page request sets a 90-day date range and captures the continuation token. If Google returns no next-page token, the next-page request is skipped. Ensure the signed-in development account has a connected Calendar and at least one selected calendar. OAuth consent remains browser-only; Postman uses its own session cookie. Calendar access can become `reconnect_required` after expired/revoked authorization. Real provider access, MongoDB persistence, and browser behavior remain manual checks when credentials are configured.

For **KAN-70** manual verification, use a dedicated calendar named `ParentSOS KAN-70 Test Calendar`, grant the connected Google account `writer` or `owner`, and select it for that Calendar connection. Complete incremental write consent in the same authenticated browser session by visiting `http://localhost:4000/api/integrations/calendar/connections/<connection-id>/authorize-write`; do not attempt OAuth through Postman because callback state is bound to the browser session. Then run **KAN-70 - Calendar Event Create and Update** in order: **List Calendar Connections with Write Access → List Available Test Calendars → Get Selected Test Calendar → Create Test Calendar Event → Update Test Calendar Event**. The collection automatically captures the connection ID, requires exactly one available calendar with the dedicated name and an editor role, confirms it is selected before writing, captures the created event ID, then changes only its title. No private-environment calendar ID or other test-only value is required. The collection variables are a Postman convenience only; normal API clients supply their own connection/calendar/event IDs and do not depend on Postman scripts. Never run these write requests against a personal or production calendar.

For **KAN-71** Postman verification, first run the KAN-70 folder through **Update Test Calendar Event** so it captures the dedicated test connection, selected test calendar, and event ID it created. Then run **KAN-71 - Calendar Event Deletion → Delete KAN-70 Test Event**. This request is guarded by those captured KAN-70 collection variables and deletes only that test event; it does not search for or delete other events. Use only the dedicated `ParentSOS KAN-70 Test Calendar`.

For **KAN-72** Postman verification, point `MONGODB_URI` at an isolated local replica-set database (never a shared or production database). Use only a disposable synthetic account. In a private local environment set `kan72DisposableAccountConfirmed=true`, `kan72DeletionConfirmed=true`, `kan72TestEmail`, `kan72TestPassword`, `kan72VerificationToken`, and `kan72OldResetToken`. Run **KAN-72 - Immediate Account Deletion Test Sequence** in order: register, pause to provide the first verification token, verify, log in, create a disposable household and family member, request a password-reset token, pause to provide that token, delete, confirm the old session is invalid, reject old credentials and reset token, register again with the same email/password, replace the verification-token variable with the new token and verify, log in, confirm no household exists, create a fresh household, then confirm no old family members were inherited. Obtain reset/verification tokens only from the isolated test inbox or local development tooling; keep them private and never save them in the collection. This sequence physically deletes its synthetic account and household; never run it against production, personal, or shared-household accounts.

KAN-65 manual verification note: the user reports that the first and next page Postman requests returned `200 OK` with real Google events. The broader MongoDB persistence-across-restarts and browser-behavior checks remain unverified here.

### Frontend handoff for Ibrahim (KAN-70)

Calendar state is stored on the user's MongoDB-backed Calendar connection, not in the login session. The connection stores selected calendar IDs and granted OAuth scopes; access and refresh tokens are encrypted at rest and excluded from normal responses. This state survives logins and backend restarts when the same MongoDB database and encryption configuration are used. The existing automated tests mock persistence, so they do not independently verify a live database restart.

Use the authenticated ParentSOS session cookie (`parentsos.sid`) for every API call. Browser `fetch` calls must include credentials; mutation requests must also send an authorized `Origin`. Do not store or send Google access/refresh tokens from the frontend.

1. **Check readiness:** `GET /api/integrations/calendar/connections` returns `data.connections`, each with `id`, `email`, `status`, `selectedCalendarIds`, and `canWriteEvents`. A usable write connection has `status: "connected"` and `canWriteEvents: true`.
2. **Authorize once, only after an explicit user action:** if no Calendar connection exists, navigate the signed-in browser to `GET /api/integrations/calendar/authorize`. If its status is `reconnect_required`, use this same route to reconnect. To enable writes, explicitly direct the user to `GET /api/integrations/calendar/connections/:id/authorize-write`; Google asks for the incremental `calendar.events` scope. Both flows must use the same signed-in browser session. Refresh the connections list after the callback. Do not initiate consent on every page load.
3. **Select an editable calendar:** `GET /api/integrations/calendar/connections/:id/calendars` lists available calendars and their `accessRole`. Let the user choose one and save it with `PUT /api/integrations/calendar/connections/:id/selected-calendars`, body `{"calendarIds":["<calendar-id>"]}`. Read back with `GET /api/integrations/calendar/connections/:id/selected-calendars` if needed; a calendar must be selected and Google must report `writer` or `owner` when a write is attempted.
4. **Create or update only from an explicit user action/approval:** create with `POST /api/integrations/calendar/connections/:id/events`, including `calendarId`, `title`, offset-bearing `start`/`end`, and IANA `timeZone`; optionally include `description` and `location`. Update with `PATCH /api/integrations/calendar/connections/:id/events/:eventId`, including `calendarId` and only the allowed fields to change. Success returns `data.event` with safe fields such as `id`, `summary`, `htmlLink`, `status`, `start`, `end`, `description`, and `location`. The API does not expose attendees or OAuth tokens.

Recover by error code: `409 CALENDAR_RECONNECT_REQUIRED` → reconnect; `403 CALENDAR_WRITE_AUTHORIZATION_REQUIRED` → initiate the explicit write-consent flow; `403 CALENDAR_NOT_EDITABLE` → have the user choose an editable calendar; `404 CALENDAR_NOT_SELECTED` → select the calendar on that connection. A declined write-consent flow leaves read-only Calendar access usable. See the endpoint table above for full request and response status codes.

For KAN-71 deletion, use the same authenticated session, selected writable connection, and calendar ID as the create/update APIs. Send the one event ID to delete in the URL and `calendarId` in the query string; a `204` response has no JSON body. Treat `CALENDAR_RECURRING_SERIES_DELETE_NOT_ALLOWED` as a user-facing restriction and do not retry using the series master ID.

**Frontend handoff for Ibrahim (KAN-72):** submit the existing account-deletion request only after explicit user confirmation and required reauthentication. A successful response means active-database deletion completed and the session cookie was cleared. The endpoint refuses co-parent accounts and owners with another accepted household adult; it never deletes another adult’s account. Do not present backup erasure as part of this development/testing behavior.

**Frontend handoff for Ibrahim (KAN-65):** continue requesting selected calendars only. Fetch page one with `calendarId`, `maxResults` (1–100), and optional RFC3339 `timeMin`/`timeMax`; append `data.events` and request subsequent pages with `data.nextPageToken` as `pageToken`, preserving the same filters. Stop when `nextPageToken` is absent; on `400 CALENDAR_PAGE_TOKEN_INVALID`, restart at page one. The response remains `{ data: { events, nextPageToken? } }`; event fields and read-only access are unchanged.

### Available scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the TypeScript development server with watch mode |
| `npm run build` | Build the React frontend in `client/dist/` and compile the API into `dist/` |
| `npm start` | Run the compiled server |
| `npm run typecheck` | Check TypeScript without emitting files |
| `npm test` | Run the Vitest test suite |
| `node scripts/serve-gmail-oauth-test.mjs` | Serve the local-only Gmail/Calendar OAuth test page on port 3000 |
| `npm run auth:issue-verification-token -- --email <synthetic-user@example.test>` | Issue a one-time token for a confirmed development database |
| `npm run db:check` | Test the configured MongoDB connection |

## Current milestone

The PPRRF 2.3/2.4 milestone dates to December 4, 2026. The backend foundation, email/password and Google Identity Services sign-in with MongoDB-backed sessions, email verification, household APIs, family-member CRUD, owner-managed co-parent invitations/shared household access, Gmail OAuth, and Google Calendar read-only retrieval plus explicitly authorized event create/update APIs are implemented. See [PROJECT_STATUS.md](PROJECT_STATUS.md) for current manual verification and remaining checks. KAN-71 single-event Calendar deletion and KAN-72 immediate active-database deletion for eligible isolated accounts are implemented; deletion remains blocked for co-parent accounts and owners with another accepted adult. Backup erasure remains open. For PPRRF 2.5 Gmail metadata polling and approved on-demand content access, see KAN-83 Stages D and E above.

## Approved architecture

- Runtime: Node.js 22+
- Language: TypeScript
- Web server: Express
- Database: MongoDB
- Database client: Mongoose
- Configuration: dotenv
- Testing: Vitest
- Logging: structured safe logging without leaking secrets

## Backend foundation

The initial backend foundation included:

1. Initialize the backend project
2. Install required dependencies and dev tools
3. Configure Express and environment variables
4. Configure MongoDB and Mongoose
5. Establish and test the database connection
6. Implement a basic GET /api/health endpoint
7. Add basic error handling, safe logging, and security middleware
8. Configure scripts for development, build, and test
9. Add a minimal health endpoint test
10. Validate server, database, build, and tests

The User schema stores account identity, registration method, verification state, and separate legal-consent records. Email/password registration creates unverified users after required age and legal-consent confirmation. Email/password login requires a verified account and creates a MongoDB-backed session. Household records are separate and reference a primary account holder. Family members are household-scoped records rather than User accounts; an accepted, verified co-parent account can access the same household through its separate membership record.

## Status

- Step 1: Initialize Node.js + TypeScript backend project — complete
- Step 2: Install backend dependencies and development tools — complete
- Step 3: Configure Express and environment variables — complete
- Step 4: Configure MongoDB and Mongoose — complete
- Step 5: Establish and test the database connection — complete
- Step 6: Implement a basic GET /api/health endpoint — complete
- Step 7: Add safe logging, error handling, and security middleware — complete
- Step 8: Configure development, build, and test scripts — complete
- Step 9: Add a minimal automated health endpoint test — complete
- Step 10: Verify the server, database connection, build, and tests — complete

## MongoDB setup

Copy `.env.example` to `.env` and set `MONGODB_URI` to the approved development MongoDB connection string. The server connects to MongoDB before it starts accepting requests. Use `npm run db:check` to verify the configured connection, then use `npm run dev` to start the API. Never commit `.env` or share its credentials. Automated model and registration tests do not write to MongoDB; registration persistence was verified manually in MongoDB Atlas, but automated database uniqueness integration tests remain outstanding.

The User model and registration flow are implemented. The registration API writes a user record only when called with valid input and configured policy versions; no user records are created by the automated tests.
