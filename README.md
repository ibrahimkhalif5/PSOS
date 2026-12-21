# ParentSOS (ParentsOS) — Architecture, Data Flows, and API Reference

> **ParentsOS Architecture and DFD Documentation:** This document describes both the existing ParentsOS implementation and its intended complete architecture. Some processes and integrations are planned and may not yet be implemented. The diagrams illustrate the intended system, with planned functionality clearly identified.

This repository contains the ParentsOS React/Vite frontend and Node.js + TypeScript Express/MongoDB backend, including account, household, family-member, Gmail, Calendar, and dashboard functionality.

## Architecture and implementation status

This README describes the PSOS repository at `C:\Users\user\Desktop\PSOS`; it does not assume that another ParentSOS repository has identical code. ParentSOS is the product name used in parts of the interface and API; ParentsOS is used here as the system name.

Status labels refer to this repository's current implementation:

- **IMPLEMENTED** — the current code has an end-to-end route or user flow for the described capability.
- **PARTIALLY IMPLEMENTED** — some data, UI, or API pieces work, but the complete user-facing workflow is not available.
- **PLANNED** — no complete implementation currently exists. A diagram edge marked PLANNED is an intended flow, not a working integration.

At a high level, the React/Vite browser client sends credentialed JSON requests to the Express API. Express validates requests and authorization, reads or writes MongoDB through Mongoose, and calls Google or Resend only for the specific authorized operations described below. In production the built frontend is served by the same Express service; the API remains under `/api`. MongoDB also stores server-side sessions. Google Gmail and Calendar connections are user-owned and separate from shared household data.

### Step 1 — User registration and authentication

**Status: IMPLEMENTED** for email/password and Google Identity Services sign-in, email verification, and MongoDB-backed sessions.

1. A parent opens the React frontend and chooses email/password registration or Google sign-in.
2. For email/password registration, the frontend submits the requested profile, email, password, age confirmation, Terms of Service acceptance, and Privacy Policy acceptance to `POST /api/auth/register`. The backend validates the request and requires configured policy versions; it records consent versions and timestamps. Passwords are hashed before the user record is written to MongoDB.
3. The backend creates an email-verification challenge. MongoDB stores only the token hash; Resend delivers the one-time verification link. The user must verify the address before password login. Password-reset challenges similarly store token hashes, expire, and are single-use.
4. For Google sign-in, Google Identity Services returns a signed identity credential to the browser. The frontend sends that credential to `POST /api/auth/google`; it does not send Gmail or Calendar authorization tokens in this flow.
5. The backend verifies the Google credential and checks its configured audience, issuer, expiration, stable Google subject, and verified email before using the identity. It looks up the account by Google subject. **Returning Google user:** the existing record is retrieved and registration consent is not requested again. **New Google user:** the frontend collects age/legal consent; the backend requires all confirmations and stores the configured policy versions and acceptance timestamps before creating the account.
6. On successful email/password or Google authentication, Express regenerates the session, stores the user ID in the MongoDB-backed session store, and sets the `parentsos.sid` HttpOnly cookie. The browser then uses the cookie for protected requests and opens the ParentsOS dashboard.
7. `GET /api/auth/me` returns a safe profile, not password hashes, session secrets, or Google credentials. Email verification and password reset do not themselves create a signed-in session.

### Step 2 — Household creation and family management

**Status: IMPLEMENTED** for household creation, family-member CRUD, co-parent invitation delivery/acceptance, and owner-controlled co-parent removal. **PARTIALLY IMPLEMENTED:** an invitee can accept an invitation, but there is no separate invitee-decline endpoint; the owner can cancel a pending invitation.

1. An authenticated parent submits household name and optional location details to `POST /api/households`. The backend derives the owner from the session and creates a separate Household record in MongoDB. An account can own or join at most one household.
2. An owner or accepted co-parent adds, lists, updates, or removes family-member profiles through the family-member API. The backend resolves the household from the authenticated session; the client cannot choose an arbitrary household ID. Member records are stored separately and scoped to the household.
3. The household owner can invite one additional adult by email. The backend generates a single-use random token, stores only its SHA-256 hash in the invitation record, and asks Resend to deliver an invitation link. The raw token is placed in the URL fragment so it is not sent to the frontend server as part of the HTTP request.
4. The invited adult signs in to their own verified ParentSOS account and submits the invitation token. The backend hashes and checks the token, status, and expiry; requires the signed-in email to match the invited address; and transactionally consumes the invitation and creates an accepted membership. Merely sending an email does not grant access.
5. The household resolver grants the owner access by ownership and the co-parent access only while their membership is accepted. Both can read and manage household family-member records. Only the owner can invite, cancel invitations, or remove the co-parent. A pending, expired, cancelled, closed, or removed membership does not grant household access.
6. Household sharing does not share the adults' individual ParentSOS accounts, Gmail connections, Calendar connections, credentials, or personal account settings.

### Step 3 — Google account connections

**Status: IMPLEMENTED** for separate Gmail and Google Calendar OAuth connections. These are distinct from Google sign-in.

**Gmail flow**

1. A signed-in parent starts Gmail connection from Connected Accounts. The backend binds short-lived OAuth state to that parent's server-side session and redirects the browser to Google.
2. Google presents consent for `gmail.readonly`. After consent, Google redirects to the backend callback with an authorization code.
3. The callback validates and consumes the session-bound state, exchanges the code for credentials, checks the granted scope, and retrieves the connected mailbox address.
4. The backend encrypts access and refresh tokens with AES-256-GCM and stores them on a Gmail connection belonging to that ParentSOS user. Token values are never returned to the frontend.
5. The implemented Gmail APIs can retrieve bounded sender metadata (including the `From` header) and label metadata and save per-connection sender/label preferences. They do **not** retrieve message bodies or attachments, continuously monitor the inbox, or create Gmail messages.

**Google Calendar flow**

1. A signed-in parent separately starts Calendar authorization. The backend binds OAuth state to the same user's session and redirects to Google's consent screen for Calendar-list and event read access.
2. The callback verifies the state and granted scopes, exchanges the code, identifies the Google account, and stores encrypted credentials in a user-owned Calendar connection.
3. The parent chooses which available calendars to include. Selected calendar IDs and granted scopes are stored on that user's connection.
4. ParentsOS requests bounded event pages only from calendars selected on the user's own connection. Responses contain limited event fields such as ID, summary, status, start, and end; attendee data and OAuth tokens are not returned.
5. **Calendar writes are separately implemented but require explicit additional consent.** The parent must initiate incremental authorization for `calendar.events`. Create, update, and single-event delete operations are limited to a selected calendar where Google reports an editable role; writes are not silently enabled by read consent. Gmail and Calendar authorization/credentials remain separate.

### Step 4 — Dashboard and Family Insights

**Status: PARTIALLY IMPLEMENTED.** The dashboard summary/setup API, household/family views, selected-calendar events, and current Family Insights view exist. Persistent notifications, document intelligence, task aggregation, and the dashboard's future activity sections do not.

1. The frontend requests `GET /api/dashboard/me` using the session cookie. The backend reads the authenticated user's profile, accessible household, family-member count, that user's connection statuses/selections, and that user's summary preferences from MongoDB.
2. The dashboard API returns a safe aggregate containing account/household details, counts, connection/setup states, summary preference preview, co-parent status where appropriate, and actionable incomplete setup steps. It reads MongoDB only; this endpoint does **not** call Google APIs or generate a family summary.
3. The frontend separately requests the household's family-member records from `/api/family-members` and selected-calendar events through the Calendar API. For Family Insights, the client combines the dashboard response with permitted events from the selected calendars for the next seven days, then renders upcoming dates, household/profile counts, calendar state, and suggested next steps.
4. Current suggested next steps derive from household setup and Calendar connection/selection state. The dashboard's `recentlyFound`, `needsAttention`, `suggestedActions`, and `recentSummaries` API sections are explicitly `not_implemented`; they do not imply that ingestion or AI analysis has occurred.
5. **PARTIALLY IMPLEMENTED:** transient client toasts report the result of user actions and the dashboard shows connection/invitation status. There is no persistent notification inbox or event-driven notification service. Shared task and document data are not included in Family Insights.

### Step 5 — Shared Tasks / Action Center

**Status: PLANNED.** The Action Center is currently a placeholder and the API does not provide a shared-task model or task endpoints.

The intended flow is: an authorized parent creates a task in the React client; the backend validates it and associates it with the authenticated household; an authorized parent assigns or shares it; other authorized household members retrieve it; and a member's status change is validated and persisted. Completed task state would then appear in the shared family workspace and, when implemented, Family Insights or reminders. None of task creation, assignment, storage, access rules, status updates, or completion notifications should be represented as a current feature.

### Step 6 — Documents and Forms

**Status: PLANNED.** The Documents & Forms page explicitly states that uploads, storage, text extraction, and review are unavailable.

The intended flow is: a parent chooses a school notice, flyer, or family form in the frontend; the backend validates the file and household authorization; a future secure storage service persists the file and its metadata; a future text-extraction process produces text where supported; and authorized household members can retrieve the permitted document or extracted information. No upload API, document store, extraction worker, or document-sharing workflow currently exists. Storage technology, file limits, retention, and supported formats remain to be designed.

### Step 7 — AI Analysis

**Status: PLANNED.** No AI provider, model, API, analysis endpoint, or document-processing pipeline is configured or implemented. The AI Analysis page is a placeholder.

The intended flow is: after a future authorized document upload, a secure extraction process obtains text; a future backend analysis process sends only the permitted content to an AI service whose provider is still undecided; the service identifies candidate dates, deadlines, activities, and reminders; the backend associates results with the correct household and returns them for a parent to review. Nothing should become a calendar event, task, or notification automatically without a separately designed and authorized workflow. Any later connection to Family Insights, calendar reminders, or shared tasks is also planned.

### Step 8 — Notifications and daily family summaries

**Status: PARTIALLY IMPLEMENTED.** Resend delivers account verification, password-reset, and household-invitation email. Parents can save daily/weekly summary preferences and see a calculated next-time preview. **PLANNED:** scheduling, summary generation, reminder aggregation, and daily-summary delivery.

The current summary-preference API stores each user's frequency, local delivery time, time zone, weekday, and enabled state in MongoDB. It computes a time preview but reports `deliverySchedulingActive: false`. There is no background scheduler, no summary email job, and no active family-summary notification delivery. The current transactional Resend emails are generated by their respective user actions; they are not daily summaries.

The intended future flow is: a scheduled process reads each eligible user's settings and authorized household/calendar/task/document inputs; a future analysis/summary process may prepare a concise family update; a notification service selects the permitted recipient and delivery channel; and the email provider delivers the message. Task/document inputs, scheduled jobs, AI-generated summaries, and notification delivery remain planned until actually implemented.

### Step 9 — Account settings and security

**Status: IMPLEMENTED** for safe profile updates, verification/password-reset flows, session management, ownership-scoped authorization, and immediate active-database account deletion with restrictions.

- Profile updates change only permitted name fields; the API does not let a user change their email, role, household ownership, or password through that endpoint. Email/password recovery uses a one-time reset token whose hash is stored in MongoDB; successful reset changes the password hash and invalidates the user's sessions transactionally.
- Sessions are stored in MongoDB for up to 24 hours. The `parentsos.sid` cookie is HttpOnly, host-only, Secure/SameSite=None in production, and not readable by browser JavaScript. Authenticated browser calls include credentials. State-changing endpoints also enforce the authorized frontend origin where required.
- Password hashes use the configured PBKDF2-SHA256 password-hashing flow. Email-verification, password-reset, and household-invitation tokens are stored as hashes; Gmail and Calendar OAuth tokens are encrypted at rest and omitted from API responses. Google sign-in credentials and Google service OAuth grants are separate.
- Household and family endpoints resolve access from the session and current owner/accepted-membership records. A co-parent cannot access another adult's private Google connections. An owner alone manages invitations and removes a co-parent.
- Account deletion requires the current password for email/password accounts or recent Google reauthentication for Google-only accounts. A co-parent account cannot delete itself while it is a member; the owner must remove its access first. The owner cannot delete while another adult has accepted household membership.
- There is no standalone household-only delete endpoint. When an eligible owner deletes their account, the account and its active personal records are removed transactionally; if the owner has a household and no other accepted adult, the household, family-member records, invitations, and memberships are also removed. The `scope` value is retained for request/feedback compatibility; it does not preserve the owned household during an otherwise successful account deletion. External Google account data and database backups are not erased by this operation.

## Data Flow Diagrams

The diagrams use solid arrows for implemented flows and dashed arrows for intended/planned flows. Each process or flow is labeled with its implementation status. MongoDB is the current persistent application/session store; future document storage and AI provider choices are intentionally unspecified.

### Diagram 1 — Level 0: System Context DFD

```mermaid
flowchart LR
  Parent["Parent / household owner"]
  CoParent["Co-parent"]
  GoogleIdentity["Google Identity Services"]
  Gmail["Google Gmail API"]
  Calendar["Google Calendar API"]
  Email["Resend email provider"]
  AI["AI service (PLANNED; provider TBD)"]
  ParentsOS(("ParentsOS system"))

  Parent -->|"Credentials, consent, household data, settings, and requests"| ParentsOS
  ParentsOS -->|"Account/session results, household views, dashboard, and permitted events"| Parent
  CoParent -->|"Sign-in, invitation acceptance, and authorized household requests"| ParentsOS
  ParentsOS -->|"Invitation status and shared household/family views"| CoParent
  GoogleIdentity -->|"Signed identity credential for sign-in (IMPLEMENTED)"| ParentsOS
  ParentsOS -->|"Identity-token verification against Google signing keys (IMPLEMENTED)"| GoogleIdentity
  ParentsOS -->|"Authorized Gmail metadata/label requests (IMPLEMENTED)"| Gmail
  Gmail -->|"Permitted mailbox identity, sender metadata, and labels (IMPLEMENTED)"| ParentsOS
  ParentsOS -->|"Authorized Calendar list, event-read, and explicitly consented event-write requests (IMPLEMENTED)"| Calendar
  Calendar -->|"Selected calendar and limited event data/results (IMPLEMENTED)"| ParentsOS
  ParentsOS -->|"Verification, reset, and invitation email requests (IMPLEMENTED); summaries (PLANNED)"| Email
  Email -->|"Delivered transactional email (IMPLEMENTED); family summaries (PLANNED)"| Parent
  Email -->|"Delivered household invitation (IMPLEMENTED)"| CoParent
  ParentsOS -.->|"Future authorized document text and analysis request (PLANNED)"| AI
  AI -.->|"Candidate dates, deadlines, and analysis results (PLANNED)"| ParentsOS
```

### Diagram 2 — Level 1: Overall ParentsOS DFD

```mermaid
flowchart LR
  User["Parent or co-parent"]
  Browser["React frontend in browser"]
  API["Express API and authorization middleware"]
  Mongo[(MongoDB: users, sessions, households, memberships, family members, invitations, connections, preferences, tokens, feedback)]
  GoogleID["Google Identity Services"]
  GmailAPI["Google Gmail API"]
  CalendarAPI["Google Calendar API"]
  Resend["Resend email provider"]
  Scheduler["Background scheduler (PLANNED)"]
  DocumentStore["Secure document storage (PLANNED; technology TBD)"]
  AIService["AI service (PLANNED; provider TBD)"]

  Auth["Authentication and session management (IMPLEMENTED)"]
  Household["Household and co-parent management (IMPLEMENTED; invitee decline not implemented)"]
  Family["Family-member management (IMPLEMENTED)"]
  GoogleIntegration["Google integrations (IMPLEMENTED)"]
  Dashboard["Dashboard aggregation and setup progress (IMPLEMENTED)"]
  Insights["Family Insights rendering (PARTIALLY IMPLEMENTED)"]
  Tasks["Shared Tasks / Action Center (PLANNED)"]
  Documents["Documents and Forms (PLANNED)"]
  Analysis["AI Analysis (PLANNED)"]
  Notifications["Transactional email (IMPLEMENTED); scheduled notifications (PLANNED)"]
  Account["Profile, reset, deletion, and security (IMPLEMENTED)"]

  User -->|"User input and navigation"| Browser
  Browser -->|"Credentialed JSON and browser navigation"| API
  API -->|"JSON responses and secure session cookie"| Browser
  API --> Auth
  API --> Household
  API --> Family
  API --> GoogleIntegration
  API --> Dashboard
  API --> Account
  Auth -->|"User, consent, token-hash and session reads/writes"| Mongo
  Household -->|"Household, membership, invitation records"| Mongo
  Family -->|"Household-scoped profiles"| Mongo
  GoogleIntegration -->|"User-owned connection, selected IDs, encrypted OAuth credentials"| Mongo
  Dashboard -->|"User-scoped dashboard reads"| Mongo
  Account -->|"Profile, reset, session and deletion transactions"| Mongo
  Auth -->|"Identity-token verification"| GoogleID
  GoogleID -->|"Signed identity credential"| Browser
  GoogleIntegration -->|"Scoped authorized API calls"| GmailAPI
  GmailAPI -->|"Mailbox metadata and labels"| GoogleIntegration
  GoogleIntegration -->|"Scoped selected-calendar reads and explicit writes"| CalendarAPI
  CalendarAPI -->|"Calendar lists, selected events, and write results"| GoogleIntegration
  Household -->|"Invitation email with one-time link"| Resend
  Auth -->|"Verification and password-reset email"| Resend
  Resend -->|"Transactional delivery"| User
  Browser -->|"Dashboard response, family-member API data, selected Calendar events"| Insights
  Dashboard -->|"Household, account, connection and setup summary"| Browser
  GoogleIntegration -->|"Permitted Calendar event response"| Browser
  Insights -->|"Family Insights and setup next steps"| Browser
  Browser -.->|"Create, assign, share, and update tasks (PLANNED)"| Tasks
  Tasks -.->|"Household tasks and status (PLANNED)"| Mongo
  Browser -.->|"Upload document or form (PLANNED)"| Documents
  Documents -.->|"Validated files and metadata (PLANNED)"| DocumentStore
  DocumentStore -.->|"Document text for analysis (PLANNED)"| Analysis
  Analysis -.->|"Authorized analysis request (PLANNED)"| AIService
  AIService -.->|"Reviewed candidate insights (PLANNED)"| Analysis
  Analysis -.->|"Reviewed insights for future household integrations (PLANNED)"| Insights
  Mongo -.->|"Household and saved preference data (future job input)"| Scheduler
  GoogleCalendar -.->|"Selected event data for a future digest (PLANNED)"| Scheduler
  Scheduler -.->|"Future summary/reminder content (PLANNED)"| Notifications
  Notifications -.->|"Future summary delivery (PLANNED)"| Resend
```

### Diagram 3 — Level 2: Authentication DFD

```mermaid
flowchart TD
  Parent["Parent"]
  React["React registration/login UI"]
  Register["Validate registration fields, age and legal consent (IMPLEMENTED)"]
  Hash["Hash password and attach policy versions/timestamps (IMPLEMENTED)"]
  UserStore[(MongoDB users)]
  Verification["Create verification challenge; store token hash (IMPLEMENTED)"]
  TokenStore[(MongoDB verification and password-reset token hashes)]
  Resend["Resend"]
  Verify["Verify one-time email token and mark account verified (IMPLEMENTED)"]
  Login["Validate email/password and verify password hash (IMPLEMENTED)"]
  GIS["Google Identity Services"]
  GoogleCredential["Signed Google identity credential"]
  GoogleVerify["Verify signature, audience, issuer, expiry and verified email (IMPLEMENTED)"]
  Lookup["Look up account by stable Google subject (IMPLEMENTED)"]
  NewGoogle["For new Google user: require age/legal consent and create user (IMPLEMENTED)"]
  ExistingGoogle["For returning Google user: retrieve existing account; no new consent prompt (IMPLEMENTED)"]
  Session["Regenerate authenticated session and set parentsos.sid (IMPLEMENTED)"]
  SessionStore[(MongoDB sessions)]
  Dashboard["Protected dashboard/API requests"]

  Parent -->|"Registration fields and explicit consent"| React
  React -->|"Email/password registration JSON"| Register
  Register -->|"Validated new account"| Hash
  Hash -->|"Password hash, profile, consent records"| UserStore
  UserStore -->|"New unverified account ID"| Verification
  Verification -->|"Hashed challenge and expiry"| TokenStore
  Verification -->|"Verification URL containing raw one-time token"| Resend
  Resend -->|"Verification email"| Parent
  Parent -->|"One-time verification link"| Verify
  Verify -->|"Consume matching, unexpired token hash"| TokenStore
  Verify -->|"Set emailVerifiedAt"| UserStore
  Parent -->|"Email/password login"| React
  React -->|"Login JSON"| Login
  Login -->|"Load user and password hash"| UserStore
  Parent -->|"Choose Google sign-in"| GIS
  GIS -->|"Signed ID credential"| GoogleCredential
  GoogleCredential -->|"Credential"| React
  React -->|"Credential and (new-user only) consent flags"| GoogleVerify
  GoogleVerify -->|"Validated identity claims"| Lookup
  Lookup -->|"Find by Google subject"| UserStore
  Lookup -->|"Account found"| ExistingGoogle
  Lookup -->|"No account found"| NewGoogle
  NewGoogle -->|"Verified identity and consent records"| UserStore
  ExistingGoogle -->|"Authenticated user"| Session
  NewGoogle -->|"New authenticated user"| Session
  Login -->|"Verified account"| Session
  Session -->|"User ID in server-side session"| SessionStore
  Session -->|"HttpOnly session cookie and safe user profile"| React
  React -->|"Session cookie on later requests"| Dashboard
  Dashboard -->|"Authorize current user from stored session"| SessionStore
```

### Diagram 4 — Level 2: Household Management DFD

```mermaid
flowchart TD
  Owner["Authenticated household owner"]
  CoParent["Invited co-parent"]
  React["React household and family UI"]
  API["Express validation and session authorization"]
  Create["Create household from authenticated owner ID (IMPLEMENTED)"]
  MemberCRUD["Create, list, update, or remove household family profile (IMPLEMENTED)"]
  Invite["Generate one-time invitation token; store only SHA-256 hash (IMPLEMENTED)"]
  Mongo[(MongoDB households, family members, invitations, memberships)]
  Resend["Resend invitation email"]
  Accept["Verify session, token, expiry, email match and eligibility (IMPLEMENTED)"]
  Transaction["Consume invitation and create accepted membership transactionally (IMPLEMENTED)"]
  Resolve["Resolve household access on protected requests (IMPLEMENTED)"]
  OwnerActions["Owner-only invite, cancel pending invite, and remove co-parent (IMPLEMENTED)"]
  Decline["Invitee-decline endpoint (NOT IMPLEMENTED)"]

  Owner -->|"Household details"| React
  React -->|"POST /api/households with session cookie"| API
  API --> Create
  Create -->|"Household with ownerUserId"| Mongo
  Owner -->|"Family-member profile data"| React
  React -->|"Family CRUD request; no client-supplied household ID"| API
  API --> MemberCRUD
  MemberCRUD -->|"Household-scoped member records"| Mongo
  Owner -->|"Invitee email address"| React
  React -->|"Owner-authorized invitation request"| API
  API --> Invite
  Invite -->|"Pending invitation metadata and token hash"| Mongo
  Invite -->|"Invitation link; raw token in URL fragment"| Resend
  Resend -->|"Invitation email"| CoParent
  CoParent -->|"Sign in with verified matching email; submit token"| React
  React -->|"Acceptance request and session cookie"| API
  API --> Accept
  Accept -->|"Find pending unexpired invitation by token hash"| Mongo
  Accept --> Transaction
  Transaction -->|"Consume invitation; add accepted membership"| Mongo
  API --> Resolve
  Resolve -->|"Check owner or accepted membership on each request"| Mongo
  Resolve -->|"Authorized household/family response"| React
  Owner -->|"Cancel pending invitation or remove co-parent"| OwnerActions
  OwnerActions -->|"Update invitation/membership status"| Mongo
  CoParent -.->|"Decline invitation: no current endpoint (PLANNED)"| Decline
```

### Diagram 5 — Level 2: Google Integration DFD

```mermaid
flowchart TD
  Parent["Authenticated parent"]
  Browser["React Connected Accounts UI"]
  API["Express OAuth routes; session and state validation"]
  State[(MongoDB-backed session: short-lived single-use OAuth state)]
  Google["Google consent and OAuth authorization server"]
  GmailAPI["Gmail API"]
  CalendarAPI["Google Calendar API"]
  Encrypt["Validate scopes and encrypt tokens with AES-256-GCM"]
  Store[(MongoDB GmailConnection and CalendarConnection records)]
  Select["Parent selects calendars; persist selected IDs"]
  Read["Fetch only selected calendar events or permitted Gmail metadata"]
  WriteConsent["Explicit incremental calendar.events consent"]
  WriteCheck["Check selected calendar, stored write grant, and Google editor role"]

  Parent -->|"Start Gmail or Calendar connection"| Browser
  Browser -->|"Navigate to authorized API endpoint with session cookie"| API
  API -->|"Save OAuth state in initiating session"| State
  API -->|"Redirect to provider with scoped consent request"| Google
  Parent -->|"Review and grant or deny scopes"| Google
  Google -->|"Authorization code and state to callback"| API
  API -->|"Validate and consume state; exchange code for tokens"| Google
  Google -->|"Access token, optional refresh token, granted scopes"| API
  API -->|"Account identity and scope validation"| Encrypt
  Encrypt -->|"Encrypted, user-owned credentials and connection status"| Store
  Parent -->|"Choose available Google calendars"| Browser
  Browser -->|"Save calendar selection"| Select
  Select -->|"Selected calendar IDs"| Store
  Browser -->|"Request sender/label metadata or selected events"| API
  API --> Read
  Read -->|"Decrypt credentials only inside backend process"| Store
  Read -->|"Gmail metadata/labels with gmail.readonly"| GmailAPI
  GmailAPI -->|"Mailbox profile, bounded sender metadata, labels"| Read
  Read -->|"Read selected calendars/events with granted read scopes"| CalendarAPI
  CalendarAPI -->|"Calendar list and limited event fields"| Read
  Read -->|"Safe result data; never OAuth tokens"| Browser
  Parent -->|"Explicit request to create/update/delete calendar event"| Browser
  Browser -->|"Start incremental write authorization"| API
  API --> WriteConsent
  WriteConsent -->|"Request calendar.events"| Google
  Google -->|"Granted write scope through validated callback"| Encrypt
  Browser -->|"Explicit event mutation after consent"| API
  API --> WriteCheck
  WriteCheck -->|"Verify selected calendar, scope and accessRole"| Store
  WriteCheck -->|"Authorized event write"| CalendarAPI
  CalendarAPI -->|"Safe event result"| Browser
```

### Diagram 6 — Level 2: Documents and AI Analysis DFD

```mermaid
flowchart TD
  Parent["Authorized parent"]
  UI["Document upload and review UI (PLANNED)"]
  Upload["Validate file, household access, type and size (PLANNED)"]
  Storage["Secure document storage (PLANNED; technology TBD)"]
  Metadata[(Document metadata store (PLANNED; design TBD))]
  Extract["Extract text from supported document (PLANNED)"]
  AI["AI analysis service (PLANNED; provider/model TBD)"]
  Review["Return candidate analysis for parent review (PLANNED)"]
  Household["Authorized household members"]
  Insights["Family Insights, reminders, or tasks integration (PLANNED)"]

  Parent -.->|"Upload school notice, flyer, or family form"| UI
  UI -.->|"Document bytes and request metadata"| Upload
  Upload -.->|"Validated file and authorization result"| Storage
  Upload -.->|"Household owner, uploader, type and timestamps"| Metadata
  Storage -.->|"Stored document reference"| Extract
  Extract -.->|"Extracted text and source reference"| AI
  AI -.->|"Candidate dates, deadlines, activities and reminders"| Review
  Review -.->|"Analysis result and source context"| Parent
  Parent -.->|"Explicitly approved, household-shareable result"| Household
  Review -.->|"Future approved integrations; not automatic today"| Insights
```

### Diagram 7 — Level 2: Family Insights and Notifications DFD

```mermaid
flowchart LR
  Parent["Parent"]
  Browser["React dashboard and Family Insights"]
  DashboardAPI["GET /api/dashboard/me: MongoDB-only user/household/setup aggregation (IMPLEMENTED)"]
  FamilyAPI["Family-member API: current household profiles (IMPLEMENTED)"]
  CalendarAPIBackend["Calendar API: selected events via user connection (IMPLEMENTED)"]
  Mongo[(MongoDB account, household, family, connection, and summary-preference data)]
  GoogleCalendar["Google Calendar API"]
  Insights["Client-side Family Insights: next-seven-day calendar view and setup suggestions (PARTIALLY IMPLEMENTED)"]
  TaskData["Shared task records (PLANNED)"]
  DocumentAnalysis["Reviewed document analysis (PLANNED)"]
  Preferences["Saved daily/weekly preferences and next-time preview (IMPLEMENTED)"]
  Scheduler["Scheduled summary/reminder job (PLANNED; no active scheduler)"]
  Summary["Summary composition or AI generation (PLANNED)"]
  Resend["Resend email provider"]
  Notice["Persistent in-app notification center (PLANNED)"]

  Parent -->|"Open dashboard"| Browser
  Browser -->|"Credentialed dashboard request"| DashboardAPI
  DashboardAPI -->|"Read user, household access, counts, statuses, preferences, setup"| Mongo
  Mongo -->|"User-scoped dashboard fields"| DashboardAPI
  DashboardAPI -->|"Dashboard JSON and actionable setup steps"| Browser
  Browser -->|"Load family profiles"| FamilyAPI
  FamilyAPI -->|"Resolve session household and read member records"| Mongo
  Mongo -->|"Authorized household family profiles"| FamilyAPI
  FamilyAPI -->|"Family-member JSON"| Browser
  Browser -->|"Load selected Calendar connections/events"| CalendarAPIBackend
  CalendarAPIBackend -->|"Read user's connection, selection and encrypted credentials"| Mongo
  CalendarAPIBackend -->|"Authorized read from selected calendars"| GoogleCalendar
  GoogleCalendar -->|"Limited selected event data"| CalendarAPIBackend
  CalendarAPIBackend -->|"Event pages"| Browser
  Browser -->|"Household summary, family count, next-seven-day events, setup suggestions"| Insights
  Insights -->|"Rendered Family Insights view"| Browser
  Preferences -->|"Saved user delivery preferences"| Mongo
  Mongo -.->|"Eligible household, event, task and document inputs (future)"| Scheduler
  TaskData -.->|"Task status and due dates (PLANNED)"| Scheduler
  DocumentAnalysis -.->|"Parent-reviewed dates and deadlines (PLANNED)"| Scheduler
  Preferences -.->|"Schedule settings (PLANNED job input)"| Scheduler
  Scheduler -.->|"Prepare eligible family digest/reminders (PLANNED)"| Summary
  Summary -.->|"Parent-approved message content (PLANNED)"| Resend
  Resend -.->|"Future summary email delivery (PLANNED)"| Parent
  Summary -.->|"Future in-app notice (PLANNED)"| Notice
  Notice -.->|"Future notification view"| Browser
  Resend -->|"Current verification, password-reset, and invitation mail (IMPLEMENTED)"| Parent
```

## Existing developer and API reference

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

Set `MONGODB_URI` in `.env` to the approved development MongoDB connection string. Keep `.env` private; it is ignored by Git and must never be committed.

Set `SESSION_SECRET` to a random value of at least 32 bytes. Generate one locally with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Copy the result into `.env`; do not commit or share it. `FRONTEND_ORIGIN` must be the exact frontend origin (scheme, host, and optional port, with no path). It defaults to `http://localhost:3000` outside production; set it explicitly for deployment.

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

`POST http://localhost:4000/api/auth/register` creates an unverified email/password account. It requires a non-empty `firstName`, `email`, `password` (8–32 characters), `ageConfirmed: true`, `acceptTermsOfService: true`, and `acceptPrivacyPolicy: true`. `lastName` is optional; missing or blank values are omitted from the stored account. The `201` response shape remains `data.user: { id, email, emailVerified }`; authenticated profiles may omit `lastName`, so clients should compose display names from non-empty name parts. Use the master Postman collection above and the [local environment template](./postman/ParentSOS%20Local.postman_environment.json) for requests; registration requests are organized under `Authentication > Registration`.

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

The new password follows registration's existing 8–32 Unicode-character policy. Success returns `200` with `{"message":"Password has been reset successfully."}`. Invalid, expired, and previously consumed links share `400 INVALID_PASSWORD_RESET_TOKEN`; malformed request data returns `400 VALIDATION_ERROR`, excessive requests return `429 PASSWORD_RESET_RATE_LIMITED`, and persistence failures return `500 PASSWORD_RESET_FAILED`. Token consumption, password hash replacement, and deletion of the user's MongoDB-backed sessions occur in one transaction. The user must log in again; reset does not automatically create a session. MongoDB transactions require a replica set or Atlas.

The master Postman collection contains **Authentication > KAN-63 - Forgot Password & Secure Password Reset** with four requests in this order: **Request Password Reset → Complete Password Reset → Reject Old Password → Accept New Password**. Configure the environment variables `baseUrl`, `frontendOrigin`, `kan63TestEmail`, `kan63OldPassword`, `kan63NewPassword`, and `kan63ResetToken` locally; do not add real credentials to the collection. For a manual Resend test, use a verified disposable email/password account routed to the approved test inbox. After initiating the reset request, copy the token from the email into `kan63ResetToken` once, then send the remaining three requests. No real email is sent by automated tests; do not run the first request until ready to initiate the manual test.

For local manual testing, point the API at a disposable MongoDB database that supports transactions and configure the reset page URL before starting the backend:

```powershell
$env:MONGODB_URI = 'mongodb://127.0.0.1:27017/parentsos_kan63_test?replicaSet=rs0'
$env:FRONTEND_PASSWORD_RESET_URL = 'http://localhost:3000/reset-password'
npm run dev
```

**Frontend handoff for Ibrahim:** add or use `/reset-password`, read the `token` query parameter, collect and validate a new password with the same 8–32 character policy, and submit `{ "token": token, "newPassword": password }` to `POST /api/auth/reset-password`. Show the generic success/error messages; do not expect an authenticated session after reset. `POST /api/auth/forgot-password` should always show the same confirmation for any syntactically valid email.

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

This immediate-deletion endpoint is for the current development/testing release and requires the authenticated session; it never accepts a target user ID. Include the session cookie and an authorized `Origin`. Email/password accounts must provide their current password. Google-only accounts must have authenticated with Google as the same session user within the previous five minutes; otherwise the API returns `GOOGLE_REAUTHENTICATION_REQUIRED` and the user must sign in again with that Google account. The existing `scope` (`account` or `household`) and predefined `reason` fields remain accepted for request compatibility. Only an owner may choose household scope; reasons are `not_using_service`, `privacy_concerns`, `technical_issues`, `too_many_notifications`, and `other`. The selected scope, reason, and optional explanation are stored separately from the account record as deletion feedback. Do not include sensitive or identifying details in the explanation.

```json
{
  "confirmDeletion": true,
  "scope": "account",
  "reason": "not_using_service",
  "currentPassword": "<current password for an email/password account>"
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

**Frontend handoff for Ibrahim:** present an explicit confirmation and current-password field for email/password users; require recent sign-in for Google-only users. Send the validated request to `POST /api/auth/account-deletion` with credentials and authorized `Origin`. Show completion only after a `200` response with `deletionCompleted: true`; sign the user out locally. Handle `RECENT_AUTHENTICATION_REQUIRED`, `GOOGLE_REAUTHENTICATION_REQUIRED`, `INVALID_CREDENTIALS`, `COPARENT_ACCOUNT_DELETION_NOT_ALLOWED`, and `SHARED_HOUSEHOLD_DELETION_BLOCKED`. Do not show or poll a deletion-status endpoint.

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

Gmail connection is a separate, authenticated OAuth flow, not Google Sign-In. Each connection belongs to one ParentSOS `User`; one Google mailbox can be connected only once, and one ParentSOS user can connect multiple Gmail addresses. The Gmail flow requests only `https://www.googleapis.com/auth/gmail.readonly`. It stores access and refresh tokens encrypted with AES-256-GCM and never returns them. It does not read message bodies or attachments.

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

The local test page is a development-only helper served on `localhost`; it is not part of the production Express app. Keep the backend running with `npm run dev`, then in a second PowerShell window run:

```powershell
node scripts/serve-gmail-oauth-test.mjs
```

Open `http://localhost:3000`, enter a verified ParentSOS test account and its password, choose **Gmail** or **Google Calendar**, then select **Sign in and continue to Google**. The page sends credentials only in the JSON login body; it does not put credentials or cookies in URLs or save them. The browser stores the HttpOnly session cookie, redirects through Google consent/account selection, and returns to a safe connection summary. To inspect connections in that same browser, open `http://localhost:4000/api/integrations/gmail/connections` or `http://localhost:4000/api/integrations/calendar/connections`. Each callback requires the same browser session that started its OAuth flow.

This helper expects `FRONTEND_ORIGIN=http://localhost:3000`. For production, separately hosted sites may encounter browser third-party-cookie restrictions; see the session guidance above and use a same-site custom domain or same-origin reverse proxy.

### Gmail API contract

All operations except the callback require the authenticated ParentSOS session cookie (`parentsos.sid`). Login with `POST /api/auth/login` first. The callback is a browser navigation from Google and validates a short-lived, single-use state bound to that same server-side session.

| Method and path | Success | Errors |
| --- | --- | --- |
| `GET /api/integrations/gmail/authorize` | `302` redirect to Google consent/account selection | `401 UNAUTHENTICATED`, `503 GMAIL_INTEGRATION_NOT_CONFIGURED`, `500 GMAIL_AUTHORIZATION_FAILED` |
| `GET /api/integrations/gmail/callback` | `200` safe completion HTML; correlates to the initiating popup, posts status only, closes, or uses the same-origin bridge | `400 INVALID_OAUTH_STATE`, `400 GMAIL_AUTHORIZATION_CANCELLED`, `400 GMAIL_AUTHORIZATION_CODE_MISSING`, `401 UNAUTHENTICATED`, `500 GMAIL_OAUTH_FAILED`, `502 GMAIL_OAUTH_FAILED`, `503 GMAIL_INTEGRATION_NOT_CONFIGURED` |
| `GET /api/integrations/gmail/connections` | `200` with `{ "data": { "connections": [...] } }` | `401 UNAUTHENTICATED`, `500 GMAIL_CONNECTIONS_FAILED` |
| `GET /api/integrations/gmail/connections/:id/labels?search=inbox` | `200` with matching label metadata | `401 UNAUTHENTICATED`, `404 GMAIL_CONNECTION_NOT_FOUND`, `409 GMAIL_RECONNECT_REQUIRED`, `429 GMAIL_RATE_LIMITED`, `502 GMAIL_LABELS_FAILED`, `503 GMAIL_INTEGRATION_NOT_CONFIGURED` |
| `DELETE /api/integrations/gmail/connections/:id` | `204`; attempts Google revocation and always removes the local connection | `401 UNAUTHENTICATED`, `404 GMAIL_CONNECTION_NOT_FOUND`, `500 GMAIL_DISCONNECT_FAILED` |

Connection summaries contain `id`, `email`, `status` (`connected` or `reconnect_required`), `createdAt`, and `updatedAt`. The list request in the master Postman collection captures the first connection ID into a collection variable for the labels and disconnect requests. OAuth consent itself must be completed in a browser, not by pasting a code into Postman. Postman has its own cookie jar: run **Login - Valid Account** there before **List Gmail Connections → Get Gmail Labels → Disconnect Gmail Connection**. This accesses the same account data but does not share the browser cookie.

Expired or revoked authorization detected during Gmail API calls marks the connection `reconnect_required`; start the browser authorization flow again to restore access. Disconnect removes local access even if Google revocation is unavailable. Tests mock Google and persistence; live OAuth requires the Google credentials and test user above.

### Gmail sender discovery and monitoring preferences

These APIs use the session cookie `parentsos.sid` and resolve the Gmail connection using both its ID and the signed-in User ID. Household or co-parent access does not grant access to another adult's Gmail connection. Sender discovery fetches at most 25 messages per request by default (maximum 50), and requests only `metadata` with the `From` header. It locally filters sender display names and normalized addresses case-insensitively, then deduplicates by normalized email. Search is limited to each bounded recent-message page; it is not Gmail-wide exhaustive substring search. Use `nextPageToken` as the `pageToken` query value to continue through older messages. Deleted messages during a page scan are skipped. Message bodies and attachments are not retrieved or stored.

| Method and path | Success | Main errors |
| --- | --- | --- |
| `GET /api/integrations/gmail/connections/:id/senders?search=school&limit=25` | `200` with `{ "data": { "senders": [{ "name": "School Office", "email": "office@school.example" }], "nextPageToken": "..." } }` | `400 VALIDATION_ERROR` / `INVALID_GMAIL_PAGE_TOKEN`, `401 UNAUTHENTICATED`, `404 GMAIL_CONNECTION_NOT_FOUND`, `409 GMAIL_RECONNECT_REQUIRED`, `429 GMAIL_RATE_LIMITED`, `502 GMAIL_SENDERS_FAILED`, `503 GMAIL_INTEGRATION_NOT_CONFIGURED`; unexpected database failures can return `500 GMAIL_SENDERS_FAILED` |
| `GET /api/integrations/gmail/connections/:id/labels?search=inbox` | `200` with matching existing label metadata; an empty search returns all available labels | `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `404 GMAIL_CONNECTION_NOT_FOUND`, `409 GMAIL_RECONNECT_REQUIRED`, `429 GMAIL_RATE_LIMITED`, `502 GMAIL_LABELS_FAILED`, `503 GMAIL_INTEGRATION_NOT_CONFIGURED` |
| `GET /api/integrations/gmail/connections/:id/preferences` | `200` with `{ "data": { "preferences": { "senderEmails": [], "labelIds": [], "connectionStatus": "connected" } } }` | `401 UNAUTHENTICATED`, `404 GMAIL_CONNECTION_NOT_FOUND`, `500 GMAIL_PREFERENCES_FAILED` |
| `PUT /api/integrations/gmail/connections/:id/preferences` | `200` with saved `data.preferences` | `400 VALIDATION_ERROR` / `INVALID_GMAIL_LABEL_IDS`, `401 UNAUTHENTICATED`, `403 ORIGIN_NOT_ALLOWED`, `404 GMAIL_CONNECTION_NOT_FOUND`, `409 GMAIL_RECONNECT_REQUIRED`, `429 GMAIL_RATE_LIMITED`, `502 GMAIL_LABELS_FAILED`, `503 GMAIL_INTEGRATION_NOT_CONFIGURED`, `500 GMAIL_PREFERENCES_FAILED` |

Preference updates replace both arrays and accept empty arrays to clear a selection. Sender emails are normalized to lowercase and duplicates removed; label IDs must be valid IDs returned by that connected Gmail account. If authorization is expired, existing preferences remain available from GET. A PUT with selected label IDs requires Gmail access to validate them and returns `409 GMAIL_RECONNECT_REQUIRED` when reconnect is needed; a PUT with `labelIds: []` can still explicitly clear/update preferences without contacting Gmail. Reconnection changes only connection status and does not erase preferences.

Example PUT body:

```json
{
  "senderEmails": [
    "office@school.example",
    "updates@daycare.example"
  ],
  "labelIds": ["INBOX", "Label_123"]
}
```

For future monitoring, sender and label selection use **union** semantics: a message is eligible when its normalized sender is selected **or** it has at least one selected label. Empty sender and label arrays match nothing and never mean “monitor the whole inbox.” This feature only saves preferences; it does not monitor messages or retrieve their content.

The Postman sequence is **Authentication → Login - Valid Account → Gmail Integration → List Gmail Connections → Get Gmail Labels → Search Gmail Senders → Search Gmail Labels → Save Gmail Preferences → Get Gmail Preferences → Update Gmail Preferences → Clear Gmail Preferences**. The first request captures `gmailConnectionId`; use a connected account and the Postman cookie jar. `INBOX` and the `.example` sender addresses in the requests are synthetic. Clear preferences before disconnecting if you want to preserve the account for future testing.

Frontend handoff: use sender search with optional `search`, bounded `limit`, and continuation `pageToken`; render `name`/`email` and allow manual sender entry. Search labels with `search`, render matching `id`/`name`, and let users select multiple items. Load saved chips/selections from GET and save the complete arrays through PUT. Show empty results distinctly from errors; on `409 GMAIL_RECONNECT_REQUIRED`, preserve locally displayed selections and prompt the user to reconnect before selecting labels. `429 GMAIL_RATE_LIMITED` is retryable. No tokens or message content are returned.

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
| `GET /api/integrations/calendar/callback` | `200` safe completion HTML; correlates to the initiating popup, posts status only, closes, or uses the same-origin bridge | `400 INVALID_OAUTH_STATE`, `400 CALENDAR_AUTHORIZATION_CANCELLED` / `CALENDAR_WRITE_AUTHORIZATION_CANCELLED`, `400 CALENDAR_AUTHORIZATION_CODE_MISSING`, `401 UNAUTHENTICATED`, `403 CALENDAR_WRITE_SCOPE_MISSING`, `404 CALENDAR_CONNECTION_NOT_FOUND`, `500 CALENDAR_OAUTH_FAILED`, `502 CALENDAR_OAUTH_FAILED`, `503 CALENDAR_INTEGRATION_NOT_CONFIGURED` |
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

The current milestone is PPRRF 2.3/2.4 (December 4, 2026). The backend foundation, email/password and Google Identity Services sign-in with MongoDB-backed sessions, email verification, household APIs, family-member CRUD, owner-managed co-parent invitations/shared household access, Gmail OAuth, and Google Calendar read-only retrieval plus explicitly authorized event create/update APIs are implemented. KAN-70 event creation and updating were manually verified live through Postman per the user; Google sign-in, other provider flows, and credential persistence across logins/backend restarts remain pending manual verification. KAN-71 single-event Calendar deletion and KAN-72 immediate active-database deletion for eligible isolated accounts are implemented; deletion remains blocked for co-parent accounts and owners with another accepted adult. Backup erasure, background synchronization, and email-body processing are not implemented.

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
