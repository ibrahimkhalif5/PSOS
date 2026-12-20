# ParentSOS frontend/backend integration

The backend handlers and validators are the API contract. The complete route-by-route inventory and integration matrix are in [`../../docs/BACKEND_API_INVENTORY.md`](../../docs/BACKEND_API_INVENTORY.md).

## Sessions and client configuration

Set `VITE_API_BASE_URL` in the private `client/.env` to the backend origin. The frontend defaults to `http://localhost:4000`; local Vite runs on `http://localhost:3000`. `apiRequest` always sends `credentials: 'include'` and JSON request bodies. Authentication uses the backend's HttpOnly `parentsos.sid` session cookie; the client never reads or stores it. The parent protected route checks `/api/auth/me` and preserves the intended route when redirecting to sign in.

Set `VITE_GOOGLE_CLIENT_ID` in the client environment to the public Google OAuth client ID that matches the backend's `GOOGLE_OAUTH_CLIENT_ID`. This is an identifier, not a secret. Do not put backend secrets in client configuration.

## Authentication

- Registration, login, `/api/auth/me`, logout, email verification, and verification resend are integrated.
- Login and Registration render the same Google authentication component and submit credentials through one shared service to `POST /api/auth/google`. Existing Google users authenticate without registration consent; a new identity receives the shared age/Terms/Privacy consent interface before account creation. The client confirms the `/api/auth/me` session before navigating. Existing email/password accounts cannot be linked to Google by the backend.
- Forgot password submits to `POST /api/auth/forgot-password`; the UI respects the generic response and does not reveal account eligibility. Reset Password submits `token` and `newPassword` to `POST /api/auth/reset-password`. The backend reset email URL must target the client's `/reset-password` route with a `token` query parameter.
- Account Settings updates first and last name through `PATCH /api/auth/me` and supports eligible account deletion through `POST /api/auth/account-deletion`. Email changes, signed-in password changes, and privacy-record export are not provided by the backend. Deletion requires reauthentication and is blocked while accepted co-parent access remains.

Backend email/configuration requirements: approved `TERMS_OF_SERVICE_VERSION` and `PRIVACY_POLICY_VERSION`; `RESEND_API_KEY`; `RESEND_FROM_EMAIL`; and `FRONTEND_VERIFICATION_URL`, `FRONTEND_PASSWORD_RESET_URL`, and `FRONTEND_INVITATION_URL` as needed. Never commit actual credentials.

## Household and family

Family integrates household creation/lookup, family-member create/list/read/update/delete, and owner-only co-parent invitation creation/list/cancel/removal. Invitation acceptance reads a token from the URL fragment, checks the authenticated account, and sends the token in the JSON body to `POST /api/household-invitations/accept`. It is not put in a query parameter or browser storage and is removed from the address after acceptance. Invitation actions require the backend's role permissions; only an owner can manage invitations or remove a co-parent.

## Dashboard, preferences, and integrations

- Dashboard uses `GET /api/dashboard/me` for account, household, provider connection and setup information. Its four activity sections are explicitly `not_implemented`; the UI does not present sample activity as live data.
- Summary Preferences reads and saves `GET`/`PUT /api/summary-preferences/me`. The backend currently returns `deliverySchedulingActive:false`; saving a preference does not schedule or send a summary.
- Connected Accounts uses Gmail and Calendar authorize, callback, connection, source/calendar selection, and disconnect APIs. Gmail sender search supports continuation tokens. Gmail, Calendar, and Calendar write-consent callbacks use a flow-ID completion page and same-origin popup bridge. The app verifies connection status after popup closure before reporting a cancellation.
- Family Calendar reads selected Google Calendar events and supports continuation pages, using the backend's read-only event fields and date-range bounds. The UI does not create, edit, or delete calendar events.

Gmail/Calendar require backend Google OAuth credentials, provider callback URLs, and the 32-byte `GOOGLE_TOKEN_ENCRYPTION_KEY`. The callback origin, client ID, browser cookie, provider consent screen, and authorized JavaScript origins must match the deployment. The app uses `Cross-Origin-Opener-Policy: same-origin-allow-popups`; OAuth initiation and callback responses override it to `unsafe-none` so the cross-origin backend does not sever the opener.

## Not available from the backend

There is no document upload/storage API, AI extraction/processing or parent-confirmation persistence, notification/reminder API, email ingestion, family event/task/note CRUD, summary delivery scheduler, household rename/delete, privacy-record export, or administrator authentication/management. Documents & Forms, notifications, and activity are not simulated as if these capabilities existed. The operational `GET /api/health` endpoint is not used as a user-facing page.

## Verification scope

The integration mapping was checked statically against mounted backend routes, validators, and services. A frontend production build and lint do not prove live browser sessions, database persistence, Resend delivery, or Google OAuth. Those require controlled end-to-end testing with configured services.
