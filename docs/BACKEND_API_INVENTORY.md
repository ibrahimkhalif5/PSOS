# ParentSOS Backend API Inventory and Frontend Integration Matrix

**Source verification:** mounted routers in `src/app.ts`, route handlers, validators, services, session middleware, and current React service/page calls. Current backend reference: `origin/feature/backend-api` at `bd7b8ce` (Google Identity sign-in). This document records source contracts; it does not imply live credentials or provider services are configured.

## Common behavior

- Routes are mounted at the exact `/api/...` paths below. JSON request bodies are limited to 1 MB. Unknown routes return `404 { "error": "Route not found" }`; malformed JSON returns `400 INVALID_JSON`; uncaught errors return `500 { "error": "Internal server error" }`.
- Browser authentication is a 24-hour Mongo-backed Express session in HttpOnly `parentsos.sid`, not a bearer token. Frontend requests use `credentials: 'include'`; the cookie is not read or stored by React.
- CORS is restricted to `FRONTEND_ORIGIN`. State-changing routes marked **origin-checked** additionally use `requireAuthorizedOrigin` (`403 ORIGIN_NOT_ALLOWED`). Origin checks do not replace authentication.
- Validation errors are generally `400 { error: { code, message, details } }`. Most failures use the same `error` envelope. Deletes returning `204` have no body. No routes require an admin role; there are no admin APIs.

## Complete mounted endpoint inventory

### Health (1)

| Method and path | Purpose / request | Auth and permissions | Success | Validation and errors | Frontend status |
|---|---|---|---|---|---|
| `GET /api/health` | Service, environment, database state, timestamp; no input. | Public. | `200 { status, service, environment, database, timestamp }`. | No route validation; generic server errors may return `500`. | Not called by a user page; operational monitoring endpoint. |

### Authentication and account (10)

| Method and path | Purpose / request | Auth and permissions | Success | Validation and errors | Frontend status |
|---|---|---|---|---|---|
| `POST /api/auth/register` | JSON `firstName`, optional `lastName`, `email`, `password` (8 to 32 code points), and all three booleans `ageConfirmed`, `acceptTermsOfService`, `acceptPrivacyPolicy` must be `true`. Unknown fields rejected. | Public. | `201 { message, data: { user: { id, email, emailVerified:false } } }`; does not sign in. | `400 VALIDATION_ERROR`; `409 REGISTRATION_CONFLICT`; `503 REGISTRATION_UNAVAILABLE` if policy versions missing; `500 INTERNAL_SERVER_ERROR`. Email delivery can fail after account creation while response remains `201`. | **Integrated** in parent registration. |
| `POST /api/auth/login` | `{ email, password }`; unknown fields rejected. | Public, **origin-checked**; sets session cookie. | `200 { data: { user } }`. | `400 VALIDATION_ERROR`; `401 INVALID_CREDENTIALS`; `403 EMAIL_NOT_VERIFIED` or `ORIGIN_NOT_ALLOWED`; `500 LOGIN_FAILED`. | **Integrated** in parent login; 401/verification flows handled. |
| `POST /api/auth/google` | `{ credential }`; new accounts additionally require `ageConfirmed:true`, `acceptTermsOfService:true`, `acceptPrivacyPolicy:true`. Credential max 16,384 chars; consent fields, if supplied, must be booleans. | Public, **origin-checked**; verifies Google ID token server-side and sets session cookie. New account creation requires policy-version configuration. | `200 { data: { user, isNewUser } }`. Google identity email is already verified. | `400 VALIDATION_ERROR`, `GOOGLE_REGISTRATION_CONSENT_REQUIRED`, `GOOGLE_PROFILE_INCOMPLETE`, or `GOOGLE_SIGN_IN_UNAVAILABLE`; `401 GOOGLE_CREDENTIAL_INVALID`; `403 ORIGIN_NOT_ALLOWED`; `409 GOOGLE_ACCOUNT_CONFLICT`; `500 GOOGLE_SIGN_IN_FAILED`. | **Integrated** on parent login and registration using Google Identity Services; requires public `VITE_GOOGLE_CLIENT_ID` matching backend OAuth client ID. |
| `GET /api/auth/me` | Current profile; no body/query/path. | Session required. | `200 { data: { user: { id, firstName, lastName?, email, emailVerified } } }`. | `401 UNAUTHENTICATED`; `500 CURRENT_USER_FAILED`. | **Integrated** for session restoration, protected routing, header, and settings. |
| `PATCH /api/auth/me` | At least one of `{ firstName?: non-empty string, lastName?: string }`; unknown fields rejected; blank last name clears it. | Session required, **origin-checked**. | `200 { data: { user } }`. | `400 VALIDATION_ERROR`; `401 UNAUTHENTICATED`; `403 ORIGIN_NOT_ALLOWED`; `500 PROFILE_UPDATE_FAILED`. | **Integrated** in Account Settings. |
| `POST /api/auth/logout` | No body. Destroys session and clears cookie. | Session may be absent; **origin-checked**. | `204` empty. | `403 ORIGIN_NOT_ALLOWED`; `500 LOGOUT_FAILED`. | **Integrated** in parent navigation. |
| `POST /api/auth/verify-email` | `{ token }`; 43-character URL-safe one-time token. | Public; possession of emailed token. | `200 { message, data: { emailVerified:true } }`. | `400 VALIDATION_ERROR` or `INVALID_VERIFICATION_TOKEN`; `500 EMAIL_VERIFICATION_FAILED`. | **Integrated** in Verify Email page. |
| `POST /api/auth/resend-verification` | `{ email }`; valid email max 254 chars; unknown fields rejected. | Public. | Generic `202 { message }`; does not disclose eligibility. | `400 VALIDATION_ERROR`; delivery failures are logged/swallowed and still return `202`. | **Integrated** in Verify Email and unverified login. |
| `POST /api/auth/forgot-password` | `{ email }`; valid email max 254 chars; unknown fields rejected. | Public; IP rate-limited. | Generic `202 { message }`; does not disclose whether an eligible verified password account exists. | `400 VALIDATION_ERROR`; `429 PASSWORD_RESET_RATE_LIMITED`; mail/service failures are logged while generic `202` is retained. | **Integrated** in Forgot Password. Requires Resend and reset-link config. |
| `POST /api/auth/reset-password` | `{ token, newPassword }`; 43-character URL-safe token; password 8 to 32 code points; unknown fields rejected. | Public; token possession; IP rate-limited. | `200 { message }`; consumes token, updates password, invalidates existing sessions. | `400 VALIDATION_ERROR` or `INVALID_PASSWORD_RESET_TOKEN`; `429 PASSWORD_RESET_RATE_LIMITED`; `500 PASSWORD_RESET_FAILED`. | **Integrated** in Reset Password; reads emailed `?token=` query or legacy path token. |

### Household and co-parent invitations (7)

| Method and path | Purpose / request | Auth and permissions | Success | Validation and errors | Frontend status |
|---|---|---|---|---|---|
| `POST /api/households` | Optional `{ name?, cityProvince?, postalCode? }` strings; unknown fields rejected. | Session required; one household membership per account. | `201 { data: { household } }`. | `400 VALIDATION_ERROR`; `401 UNAUTHENTICATED`; `409 HOUSEHOLD_ALREADY_EXISTS`; `500 HOUSEHOLD_CREATION_FAILED`. | **Integrated** in Family setup. |
| `GET /api/households/me` | Current household. | Session; owner or accepted co-parent. | `200 { data: { household } }`. | `401 UNAUTHENTICATED`; `404 HOUSEHOLD_NOT_FOUND`; `500 HOUSEHOLD_LOOKUP_FAILED`. | **Integrated** in Family and dashboard. |
| `POST /api/households/invitations` | `{ email }`; normalized valid email max 254 chars. | Session + **origin-checked**; household owner only. | `201 { data: { invitation } }`; invitation expires after seven days. | `400 VALIDATION_ERROR`/`SELF_INVITATION_NOT_ALLOWED`; `401`; `403 OWNER_REQUIRED`/`ORIGIN_NOT_ALLOWED`; `404 HOUSEHOLD_NOT_FOUND`; `409 HOUSEHOLD_INVITATION_CONFLICT`; `503 INVITATION_EMAIL_UNAVAILABLE`; `500 HOUSEHOLD_INVITATION_FAILED`. | **Integrated** in Family co-parent controls. Requires Resend and invitation URL configuration. |
| `GET /api/households/invitations` | Returns invitation history and current co-parent status. | Session; owner only. | `200 { data: { invitations, coParent } }`. | `401`; `403 OWNER_REQUIRED`; `404 HOUSEHOLD_NOT_FOUND`; `500 HOUSEHOLD_INVITATIONS_LOOKUP_FAILED`. | **Integrated** in Family co-parent controls. |
| `POST /api/household-invitations/accept` | `{ token }`; 43-character URL-safe token. | Session + **origin-checked**; verified email must match invitation. | `200 { message, data:{ accepted:true } }`. | `400 VALIDATION_ERROR`/`INVALID_INVITATION_TOKEN`; `401`; `403 ORIGIN_NOT_ALLOWED`/`EMAIL_NOT_VERIFIED`/`INVITATION_EMAIL_MISMATCH`; `409 HOUSEHOLD_MEMBERSHIP_CONFLICT`; `500 HOUSEHOLD_INVITATION_ACCEPTANCE_FAILED`. | **Integrated** in Family invitation-fragment flow; token is submitted in JSON and removed from URL on success. |
| `DELETE /api/households/invitations/:id` | Cancel pending invitation; `:id` path parameter. | Session + **origin-checked**; owner only. | `204` empty. | `401`; `403 OWNER_REQUIRED`/`ORIGIN_NOT_ALLOWED`; `404 HOUSEHOLD_NOT_FOUND`/`HOUSEHOLD_INVITATION_NOT_FOUND`; `409 INVITATION_NOT_PENDING`; `500 HOUSEHOLD_INVITATION_CANCELLATION_FAILED`. | **Integrated** in Family invitation history. |
| `DELETE /api/households/co-parent` | Remove current co-parent; no body. | Session + **origin-checked**; owner only. | `204` empty. | `401`; `403 OWNER_REQUIRED`/`ORIGIN_NOT_ALLOWED`; `404 HOUSEHOLD_NOT_FOUND`/`COPARENT_NOT_FOUND`; `500 COPARENT_REMOVAL_FAILED`. | **Integrated** in Family. |

### Family members (5)

| Method and path | Purpose / request | Auth and permissions | Success | Validation and errors | Frontend status |
|---|---|---|---|---|---|
| `POST /api/family-members` | `{ name, nickname?, relationship?, school? }`; name non-empty; relationship in `child|partner|parent|self|other`; unknown fields rejected. | Session; owner or accepted co-parent; household required. | `201 { data:{ familyMember } }`. | `400 VALIDATION_ERROR`; `401 UNAUTHENTICATED`; `404 HOUSEHOLD_NOT_FOUND`; `500 FAMILY_MEMBER_CREATION_FAILED`. | **Integrated** in Family. |
| `GET /api/family-members` | List household members. | Session; owner or accepted co-parent; household required. | `200 { data:{ familyMembers } }`. | `401`; `404 HOUSEHOLD_NOT_FOUND`; `500 FAMILY_MEMBERS_LIST_FAILED`. | **Integrated** in Family. |
| `GET /api/family-members/:id` | Read one member. | Session; owner or accepted co-parent; ID must belong to household. | `200 { data:{ familyMember } }`. | `401`; `404 HOUSEHOLD_NOT_FOUND`/`FAMILY_MEMBER_NOT_FOUND`; `500 FAMILY_MEMBER_LOOKUP_FAILED`. | **Integrated** in Family edit flow. |
| `PATCH /api/family-members/:id` | Non-empty partial `{ name?, nickname?: string|null, relationship?: allowed|null, school?: string|null }`; unknown fields rejected. | Session; owner or accepted co-parent; ID scoped to household. | `200 { data:{ familyMember } }`. | `400 VALIDATION_ERROR`; `401`; `404 HOUSEHOLD_NOT_FOUND`/`FAMILY_MEMBER_NOT_FOUND`; `500 FAMILY_MEMBER_UPDATE_FAILED`. | **Integrated** in Family. |
| `DELETE /api/family-members/:id` | Delete one member. | Session; owner or accepted co-parent; ID scoped to household. | `204` empty. | `401`; `404 HOUSEHOLD_NOT_FOUND`/`FAMILY_MEMBER_NOT_FOUND`; `500 FAMILY_MEMBER_DELETION_FAILED`. | **Integrated** in Family. |

### Dashboard and summary preferences (3)

| Method and path | Purpose / request | Auth and permissions | Success | Validation and errors | Frontend status |
|---|---|---|---|---|---|
| `GET /api/dashboard/me` | Current account, household, Gmail/Calendar, summary preference and setup status; no input. Activity sections are explicitly `not_implemented`. | Session; current user only. | `200 { data: dashboard }`. | `401 UNAUTHENTICATED`; `500 DASHBOARD_LOOKUP_FAILED`. | **Integrated** in dashboard and family role display. Unsupported activity is labelled unavailable, not mocked. |
| `GET /api/summary-preferences/me` | Read saved preferences/defaults; no input. | Session; own account. | `200 { data:{ preferences, nextSummaryAt, deliverySchedulingActive } }`. | `401`; `500 SUMMARY_PREFERENCES_LOOKUP_FAILED`. | **Integrated** in Preferences and dashboard. |
| `PUT /api/summary-preferences/me` | Required `{ frequency: daily|weekly, deliveryTime: HH:mm, timeZone: valid IANA, weeklyDay: weekday for weekly or null for daily, enabled:boolean }`; unknown fields rejected. | Session + **origin-checked**; own account. | `200 { data:{ preferences, nextSummaryAt, deliverySchedulingActive } }`. | `400 VALIDATION_ERROR`; `401`; `403 ORIGIN_NOT_ALLOWED`; `500 SUMMARY_PREFERENCES_UPDATE_FAILED`. Scheduling/delivery is currently inactive. | **Integrated** in Preferences; UI explicitly says saved preferences do not schedule/send summaries. |

### Gmail (8)

All connection IDs are scoped to the signed-in user. OAuth callback executes on the backend; API credential secrets are never returned.

| Method and path | Purpose / request | Auth and permissions | Success | Validation and errors | Frontend status |
|---|---|---|---|---|---|
| `GET /api/integrations/gmail/authorize` | Starts OAuth; redirects to Google; saves short-lived session state. | Session required. | `302` provider redirect. | `401`; `503 GMAIL_INTEGRATION_NOT_CONFIGURED`; `500 GMAIL_AUTHORIZATION_FAILED`. | **Integrated** via popup and connection polling. |
| `GET /api/integrations/gmail/callback` | OAuth callback query `state` and provider `code` or `error`. | Session and matching unexpired OAuth state required. | `200 { data:{ connection } }`. | `400 INVALID_OAUTH_STATE`/`GMAIL_AUTHORIZATION_CANCELLED`/`GMAIL_AUTHORIZATION_CODE_MISSING`; `401`; `502 GMAIL_OAUTH_FAILED`; `503 GMAIL_INTEGRATION_NOT_CONFIGURED`. | **Backend callback/popup polling integrated**; callback response itself is not read by parent page. |
| `GET /api/integrations/gmail/connections` | List current user's connections. | Session required. | `200 { data:{ connections } }`. | `401`; `500 GMAIL_CONNECTIONS_FAILED`. | **Integrated** in Connected Accounts and dashboard. |
| `GET /api/integrations/gmail/connections/:id/senders` | Optional `search` max 100 chars, optional `limit` 1 to 50 (default 25), optional `pageToken` max 2048 ASCII chars. Discovers sender metadata, not message content. | Session; own connection. | `200 { data:{ senders, nextPageToken? } }`. | `400 VALIDATION_ERROR`/`INVALID_GMAIL_PAGE_TOKEN`; `401`; `404 GMAIL_CONNECTION_NOT_FOUND`; `409 GMAIL_RECONNECT_REQUIRED`; `429 GMAIL_RATE_LIMITED`; `502 GMAIL_SENDERS_FAILED`; `503 GMAIL_INTEGRATION_NOT_CONFIGURED`. | **Integrated**, including load-more pagination. |
| `GET /api/integrations/gmail/connections/:id/labels` | Optional `search` max 100 chars; filters labels. | Session; own connection. | `200 { data:{ labels } }`. | `400 VALIDATION_ERROR`; `401`; `404`; `409 GMAIL_RECONNECT_REQUIRED`; `429 GMAIL_RATE_LIMITED`; `502 GMAIL_LABELS_FAILED`; `503 GMAIL_INTEGRATION_NOT_CONFIGURED`. | **Integrated** in Connected Accounts. |
| `GET /api/integrations/gmail/connections/:id/preferences` | Read selected senders/labels. | Session; own connection. | `200 { data:{ preferences } }`. | `401`; `404 GMAIL_CONNECTION_NOT_FOUND`; `500 GMAIL_PREFERENCES_FAILED`. | **Integrated** in Connected Accounts. |
| `PUT /api/integrations/gmail/connections/:id/preferences` | `{ senderEmails: string[], labelIds: string[] }`; max 100 each; email/label formats validated; unknown fields rejected. | Session + **origin-checked**; own connection. | `200 { data:{ preferences } }`. | `400 VALIDATION_ERROR`/`INVALID_GMAIL_LABEL_IDS`; `401`; `403 ORIGIN_NOT_ALLOWED`; `404`; `409 GMAIL_RECONNECT_REQUIRED`; `429 GMAIL_RATE_LIMITED`; `502 GMAIL_LABELS_FAILED`; `503 GMAIL_INTEGRATION_NOT_CONFIGURED`; `500 GMAIL_PREFERENCES_FAILED`. | **Integrated** in Connected Accounts. This stores source selections only; automated processing is absent. |
| `DELETE /api/integrations/gmail/connections/:id` | Disconnect own account. | Session + **origin-checked**; own connection. | `204` empty. | `401`; `403 ORIGIN_NOT_ALLOWED`; `404 GMAIL_CONNECTION_NOT_FOUND`; `500 GMAIL_DISCONNECT_FAILED`. | **Integrated** in Connected Accounts. |

### Google Calendar (8)

| Method and path | Purpose / request | Auth and permissions | Success | Validation and errors | Frontend status |
|---|---|---|---|---|---|
| `GET /api/integrations/calendar/authorize` | Starts OAuth and redirects to Google. | Session required; state held in session. | `302` provider redirect. | `401`; `503 CALENDAR_INTEGRATION_NOT_CONFIGURED`; `500 CALENDAR_AUTHORIZATION_FAILED`. | **Integrated** via popup and polling. |
| `GET /api/integrations/calendar/callback` | Query `state` and provider `code` or `error`. | Session and matching unexpired OAuth state required. | `200 { data:{ connection } }`. | `400 INVALID_OAUTH_STATE`/`CALENDAR_AUTHORIZATION_CANCELLED`/`CALENDAR_AUTHORIZATION_CODE_MISSING`; `401`; `502 CALENDAR_OAUTH_FAILED`; `503 CALENDAR_INTEGRATION_NOT_CONFIGURED`. | **Backend callback/popup polling integrated**; callback response itself is not read by parent page. |
| `GET /api/integrations/calendar/connections` | List current user's connections. | Session required. | `200 { data:{ connections } }`. | `401`; `500 CALENDAR_CONNECTIONS_FAILED`. | **Integrated** in Connected Accounts, Calendar, and dashboard. |
| `GET /api/integrations/calendar/connections/:id/calendars` | List readable provider calendars. | Session; own connection. | `200 { data:{ calendars } }`. | `401`; `404 CALENDAR_CONNECTION_NOT_FOUND`; `409 CALENDAR_RECONNECT_REQUIRED`; `502 CALENDARS_LIST_FAILED`; `503 CALENDAR_INTEGRATION_NOT_CONFIGURED`. | **Integrated** in Connected Accounts. |
| `GET /api/integrations/calendar/connections/:id/selected-calendars` | Read selected calendar IDs. | Session; own connection. | `200 { data:{ calendarIds } }`. | `401`; `404`; `500 CALENDAR_SELECTION_FAILED`. | **Integrated** in Connected Accounts and Calendar. |
| `PUT /api/integrations/calendar/connections/:id/selected-calendars` | `{ calendarIds: string[] }`, max 100 unique non-empty IDs up to 255 chars; unknown fields rejected. | Session + **origin-checked**; own connection. | `200 { data:{ calendarIds } }`. | `400 CALENDAR_SELECTION_INVALID`/`CALENDAR_NOT_AVAILABLE`; `401`; `403 ORIGIN_NOT_ALLOWED`; `404`; `409 CALENDAR_RECONNECT_REQUIRED`; `500 CALENDAR_SELECTION_FAILED`; `503 CALENDAR_INTEGRATION_NOT_CONFIGURED`. | **Integrated** in Connected Accounts. |
| `GET /api/integrations/calendar/connections/:id/events` | Required `calendarId`; optional `maxResults` 1 to 100 (default 10), opaque `pageToken`, RFC3339 `timeMin` (default now), later RFC3339 `timeMax`. Returns selected calendar event metadata only. | Session; own connection and calendar must be selected. | `200 { data:{ events, nextPageToken? } }`. | `400 CALENDAR_EVENTS_INVALID`/`CALENDAR_PAGE_TOKEN_INVALID`; `401`; `404 CALENDAR_CONNECTION_NOT_FOUND`/`CALENDAR_NOT_SELECTED`; `409 CALENDAR_RECONNECT_REQUIRED`; `502 CALENDAR_EVENTS_FAILED`; `503 CALENDAR_INTEGRATION_NOT_CONFIGURED`. | **Integrated** in Calendar; fetches date-range pages up to 100 events and offers load-more. Read-only. |
| `DELETE /api/integrations/calendar/connections/:id` | Disconnect own account. | Session + **origin-checked**; own connection. | `204` empty. | `401`; `403 ORIGIN_NOT_ALLOWED`; `404 CALENDAR_CONNECTION_NOT_FOUND`; `500 CALENDAR_DISCONNECT_FAILED`. | **Integrated** in Connected Accounts. |

## Integration matrix and unsupported capabilities

| Backend capability | Frontend implementation | Status / action |
|---|---|---|
| Parent registration, login/session restore, verification/resend, logout | Parent auth pages, protected routes/layout, `parentAuthService.js` | **Implemented**. Cookie-based session, not browser-stored token. |
| Google ParentSOS sign-in/registration | Login and registration Google Identity Services button, `/api/auth/google` | **Implemented**; needs `VITE_GOOGLE_CLIENT_ID` and matching backend Google OAuth/policy config. |
| Password reset request/completion | Forgot/Reset Password pages | **Implemented**; needs backend Resend/reset-link configuration. Signed-in password change is not supported. |
| Profile editing | Account Settings | **Implemented** for first/last name; email and account deletion are not editable/supported. |
| Household, members, co-parent invite/status/cancel/remove/accept | Family page and related services | **Implemented** with owner restrictions and invitation token checks. Household rename/delete endpoints do not exist. |
| Dashboard | Parent Dashboard and family role view | **Implemented** against `/api/dashboard/me`; activity lists remain explicitly unavailable. |
| Summary preferences | Preferences page | **Implemented** for persistent settings only; delivery remains inactive. |
| Gmail OAuth/connections/sender and label selection/disconnect | Connected Accounts | **Implemented**. No message-content ingestion or automated processing API. |
| Calendar OAuth/connections/calendar selection/events/disconnect | Connected Accounts and Family Calendar | **Implemented**; event list is read-only and follows the selected day/week/month/year date range. No event mutation API. |
| Health | No user-page service call | Operational-only, intentionally not integrated into a user UI. |
| Documents/forms upload and AI extraction/review/approval | No route, upload middleware, or storage/processing API is mounted | **Blocked by backend**. Do not simulate. Needed: authenticated multipart upload, stored document/list/download/delete, processing job/status, extracted structured draft, parent review/confirm/edit and approved-record persistence. |
| Notifications, reminders, family activity, generated summaries | Dashboard response returns four `not_implemented` sections; no notification API | **Blocked by backend**. Needed: persisted notification/reminder read/list/acknowledge endpoints and actual scheduling/generation/delivery contracts. |
| Family event/task/note CRUD, household rename/delete, account deletion, privacy export, admin auth/management, Gmail ingestion, summary delivery | No matching mounted endpoint | **Blocked by backend**; no frontend fake-data workaround added. |

## Configuration and verification limits

Frontend: `VITE_API_BASE_URL` (defaults to `http://localhost:4000`), `VITE_GOOGLE_CLIENT_ID` (public Google OAuth client ID; not a secret). Backend-only configuration includes `MONGODB_URI`, `SESSION_SECRET` (at least 32 bytes), `FRONTEND_ORIGIN`, `TERMS_OF_SERVICE_VERSION`, `PRIVACY_POLICY_VERSION`, `EMAIL_VERIFICATION_TOKEN_TTL_SECONDS`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `FRONTEND_VERIFICATION_URL`, `FRONTEND_PASSWORD_RESET_URL`, `PASSWORD_RESET_TOKEN_TTL_SECONDS` (optional; defaults to 1800 seconds), `FRONTEND_INVITATION_URL`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_CALLBACK_URL`, `GOOGLE_CALENDAR_OAUTH_CALLBACK_URL`, and `GOOGLE_TOKEN_ENCRYPTION_KEY`. Keep backend secrets out of client environment files and Git.

Static inventory/build/lint do not prove live database persistence, Resend delivery, browser cookie configuration, Google OAuth callbacks, or provider consent. Those require controlled end-to-end testing against configured services.
