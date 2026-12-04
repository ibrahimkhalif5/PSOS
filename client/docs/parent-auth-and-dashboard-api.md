# ParentSOS frontend/backend integration

This document describes the current client implementation. The source-verified backend contracts and complete endpoint inventory are in [`../../docs/BACKEND_API_INVENTORY.md`](../../docs/BACKEND_API_INVENTORY.md).

## Configuration and request conventions

Set `VITE_API_BASE_URL` in `client/.env` to the backend origin (for example, `http://localhost:4000`). The client API helper in `client/src/services/apiClient.js` includes credentials on requests and sends JSON for request bodies. Authentication uses the backend's HttpOnly `parentsos.sid` cookie; the client does not persist the session cookie or invitation tokens in browser storage.

## Implemented routes and API integrations

| Frontend route/page | Integrated backend APIs | Current behavior |
|---|---|---|
| `/register` | `POST /api/auth/register` | Creates an account and continues to email verification. |
| `/login` | `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/resend-verification` | Signs in, restores/checks a session, and requests a verification email when needed. A safe in-app return location is retained for invitation acceptance. |
| `/verify-email` | `POST /api/auth/verify-email`, `POST /api/auth/resend-verification` | Verifies the email and offers sign-in. When reached from an invitation flow, route state preserves the invitation destination; keep the app tab open and open the email verification link separately. |
| Protected parent layout | `GET /api/auth/me`, `POST /api/auth/logout` | Checks the session and signs out. Unauthenticated protected-route redirects retain the route, search, and fragment in router navigation state. |
| `/accept-invitation` | `POST /api/household-invitations/accept` | Reads the one-time token from `#token=...`, delegates submission to the existing `acceptHouseholdInvitation` service, and handles login, verification, mismatch, invalid/expired, and success states. After success, it removes the token fragment from the address bar. |
| `/parent/family` | `POST /api/households`, `GET /api/households/me`; all five `/api/family-members` methods; all five co-parent invitation endpoints | Creates/loads a household, manages family-member CRUD, sends/lists/cancels owner invitations, displays co-parent status, and removes a co-parent. Existing invitation acceptance on this page also reuses the same acceptance service. |
| `/parent/dashboard` | `GET /api/dashboard/me` | Uses server-provided account, setup, household, integration, and summary-preference status. Activity sections marked `not_implemented` are not presented as backend activity. |
| `/parent/preferences` | `GET` and `PUT /api/summary-preferences/me`; `GET /api/dashboard/me` | Loads and saves the user's daily/weekly summary preferences. The UI explains that delivery scheduling is not active. |
| `/parent/accounts` | Gmail and Calendar APIs listed below | Connects accounts in OAuth pop-ups, polls connection lists, configures Gmail sources and Calendar selections, and disconnects connections. |
| `/parent/calendar` | Calendar connection, selection, calendar-list, and events APIs | Provides Day, Week, Month, and Year calendar grids, date navigation, and event details for the loaded events. |
| `/parent/settings` | `GET /api/auth/me` | Read-only account details; the backend has no profile update or account deletion API. |

### Gmail

The Connected Accounts page integrates:

- `GET /api/integrations/gmail/authorize` (opened in the OAuth pop-up) and the backend-handled `GET /api/integrations/gmail/callback`.
- `GET /api/integrations/gmail/connections` for initial load and connection polling.
- `GET /api/integrations/gmail/connections/:id/senders` and `/labels` for discovery/search.
- `GET` and `PUT /api/integrations/gmail/connections/:id/preferences` for sender and label selections.
- `DELETE /api/integrations/gmail/connections/:id` for disconnect.

Message bodies and attachments are not read. Sender discovery is bounded to recent message metadata. Gmail integration depends on backend Google OAuth credentials and token-encryption configuration.

### Google Calendar

The Connected Accounts and Family Calendar pages integrate:

- `GET /api/integrations/calendar/authorize` (OAuth pop-up) and the backend-handled `GET /api/integrations/calendar/callback`.
- `GET /api/integrations/calendar/connections` for initial load and polling.
- `GET /api/integrations/calendar/connections/:id/calendars` and `/selected-calendars`.
- `PUT /api/integrations/calendar/connections/:id/selected-calendars`.
- `GET /api/integrations/calendar/connections/:id/events`.
- `DELETE /api/integrations/calendar/connections/:id`.

Calendar access is read-only. ParentSOS does not create, edit, or delete Google Calendar events.

The current event route is `GET /api/integrations/calendar/connections/:id/events?calendarId=...&maxResults=...`; the response contains only `id`, `summary`, `status`, `start`, and `end`. The backend fixes the query start time to now and caps results at 10 per request. The calendar views operate on that returned set; date navigation does not imply full historical/future range coverage. Add Event is visibly disabled because no event-mutation routes exist.

## Invitation token and authentication context

Invitation tokens are carried only in the invitation URL fragment and in transient React Router navigation state while moving between acceptance, login, and verification pages. They are not copied into query parameters, local storage, session storage, logs, or API URLs; acceptance sends the token in the JSON body through the existing API client. The acceptance route clears the fragment after successful use. When verification requires an email-link visit, keep the current app tab open, open the verification link in a separate tab, then return and sign in; this preserves the in-memory invitation context without browser storage or a backend change.

## OAuth callback errors

The backend callback validates session-bound OAuth state and returns structured JSON containing an operation-specific `code` and `message` for cancellation, invalid state, missing authorization code, and provider failures. Because the callback document is served from the backend origin while the parent page is on the frontend origin, the parent page cannot safely read that response from the pop-up. The error response is visible in the pop-up; the Connected Accounts page reports a distinct incomplete/closed or timed-out authorization message, displays polling/API errors, and safely closes the pop-up on success, parent-side polling error, or page cleanup. Successful connection detection and polling are unchanged.

The current backend callback does not send a `postMessage` result or redirect to a frontend callback page. Relaying the callback's exact error code into the opener would require a backend response/redirect change, which this client integration does not make.

## Remaining backend functionality (not available to the client)

The backend inventory confirms that these features do not have mounted API endpoints: Google sign-in/registration, password reset/change, profile updates, account deletion, privacy-record export/retrieval, administrator authentication/management, family event/task/note mutation, email-content processing and automated notifications, scheduled summary delivery, and Google Calendar event mutations. Dashboard activity sections (`recentlyFound`, `needsAttention`, `suggestedActions`, and `recentSummaries`) are intentionally returned as `not_implemented`. `GET /api/health` is operational and is not used by a frontend page.

Registration, verification-email delivery, invitations, MongoDB persistence, and live Google authorization also depend on backend/environment configuration. Frontend configuration must not contain backend secrets.
