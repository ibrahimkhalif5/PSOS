# ParentSOS Backend API Inventory

**Source of truth:** the routers mounted by `src/app.ts` and their current handlers, validation, services, models, and middleware. Verified against the merged working tree on `feature/ibra-frontend` (merge `2df2e2c`; backend parent `7066cb9`). This inventory does not infer routes from the README, Postman collection, frontend labels, or model-only capabilities.

## Summary

| Measure | Count | Notes |
|---|---:|---|
| Currently mounted endpoints | **38** | 1 health + 6 auth + 2 household + 5 invitations + 5 family + 1 dashboard + 2 summary preferences + 8 Gmail + 8 Calendar. |
| Newly added in the backend merge | **24** | All invitation, dashboard, summary-preference, Gmail, and Calendar routes. |
| Existing endpoints modified | **6** | `GET /api/households/me` and the five family-member routes now allow access via an accepted co-parent membership as well as household ownership. The payloads and inputs are unchanged. |
| Removed endpoints | **0** | No previously inventoried route was removed. |
| Previously integrated frontend endpoints | **13** | Six auth + two household + five family-member routes. The existing frontend uses these routes. |
| Available but not yet integrated into frontend | **24** | All newly added routes. The frontend has no API calls to them at present. |
| Operational endpoint not used by a frontend page | **1** | `GET /api/health`. |

### Comparison and interpretation

The prior working-tree inventory available at audit start (untracked, so not part of the merge parent) documented 14 routes including health. The source diff against the actual pre-merge parent confirms that the merged backend adds 24 routes and removes none. The 6 modified routes are an authorization-scope change only: household members accepted as co-parents can now read the shared household and access the same household-scoped family-member operations. Their request and success-response contracts did not change. The auth-route source change was a middleware refactor, not a contract change. `POST /api/households` remains authenticated and household creation is still blocked for an account with an active membership.

The dirty/current frontend worktree was also searched for API calls. It calls the 13 existing auth, household, and family routes; no current client service calls the dashboard, invitations, preferences, or Google integration routes. `client/docs/parent-auth-and-dashboard-api.md` still says the newly available routes do not exist, so that note is stale relative to backend source and this inventory. No frontend files were changed for this audit.

## Application behavior and common conventions

- Express mounts all routes under the exact `/api/...` paths below. There is no API version prefix.
- The app uses Helmet, credentialed CORS restricted to the configured frontend origin, JSON request parsing capped at 1 MB, MongoDB-backed Express sessions, and request logging. Unknown paths return `404 { "error": "Route not found" }`.
- Browser session authentication uses the HTTP-only `parentsos.sid` cookie (24-hour lifetime). The browser must send credentials. Successful login creates the cookie; logout destroys the session and clears it. Sessions are not bearer-token APIs.
- The login, logout, and state-changing routes with `requireAuthorizedOrigin` reject a disallowed browser origin with `403 { error: { code: "ORIGIN_NOT_ALLOWED", message } }`. CORS is also origin-restricted. This origin check is not authentication.
- All request bodies are JSON; invalid JSON yields `400 { error: { code: "INVALID_JSON", message } }`. Validation errors generally return `400 { error: { code: "VALIDATION_ERROR" | route-specific-code, message, details } }`. Most route errors use `{ error: { code, message } }`. `204` responses have no body.
- Session-protected resource operations are scoped to the signed-in user, their owned household, accepted co-parent membership, or their own provider connection as applicable. There are no admin-role endpoints.
- No file-upload middleware or multipart endpoint is mounted.

## 1. Health

| Method and endpoint | Purpose; request | Authentication / authorization | Success response | Errors | Frontend status |
|---|---|---|---|---|---|
| `GET /api/health` | Reports service, environment, MongoDB connection state, and current timestamp. No body, query, or path parameters. | None. | `200 { "status":"ok", "service":"parentsos-backend", "environment":"…", "database":"…", "timestamp":"ISO-8601" }` | No route-specific error branch; generic server failure is `500`. | Available; operational/monitoring endpoint, not called by the ParentSOS UI. |

## 2. Authentication, registration, and email verification

All auth responses use the `{ data: ... }` envelope on success except where noted. Registration and verification do **not** sign in the user; a verified email is required before password login. Passwords and verification tokens are never returned in successful response bodies.

| Method and endpoint | Purpose; request body, query, and path parameters | Authentication / authorization | Successful response | Errors | Frontend status |
|---|---|---|---|---|---|
| `POST /api/auth/register` | Creates an email/password account. JSON `{ firstName: string, lastName: string, email: string, password: string, ageConfirmed: true, acceptTermsOfService: true, acceptPrivacyPolicy: true }`. Unknown fields rejected. Names are non-empty after trim; email normalized/lowercased; password is 8–32 Unicode code points. | Public. | `201 { message, data: { user: { id, email, emailVerified: false } } }` | `400 VALIDATION_ERROR`; `409 REGISTRATION_CONFLICT`; `503 REGISTRATION_UNAVAILABLE` if consent policy config is missing; `500 INTERNAL_SERVER_ERROR`. Verification email delivery errors are logged/swallowed after account creation, so a `201` does not guarantee delivery. | **Integrated**: registration page. Requires server consent-policy versions and email-delivery configuration. |
| `POST /api/auth/login` | Signs in by email/password. `{ email: string, password: string }`; unknown fields rejected. | Public; authorized browser origin required. Sets session cookie. | `200 { data: { user: { id, firstName, lastName, email, emailVerified: true } } }` | `400 VALIDATION_ERROR`; `401 INVALID_CREDENTIALS`; `403 EMAIL_NOT_VERIFIED`; `403 ORIGIN_NOT_ALLOWED`; `500 LOGIN_FAILED`. | **Integrated**: parent login. |
| `GET /api/auth/me` | Returns current account profile. No body, query, or path parameters. | Session required. | `200 { data: { user: { id, firstName, lastName, email, emailVerified: boolean } } }` | `401 UNAUTHENTICATED` (including deleted/missing current account); `500 CURRENT_USER_FAILED`. | **Integrated**: route/session restore and account display. Read-only; does not update profile. |
| `POST /api/auth/logout` | Ends current session. No body, query, or path parameters. | Session may be absent; authorized browser origin required. | `204` empty body; clears session cookie. | `403 ORIGIN_NOT_ALLOWED`; `500 LOGOUT_FAILED`. | **Integrated**: parent sign-out. |
| `POST /api/auth/resend-verification` | Requests a verification email. `{ email: string }`; unknown fields rejected; valid email, max 254 characters. | Public. | `202 { "message":"If the address is eligible, a verification email will be sent shortly." }` (intentionally avoids revealing account eligibility). | `400 VALIDATION_ERROR`; email delivery/provider/configuration failures are swallowed after logging and still produce `202`. | **Integrated**: verification page and unverified-login flow. Requires email-delivery configuration. |
| `POST /api/auth/verify-email` | Consumes a verification link. `{ token: string }`; token must be a canonical 43-character URL-safe base64url encoding of 32 bytes. | Public; token possession required. | `200 { message, data: { emailVerified: true } }` | `400 VALIDATION_ERROR` or `400 INVALID_VERIFICATION_TOKEN`; `500 EMAIL_VERIFICATION_FAILED`. | **Integrated**: verification page. Requires configured verification-link delivery; token is one-use and expires according to backend configuration. |

**Authentication is not Google sign-in.** `User.registrationMethod` includes a `google` enum value, but the current routes contain no Google identity/login/registration callback. The OAuth routes below only connect Gmail or Calendar to an already-authenticated ParentSOS account.

## 3. Household management and co-parent invitations

Household and family-member resources are available to the household owner and an accepted co-parent, through household membership resolution. Invitation management itself is **owner-only**. Invitation acceptance requires a signed-in, email-verified account matching the invite email.

| Method and endpoint | Purpose; request body, query, and path parameters | Authentication / authorization | Successful response | Errors | Frontend status |
|---|---|---|---|---|---|
| `POST /api/households` | Creates the signed-in account's household. Optional JSON fields `{ name?: string, cityProvince?: string, postalCode?: string }`; each supplied value must be a string; unknown fields rejected. No query/path parameters. | Session required. An account can have one owned/active household membership. | `201 { data: { household: { id, name?, cityProvince?, postalCode?, createdAt, updatedAt } } }` | `401 UNAUTHENTICATED`; `400 VALIDATION_ERROR`; `409 HOUSEHOLD_ALREADY_EXISTS`; `500 HOUSEHOLD_CREATION_FAILED`. | **Integrated**: Family page household setup. |
| `GET /api/households/me` | Retrieves the household available to the current account. No body/query/path parameters. | Session required; owner or accepted co-parent. | `200 { data: { household: { id, name?, cityProvince?, postalCode?, createdAt, updatedAt } } }` | `401 UNAUTHENTICATED`; `404 HOUSEHOLD_NOT_FOUND`; `500 HOUSEHOLD_LOOKUP_FAILED`. | **Integrated**: Family page and dashboard household summary. **Modified authorization scope** in merge; same response. |
| `POST /api/households/invitations` | Invites an adult co-parent by email. `{ email: string }`; valid email, max 254 chars, unknown fields rejected. | Session + authorized origin; household owner only. | `201 { data: { invitation: { id, email, status:"pending", createdAt, expiresAt } } }`. Invite lifetime is seven days. | `401 UNAUTHENTICATED`; `403 OWNER_REQUIRED`; `400 VALIDATION_ERROR` or `SELF_INVITATION_NOT_ALLOWED`; `404 HOUSEHOLD_NOT_FOUND`; `409 HOUSEHOLD_INVITATION_CONFLICT`; `503 INVITATION_EMAIL_UNAVAILABLE`; `403 ORIGIN_NOT_ALLOWED`; `500 HOUSEHOLD_INVITATION_FAILED`. | **Available, not integrated**. Family/household co-parent management UI could use it. Requires Resend and invitation-link configuration. |
| `GET /api/households/invitations` | Lists invitation history and co-parent state. No body/query/path parameters. Expired pending invitations may be marked expired during the read. | Session required; household owner only. | `200 { data: { invitations: [{ id, email, status, createdAt, expiresAt, acceptedAt? }], coParent: null | { status:"accepted"|"removed", user: null | { id,email,firstName,lastName }, acceptedAt, removedAt } } }` | `401 UNAUTHENTICATED`; `403 OWNER_REQUIRED`; `404 HOUSEHOLD_NOT_FOUND`; `500 HOUSEHOLD_INVITATIONS_LOOKUP_FAILED`. | **Available, not integrated**. |
| `POST /api/household-invitations/accept` | Accepts an emailed invitation. `{ token: string }`; 43-character URL-safe token; unknown fields rejected. | Session + authorized origin; account email must be verified and match invitation. | `200 { message:"Household invitation accepted.", data:{ accepted:true } }` | `401 UNAUTHENTICATED`; `403 ORIGIN_NOT_ALLOWED`, `EMAIL_NOT_VERIFIED`, or `INVITATION_EMAIL_MISMATCH`; `400 VALIDATION_ERROR` or `INVALID_INVITATION_TOKEN`; `409 HOUSEHOLD_MEMBERSHIP_CONFLICT`; `500 HOUSEHOLD_INVITATION_ACCEPTANCE_FAILED`. | **Available, not integrated**. Requires invitation link route/flow and a verified ParentSOS account. |
| `DELETE /api/households/invitations/:id` | Cancels a pending invitation. Path `id` is invitation ID; no body/query. | Session + authorized origin; household owner only. | `204` empty body. | `401 UNAUTHENTICATED`; `403 OWNER_REQUIRED` or `ORIGIN_NOT_ALLOWED`; `404 HOUSEHOLD_NOT_FOUND` / `HOUSEHOLD_INVITATION_NOT_FOUND`; `409 INVITATION_NOT_PENDING`; `500 HOUSEHOLD_INVITATION_CANCELLATION_FAILED`. | **Available, not integrated**. |
| `DELETE /api/households/co-parent` | Removes the currently connected co-parent; membership is recorded as removed and invitation is closed. No body/query/path. | Session + authorized origin; household owner only. | `204` empty body. | `401 UNAUTHENTICATED`; `403 OWNER_REQUIRED` or `ORIGIN_NOT_ALLOWED`; `404 HOUSEHOLD_NOT_FOUND` or `COPARENT_NOT_FOUND`; `500 COPARENT_REMOVAL_FAILED`. | **Available, not integrated**. |

## 4. Family member management

All member operations derive the household from the current session; callers cannot supply a household ID to cross household boundaries. `:id` is a MongoDB ObjectId; malformed and inaccessible IDs both produce not-found behavior.

| Method and endpoint | Purpose; request body, query, and path parameters | Authentication / authorization | Successful response | Errors | Frontend status |
|---|---|---|---|---|---|
| `POST /api/family-members` | Adds a member. `{ name: string, nickname?: string, relationship?: "child"|"partner"|"parent"|"self"|"other", school?: string }`; name non-empty; unknown fields rejected. | Session required; owner or accepted co-parent; household must exist. | `201 { data: { familyMember: { id, name, nickname?, relationship?, school?, createdAt, updatedAt } } }` | `401 UNAUTHENTICATED`; `404 HOUSEHOLD_NOT_FOUND`; `400 VALIDATION_ERROR`; `500 FAMILY_MEMBER_CREATION_FAILED`. | **Integrated**: Family page add form. **Modified authorization scope** in merge. |
| `GET /api/family-members` | Lists household members, oldest first. No body/query/path. | Session required; owner or accepted co-parent; household must exist. | `200 { data: { familyMembers: [familyMember, ...] } }` | `401 UNAUTHENTICATED`; `404 HOUSEHOLD_NOT_FOUND`; `500 FAMILY_MEMBERS_LIST_FAILED`. | **Integrated**: Family page and dashboard. **Modified authorization scope**. |
| `GET /api/family-members/:id` | Retrieves one member. Path `id`; no body/query. | Session required; owner or accepted co-parent; member must belong to resolved household. | `200 { data: { familyMember } }` | `401 UNAUTHENTICATED`; `404 HOUSEHOLD_NOT_FOUND` or `FAMILY_MEMBER_NOT_FOUND`; `500 FAMILY_MEMBER_LOOKUP_FAILED`. | **Integrated**: Family page loads latest record before edit. **Modified authorization scope**. |
| `PATCH /api/family-members/:id` | Updates one or more fields `{ name?, nickname?: string|null, relationship?: allowed value|null, school?: string|null }`. Empty body/unknown fields rejected. `null` clears optional fields; blank optional strings normalize to null. Path `id`. | Session required; owner or accepted co-parent; member must belong to resolved household. | `200 { data: { familyMember } }` | `401 UNAUTHENTICATED`; `404 HOUSEHOLD_NOT_FOUND` or `FAMILY_MEMBER_NOT_FOUND`; `400 VALIDATION_ERROR`; `500 FAMILY_MEMBER_UPDATE_FAILED`. | **Integrated**: Family page edit form. **Modified authorization scope**. |
| `DELETE /api/family-members/:id` | Deletes one member. Path `id`; no body/query. | Session required; owner or accepted co-parent; member must belong to resolved household. | `204` empty body. | `401 UNAUTHENTICATED`; `404 HOUSEHOLD_NOT_FOUND` or `FAMILY_MEMBER_NOT_FOUND`; `500 FAMILY_MEMBER_DELETION_FAILED`. | **Integrated**: Family page remove action. **Modified authorization scope**. |

## 5. Dashboard

| Method and endpoint | Purpose; request body, query, and path parameters | Authentication / authorization | Successful response | Errors | Frontend status |
|---|---|---|---|---|---|
| `GET /api/dashboard/me` | Returns account setup status across household, family, Gmail, Calendar, summary preferences, and placeholder activity sections. No body/query/path. | Session required; current account only. | `200 { data: { account:{ id,displayName,email,emailVerified,registrationMethod }, household:{ id,name,role,familyMemberCount,coParent }, gmail:{ connectedAccountCount,reconnectRequiredCount,connections,selectedSenderCount,selectedLabelCount,sourceSelectionComplete,sourceSelectionStatus }, calendar:{ optional:true,connectedAccountCount,reconnectRequiredCount,connections,selectedCalendarCount,setupStatus }, summaryPreferences:{ frequency,deliveryTime,timeZone,weeklyDay,enabled,configured,nextSummaryAt,deliverySchedulingActive:false }, setup:{ complete,steps:[{id,title,status,required,actionable,navigationId}],incompleteSteps }, sections:{ recentlyFound:{status:"not_implemented",items:[]}, needsAttention:{status:"not_implemented",items:[]}, suggestedActions:{status:"not_implemented",items:[]}, recentSummaries:{status:"not_implemented",items:[]} } } }` | `401 UNAUTHENTICATED`; `500 DASHBOARD_LOOKUP_FAILED`. | **Available, not integrated**. Parent Dashboard currently calls household/member APIs and shows sample activity rather than `/api/dashboard/me`. The route provides setup status, not activity feed content. |

## 6. Summary preferences

These are personal summary cadence preferences, not general account preferences or a notification-management API. A computed schedule preview is returned, but delivery scheduling is explicitly inactive.

| Method and endpoint | Purpose; request body, query, and path parameters | Authentication / authorization | Successful response | Errors | Frontend status |
|---|---|---|---|---|---|
| `GET /api/summary-preferences/me` | Reads saved preferences or defaults. No body/query/path. Defaults: weekly, `18:00`, `America/Toronto`, Monday, disabled. | Session required; own account. | `200 { data: { preferences:{ frequency:"daily"|"weekly",deliveryTime:"HH:mm",timeZone,weeklyDay:string|null,enabled:boolean }, nextSummaryAt:string|null, deliverySchedulingActive:false } }` | `401 UNAUTHENTICATED`; `500 SUMMARY_PREFERENCES_LOOKUP_FAILED`. | **Available, not integrated**. Preferences page currently shows disabled sample values and makes no request. |
| `PUT /api/summary-preferences/me` | Replaces preference values. Required JSON `{ frequency:"daily"|"weekly", deliveryTime:"HH:mm", timeZone:string (valid IANA zone), weeklyDay:string|null, enabled:boolean }`. Weekly requires a weekday; daily requires `weeklyDay` absent or null. Unknown fields rejected. | Session + authorized origin; own account. | `200 { data: { preferences:{...}, nextSummaryAt:string|null, deliverySchedulingActive:false } }` | `401 UNAUTHENTICATED`; `403 ORIGIN_NOT_ALLOWED`; `400 VALIDATION_ERROR`; `500 SUMMARY_PREFERENCES_UPDATE_FAILED`. | **Available, not integrated**. Saving preferences is possible; sending/scheduling summaries is not implemented. |

## 7. Gmail integration

These routes connect Gmail to an already authenticated ParentSOS user, using Google OAuth `gmail.readonly`. Gmail access/refresh credentials are encrypted at rest and omitted from API responses. The sender lookup reads Gmail message metadata and the `From` header; it is not an email-content/search API. Each connection ID is restricted to its owning ParentSOS user.

| Method and endpoint | Purpose; request body, query, and path parameters | Authentication / authorization | Successful response | Errors | Frontend status |
|---|---|---|---|---|---|
| `GET /api/integrations/gmail/authorize` | Starts Google OAuth; no body/query/path. Responds with redirect to Google and saves short-lived OAuth state in session. | Session required; current account. | `302` redirect to Google authorization. | `401 UNAUTHENTICATED`; `503 GMAIL_INTEGRATION_NOT_CONFIGURED`; `500 GMAIL_AUTHORIZATION_FAILED`. | **Available, not integrated**. Requires Google OAuth client config, Gmail callback URL, and token-encryption key. |
| `GET /api/integrations/gmail/callback` | OAuth return; query `state` required and either `code` or provider `error`. Session and matching unexpired state required. | Session required; current OAuth initiation session. | `200 { data: { connection:{ id,email,status:"connected",createdAt,updatedAt } } }` | `401 UNAUTHENTICATED`; `400 INVALID_OAUTH_STATE`, `GMAIL_AUTHORIZATION_CANCELLED`, or `GMAIL_AUTHORIZATION_CODE_MISSING`; `503 GMAIL_INTEGRATION_NOT_CONFIGURED`; `500 GMAIL_OAUTH_FAILED` while saving state; `502 GMAIL_OAUTH_FAILED` on provider exchange/completion. | **Available, not integrated**. |
| `GET /api/integrations/gmail/connections` | Lists this user's Gmail connections. No body/query/path. | Session required; own connections only. | `200 { data: { connections:[{ id,email,status:"connected"|"reconnect_required",createdAt,updatedAt }] } }` | `401 UNAUTHENTICATED`; `500 GMAIL_CONNECTIONS_FAILED`. | **Available, not integrated**. |
| `GET /api/integrations/gmail/connections/:id/senders` | Discovers distinct sender names/emails from recent message metadata. Path `id` is connection ID. Query: `search?` string ≤100 chars; `limit?` positive integer (default 25, max 50); `pageToken?` opaque printable ASCII token ≤2048 chars. | Session required; connection must belong to current user. | `200 { data:{ senders:[{ name,email }], nextPageToken?:string } }` | `401 UNAUTHENTICATED`; `400 VALIDATION_ERROR` / `INVALID_GMAIL_PAGE_TOKEN`; `404 GMAIL_CONNECTION_NOT_FOUND`; `409 GMAIL_RECONNECT_REQUIRED`; `429 GMAIL_RATE_LIMITED`; `502 GMAIL_SENDERS_FAILED`; `503 GMAIL_INTEGRATION_NOT_CONFIGURED`; `500 GMAIL_SENDERS_FAILED`. | **Available, not integrated**. Depends on connected Gmail, valid OAuth config, and provider quota. |
| `GET /api/integrations/gmail/connections/:id/labels` | Lists labels, optionally filtered locally by query `search?` (string, ≤100 chars). Path `id` is connection ID. No body. | Session required; own connection. | `200 { data:{ labels:[{ id,name,type?,messagesTotal?,messagesUnread? }] } }` | `401 UNAUTHENTICATED`; `400 VALIDATION_ERROR`; `404 GMAIL_CONNECTION_NOT_FOUND`; `409 GMAIL_RECONNECT_REQUIRED`; `429 GMAIL_RATE_LIMITED`; `502 GMAIL_LABELS_FAILED`; `503 GMAIL_INTEGRATION_NOT_CONFIGURED`. | **Available, not integrated**. |
| `GET /api/integrations/gmail/connections/:id/preferences` | Reads selected sender/label filters. Path `id` is connection ID; no body/query. | Session required; own connection. | `200 { data:{ preferences:{ senderEmails:string[],labelIds:string[],connectionStatus:"connected"|"reconnect_required" } } }` | `401 UNAUTHENTICATED`; `404 GMAIL_CONNECTION_NOT_FOUND`; `500 GMAIL_PREFERENCES_FAILED`. | **Available, not integrated**. |
| `PUT /api/integrations/gmail/connections/:id/preferences` | Saves monitoring selections. JSON `{ senderEmails:string[], labelIds:string[] }`; max 100 of each, valid/unique normalized emails, valid label IDs; unknown fields rejected. Path `id`. | Session + authorized origin; own connection. | `200 { data:{ preferences:{ senderEmails,labelIds,connectionStatus } } }` | `401 UNAUTHENTICATED`; `403 ORIGIN_NOT_ALLOWED`; `400 VALIDATION_ERROR` or `INVALID_GMAIL_LABEL_IDS`; `404 GMAIL_CONNECTION_NOT_FOUND`; `409 GMAIL_RECONNECT_REQUIRED`; `429 GMAIL_RATE_LIMITED`; `502 GMAIL_LABELS_FAILED`; `503 GMAIL_INTEGRATION_NOT_CONFIGURED`; `500 GMAIL_PREFERENCES_FAILED`. | **Available, not integrated**. Preference persistence exists; automated email monitoring/summary processing is not implemented. |
| `DELETE /api/integrations/gmail/connections/:id` | Disconnects and removes this Gmail connection. Path `id`; no body/query. Attempts Google token revocation, then deletes local connection. | Session + authorized origin; own connection. | `204` empty body. | `401 UNAUTHENTICATED`; `403 ORIGIN_NOT_ALLOWED`; `404 GMAIL_CONNECTION_NOT_FOUND`; `500 GMAIL_DISCONNECT_FAILED`. | **Available, not integrated**. |

## 8. Google Calendar integration

These routes connect Google Calendar to an authenticated ParentSOS account with read-only Calendar/event scopes. They expose calendar discovery, selected-calendar configuration, and upcoming events. There is no event creation, update, or deletion endpoint. Connection IDs are user-scoped.

| Method and endpoint | Purpose; request body, query, and path parameters | Authentication / authorization | Successful response | Errors | Frontend status |
|---|---|---|---|---|---|
| `GET /api/integrations/calendar/authorize` | Starts Google OAuth; no body/query/path. Saves short-lived OAuth state and redirects to Google. | Session required; current account. | `302` redirect to Google authorization. | `401 UNAUTHENTICATED`; `503 CALENDAR_INTEGRATION_NOT_CONFIGURED`; `500 CALENDAR_AUTHORIZATION_FAILED`. | **Available, not integrated**. Requires Google OAuth config, Calendar callback URL, and encryption key. |
| `GET /api/integrations/calendar/callback` | OAuth return; query `state` required and either `code` or provider `error`; session/state must match. | Session required; current OAuth initiation session. | `200 { data:{ connection:{ id,email,status:"connected",selectedCalendarIds:[],createdAt,updatedAt } } }` | `401 UNAUTHENTICATED`; `400 INVALID_OAUTH_STATE`, `CALENDAR_AUTHORIZATION_CANCELLED`, or `CALENDAR_AUTHORIZATION_CODE_MISSING`; `503 CALENDAR_INTEGRATION_NOT_CONFIGURED`; `500 CALENDAR_OAUTH_FAILED` while saving state; `502 CALENDAR_OAUTH_FAILED` on provider completion. | **Available, not integrated**. |
| `GET /api/integrations/calendar/connections` | Lists this user's calendar connections. No body/query/path. | Session required; own connections. | `200 { data:{ connections:[{ id,email,status:"connected"|"reconnect_required",selectedCalendarIds:string[],createdAt,updatedAt }] } }` | `401 UNAUTHENTICATED`; `500 CALENDAR_CONNECTIONS_FAILED`. | **Available, not integrated**. |
| `GET /api/integrations/calendar/connections/:id/calendars` | Discovers calendars readable by the connection. Path `id`; no body/query. | Session required; own connection. | `200 { data:{ calendars:[{ id,summary,primary?,timeZone?,accessRole? }] } }` | `401 UNAUTHENTICATED`; `404 CALENDAR_CONNECTION_NOT_FOUND`; `409 CALENDAR_RECONNECT_REQUIRED`; `500/502 CALENDARS_LIST_FAILED`; `503 CALENDAR_INTEGRATION_NOT_CONFIGURED`. | **Available, not integrated**. |
| `GET /api/integrations/calendar/connections/:id/selected-calendars` | Reads selected calendar IDs. Path `id`; no body/query. | Session required; own connection. | `200 { data:{ calendarIds:string[] } }` | `401 UNAUTHENTICATED`; `404 CALENDAR_CONNECTION_NOT_FOUND`; `500 CALENDAR_SELECTION_FAILED`. | **Available, not integrated**. |
| `PUT /api/integrations/calendar/connections/:id/selected-calendars` | Replaces selected calendars. JSON `{ calendarIds:string[] }`, max 100, non-empty IDs ≤255 chars, no duplicates; unknown fields rejected. Path `id`. | Session + authorized origin; own connection. | `200 { data:{ calendarIds:string[] } }` | `401 UNAUTHENTICATED`; `403 ORIGIN_NOT_ALLOWED`; `400 CALENDAR_SELECTION_INVALID` or `CALENDAR_NOT_AVAILABLE`; `404 CALENDAR_CONNECTION_NOT_FOUND`; `409 CALENDAR_RECONNECT_REQUIRED`; `500 CALENDAR_SELECTION_FAILED`; `503 CALENDAR_INTEGRATION_NOT_CONFIGURED`. | **Available, not integrated**. |
| `GET /api/integrations/calendar/connections/:id/events` | Reads upcoming events from a selected calendar. Path `id`. Required query `calendarId`; optional `maxResults` integer 1–10 (default 10). No body. | Session required; own connection, calendar must be selected. | `200 { data:{ events:[{ id,summary?,status?,start?:{date?,dateTime?,timeZone?},end?:{date?,dateTime?,timeZone?} }] } }` | `401 UNAUTHENTICATED`; `400 CALENDAR_EVENTS_INVALID`; `404 CALENDAR_CONNECTION_NOT_FOUND` or `CALENDAR_NOT_SELECTED`; `409 CALENDAR_RECONNECT_REQUIRED`; `502 CALENDAR_EVENTS_FAILED`; `503 CALENDAR_INTEGRATION_NOT_CONFIGURED`. | **Available, not integrated**. Can feed a calendar UI; events are read-only. |
| `DELETE /api/integrations/calendar/connections/:id` | Removes this Calendar connection. Path `id`; no body/query. | Session + authorized origin; own connection. | `204` empty body. | `401 UNAUTHENTICATED`; `403 ORIGIN_NOT_ALLOWED`; `404 CALENDAR_CONNECTION_NOT_FOUND`; `500 CALENDAR_DISCONNECT_FAILED`. | **Available, not integrated**. |

## 9. Frontend integration overview

| Frontend page/component | Backend APIs verified in use | Functionality / remaining work |
|---|---|---|
| Parent registration, login, email verification, protected routes/layout | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout`, `POST /api/auth/verify-email`, `POST /api/auth/resend-verification` | Existing integration uses cookie credentials. No Google sign-in or password recovery/reset. |
| Family page | `GET /api/households/me`, `POST /api/households`, all five `/api/family-members` methods | Existing household/member CRUD is connected. Co-parent invite/accept/remove UI remains to be built. |
| Parent dashboard | `GET /api/households/me`, `GET /api/family-members` | Household/member panel is live. Dashboard endpoint is not used; sample activity and placeholder sections must not be treated as backend data. |
| Account settings | `GET /api/auth/me` | Read-only profile display is available. Profile update, password change/recovery, privacy records, and account deletion require missing APIs. |
| Connected accounts | None of the Gmail/Calendar endpoints | Google connection, sender/label preferences, calendar selection/events, and disconnect flows are available server-side but are not integrated in the current client. |
| Preferences | No summary-preference endpoint | The current page is non-persistent sample UI; it can be wired to the two summary-preference routes, but actual delivery remains unavailable. |
| Admin screens | None | No admin authentication or management API routes are mounted. |

## 10. Changes from previous inventory and frontend-facing schema notes

### Newly added endpoints (24)

- Household co-parent: `POST /api/households/invitations`, `GET /api/households/invitations`, `POST /api/household-invitations/accept`, `DELETE /api/households/invitations/:id`, `DELETE /api/households/co-parent`.
- Dashboard: `GET /api/dashboard/me`.
- Summary preferences: `GET /api/summary-preferences/me`, `PUT /api/summary-preferences/me`.
- Gmail: `GET /api/integrations/gmail/authorize`, `GET /api/integrations/gmail/callback`, `GET /api/integrations/gmail/connections`, `GET /api/integrations/gmail/connections/:id/senders`, `GET /api/integrations/gmail/connections/:id/labels`, `GET` and `PUT /api/integrations/gmail/connections/:id/preferences`, `DELETE /api/integrations/gmail/connections/:id`.
- Calendar: `GET /api/integrations/calendar/authorize`, `GET /api/integrations/calendar/callback`, `GET /api/integrations/calendar/connections`, `GET /api/integrations/calendar/connections/:id/calendars`, `GET` and `PUT /api/integrations/calendar/connections/:id/selected-calendars`, `GET /api/integrations/calendar/connections/:id/events`, `DELETE /api/integrations/calendar/connections/:id`.

### Modified endpoints (6)

`GET /api/households/me` and `POST`, `GET` (collection and item), `PATCH`, and `DELETE /api/family-members` now use household access resolution that accepts either the owner or an accepted co-parent. Previously they were owner-only. No request or success-response schema change was found. Household creation remains limited to accounts without an existing household or accepted membership. Existing auth endpoints have no external contract change; the origin-check middleware was moved to shared middleware.

### Current model additions/fields affecting integration

- `HouseholdInvitation` and `HouseholdMembership` model invitations, acceptance, seven-day expiry, co-parent status, and removal. Raw tokens/token hashes and credential internals are not returned by these APIs.
- `GmailConnection` stores connection status plus selected `senderEmails` and `labelIds`; API serializers omit encrypted OAuth credentials.
- `CalendarConnection` stores connection status and `selectedCalendarIds`; API serializers omit encrypted credentials.
- `SummaryPreferences` stores `frequency`, `deliveryTime`, `timeZone`, `weeklyDay`, and `enabled`. Defaults exist even without a saved record; response includes `configured`, next schedule preview, and `deliverySchedulingActive:false` where dashboard/view exposes it.
- The user model includes a `google` registration-method enum, but that does not constitute an authentication endpoint. Auth profile responses still contain only `id`, first/last name, email, and `emailVerified`.

## 11. Missing or incomplete features (verified against mounted routes and services)

- **Password management:** no forgot-password, reset-password, or change-password endpoint.
- **Google ParentSOS authentication:** no Google login/registration route. Gmail and Calendar OAuth are third-party account connections only.
- **Profile/account management:** no profile update, account deletion, or privacy-record/export endpoint.
- **Dashboard activity:** dashboard setup summary exists, but `recentlyFound`, `needsAttention`, `suggestedActions`, and `recentSummaries` are explicitly `not_implemented` with empty arrays. Current dashboard sample activity is not backend data.
- **Activities/events:** Calendar events can be read from a selected external calendar only. No family event create/update/delete, task/note, confirmation/dismissal, or event synchronization API exists.
- **Email processing and notification delivery:** Gmail connection/source settings exist; no automated mailbox polling, email-content ingestion, notification API, or summary-generation pipeline was found.
- **Summary delivery:** preferences and a next-send preview exist, but actual scheduled delivery is explicitly inactive (`deliverySchedulingActive:false`).
- **General preferences:** no broad notification/account preferences endpoint beyond summary preferences and Gmail source preferences.
- **Admin management:** no admin login, role-based management, or admin routes.
- **File uploads:** no upload handler or multipart endpoint.
- **Calendar mutation:** Google Calendar scopes and routes are read-only; no event write API.

## 12. External services and configuration dependencies

The source integrates with MongoDB/Mongoose and Mongo-backed Express sessions; Resend for verification and household invitation email; Google OAuth/Gmail API; and Google Calendar API. The following are **configuration names only**, not values: `MONGODB_URI`, `SESSION_SECRET`, `FRONTEND_ORIGIN`, consent policy version settings, verification-token lifetime, `RESEND_API_KEY`, `EMAIL_FROM`, `FRONTEND_VERIFICATION_URL`, `FRONTEND_INVITATION_URL`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_CALLBACK_URL`, `GOOGLE_CALENDAR_OAUTH_CALLBACK_URL`, and `GOOGLE_TOKEN_ENCRYPTION_KEY`. Do not put backend secrets in frontend environment variables or documentation. Google integrations return `503` when required integration configuration is incomplete; email behavior is as noted on registration/invitation endpoints.

The API inventory describes implemented handlers, not proof that external credentials, Google consent/scope approvals, email sending domain, MongoDB, or production callback URLs are configured in a particular deployment.
