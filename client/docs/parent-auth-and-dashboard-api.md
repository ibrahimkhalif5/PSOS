# ParentSOS frontend/backend integration

The backend is the source of truth for available functionality. The source-verified endpoint inventory, request/response contracts, authentication rules, and unavailable features are documented in [`../../docs/BACKEND_API_INVENTORY.md`](../../docs/BACKEND_API_INVENTORY.md).

## Frontend configuration

Set `VITE_API_BASE_URL` in `client/.env` to the backend origin (the example is `http://localhost:4000`). Vite serves the existing frontend on `http://localhost:3000`, matching the backend's development `FRONTEND_ORIGIN` default. Session requests use `credentials: 'include'`; browser authentication is the backend-issued `parentsos.sid` cookie and is not stored in browser storage.

## Connected features

- Parent registration, email/password login, session restore/logout, email verification, and resend verification use the registered `/api/auth/*` endpoints.
- Household setup/read and family-member create/list/read/update/delete use the registered household and family-member routes.
- The login is rejected until the backend reports a verified email. Household and family-member routes are protected by the server session and current household ownership.

## Not connected because there is no backend endpoint

Google/OAuth, password recovery/reset, administrator authentication, profile updates, privacy-record retrieval, account deletion, household invitations, Gmail/Calendar, dashboard data, and preferences have no mounted backend API. Existing related screens are retained, clearly marked unavailable, and do not send requests or report fabricated success. Parent dashboard content that is explicitly labeled sample remains a visual preview and is not server data.

Registration requires server-side consent policy versions and email delivery configuration documented in the root `.env.example`; the frontend must not receive or contain backend secrets.
