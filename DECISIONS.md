# Architecture Decisions

## 2026-11-16

- Chosen runtime: Node.js 22+ using a lean TypeScript backend.
- Chosen web framework: Express for a simple API foundation and straightforward deployment.
- Chosen database: MongoDB, per the team’s updated architecture decision on 2026-11-17.
- Chosen data layer: Mongoose for connection management and future schema/model work.
- Chosen configuration approach: environment variables with dotenv to keep secrets out of source control.
- Chosen testing approach: Vitest for automated validation of health and infrastructure checks.
- Scope decision: no domain model creation yet; the project is limited to environment setup and backend health infrastructure.
- Dependency decision: Express, Mongoose, dotenv, CORS, Helmet, Morgan, TypeScript, and Vitest are the backend foundation dependencies.
- Server decision: a minimal Express app with strict security headers, JSON parsing, request logging, and a `/api/health` route is in place to validate the backend environment before database work begins.
- Database decision: MongoDB replaces PostgreSQL and Prisma. The backend now uses a configurable `MONGODB_URI` and does not create domain-specific models or collections yet.
- Validation decision: the backend currently passes TypeScript build checks and a minimal automated health endpoint test, confirming the environment is ready for the next phase.

## Status

The backend foundation is migrated to MongoDB. Build, route validation, and the team MongoDB connection check all pass in the local development environment.

## 2026-11-17

- The team approved MongoDB instead of PostgreSQL.
- PostgreSQL/Prisma dependencies, schema, client, and scripts were removed.
- MongoDB connection lifecycle, environment configuration, and a `db:check` script were added.

## 2026-11-17 verification

- The team MongoDB connection is configured only in the local ignored `.env` file.
- `npm run db:check` successfully established a MongoDB connection.

## 2026-11-25

- User account data is modeled separately from households and family members. This preserves independent adult accounts, household-specific roles, and the possibility that a family member belongs to multiple households.
- The User schema records the initial registration method (`email_password` or `google`) without storing provider identity credentials or implementing account linking. Password hashes are optional for Google registrations and excluded from normal query selection and serialization.
- Terms of Service and Privacy Policy consent are stored as separate versioned records. No policy version is hardcoded; the account-creation workflow must supply the approved versions.
- Passwords are hashed asynchronously with Node.js `crypto` using PBKDF2-HMAC-SHA256, a per-password random 16-byte salt, 600,000 iterations, and a 32-byte derived key. The encoded hash includes the algorithm and iteration count; hashing remains in the authentication service, not the Mongoose model.
- Email-verification challenges use 32 cryptographically random bytes encoded as base64url; only a SHA-256 hash is persisted. Expired challenge records use a MongoDB TTL index, while verification must still explicitly check `expiresAt`.
- Email verification consumes a challenge with a conditional update and changes `User.emailVerifiedAt` in the same Mongoose-managed MongoDB transaction. The endpoint does not fall back to nontransactional updates.
