# Connectify

Connectify is a WhatsApp-inspired messaging application built with Next.js, React, TypeScript, PostgreSQL, and Socket.IO. The project keeps the original static prototype and assets while adding a database-backed application, authenticated APIs, and a responsive chat workspace.

> **Project status:** The production app is deployed on Vercel and its Neon connection and initial schema migration are verified. Google sign-in is implemented; enable the Google provider and authorize the deployed domain in Firebase before using it. There are currently no automated test files.

## Contents

- [Features](#features)
- [Architecture](#architecture)
- [Repository layout](#repository-layout)
- [Requirements](#requirements)
- [Local development](#local-development)
- [Environment variables](#environment-variables)
- [Database and migrations](#database-and-migrations)
- [API overview](#api-overview)
- [Realtime events](#realtime-events)
- [Security and privacy](#security-and-privacy)
- [Deployment](#deployment)
- [Verification and known limitations](#verification-and-known-limitations)
- [Further documentation](#further-documentation)

## Features

- Account registration, login, logout, session handling, and password-reset flow.
- Direct and group conversations with persisted message history.
- Message delivery/read receipts, reactions, forwarding, editing, deletion, and personal stars through API capabilities.
- User discovery, contacts, privacy settings, block/report workflows, and notifications.
- Exact phone-number discovery for verified users who opt in, with E.164 normalization and deduplicated direct conversations.
- SMS verification uses Twilio Verify when configured; without provider credentials, phone discovery remains disabled rather than treating numbers as verified.
- Text statuses with status view tracking.
- Responsive chat workspace with theme preferences.
- Signed, authenticated Cloudinary uploads and private attachment-download authorization.
- Socket.IO presence, typing, delivery/read updates, and conversation events.
- A retained copy of the original static HTML/CSS prototype and assets.

Voice/video calling, media statuses, push notifications, and complete workspace UI for all message-management API actions are not implemented.

## Architecture

```text
Browser
  ├── Next.js pages and client workspace
  ├── Same-origin REST requests + HTTP-only session cookie
  ├── Socket.IO connection using a short-lived token
  └── Signed direct uploads to Cloudinary

Next.js application
  ├── App Router pages and API routes
  ├── Authentication, validation, and authorization
  ├── Drizzle ORM ───────────────> Neon PostgreSQL
  ├── Cloudinary signing/access ─> Authenticated assets
  └── Internal event publishing ─> Persistent Socket.IO service

Persistent Socket.IO service
  ├── Verifies short-lived token and active session
  ├── Rechecks conversation membership
  └── Broadcasts events to authorized conversation members
```

### Request and message flow

1. The browser sends same-origin requests to Next.js with its HTTP-only session cookie.
2. The API route authenticates the session, validates input, checks authorization, and reads or writes PostgreSQL through Drizzle.
3. Message changes are persisted before the web process attempts to publish a realtime event. Realtime delivery is best-effort; the REST response and database remain canonical.
4. The separate Socket.IO service validates the short-lived token and active database session. It checks conversation membership before joins and event actions.
5. The client uses REST responses as the source of truth and uses realtime events to refresh open views.
6. For attachments, the app signs a restricted Cloudinary upload. A private application route checks conversation access before redirecting to a short-lived download URL.

The web application and realtime service are separate deployables. Vercel can host the Next.js application; the persistent Socket.IO process needs a separate Node.js host.

See [ARCHITECTURE.md](./ARCHITECTURE.md) and [SOCKET_EVENTS.md](./SOCKET_EVENTS.md) for additional flow and event details.

## Repository layout

```text
.
├── src/
│   ├── app/                 # App Router pages and API routes
│   ├── components/          # Workspace and account UI
│   └── lib/
│       ├── auth/            # Session, password, and rate-limit helpers
│       ├── db/              # Drizzle client and schema
│       └── ...              # Chat, HTTP, realtime, and storage helpers
├── realtime/
│   └── server.ts            # Separate persistent Socket.IO service
├── assets/, css/, public/   # Original prototype and application assets
├── drizzle.config.ts        # Drizzle migration configuration
├── .env.example             # Environment variable names; no credentials
├── package.json             # Scripts and dependencies
└── package-lock.json        # Locked npm dependency graph
```

## Requirements

- Node.js 20.9 or later and npm.
- Neon PostgreSQL for persisted accounts, conversations, and messages.
- A strong private `AUTH_SECRET`.
- Cloudinary for attachment/profile-photo upload features.
- SMTP service for password-reset email.
- A persistent Node.js host for Socket.IO if live events are required.

## Local development

1. Install the locked dependencies:

   ```sh
   npm ci
   ```

2. Copy `.env.example` to `.env.local` and set values for the services you have configured. Never commit `.env.local`.
3. After the database schema is reviewed and prepared, start the web app:

   ```sh
   npm run dev
   ```

4. In a separate terminal, the realtime service can be started with:

   ```sh
   npm run realtime:dev
   ```

The web interface can render without external services, but authenticated data features require a reachable database and the expected schema. Upload, email, and realtime features also require their respective providers.

## Environment variables

Set production values through the hosting provider's secret/environment settings. Keep secrets server-side; only `NEXT_PUBLIC_REALTIME_URL` is intended for the browser bundle.

| Variable | Required for | Description |
|---|---|---|
| `DATABASE_URL` | Database-backed web routes and realtime | Neon PostgreSQL connection string |
| `AUTH_SECRET` | Authentication and rate limiting | Random private secret, at least 32 characters; same value for web and realtime |
| `APP_ORIGIN` | Production security checks and realtime | Canonical deployed application origin, e.g. `https://your-app.example` |
| `REALTIME_SERVER_URL` | Server-to-server event publishing | Private/internal base URL of the realtime service |
| `REALTIME_SERVER_SECRET` | Web/realtime communication | Shared private bearer secret; never expose to browser code |
| `NEXT_PUBLIC_REALTIME_URL` | Browser realtime connection | Public HTTPS/WSS Socket.IO URL |
| `REALTIME_PORT` | Realtime service | Listen port; defaults to `3001` |
| `CLOUDINARY_CLOUD_NAME` | Upload/download features | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Upload/download features | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Upload/download features | Cloudinary API secret; server-side only |
| `SMTP_URL` | Password-reset email | SMTP transport connection URL |
| `MAIL_FROM` | Password-reset email | Verified sender address |

`NEXT_PUBLIC_*` values are included in browser-side code. Do not put credentials in any `NEXT_PUBLIC_*` variable.

## Database and migrations

The Drizzle schema currently describes a PostgreSQL schema named `connectify` and includes users, profiles, settings, sessions, conversations, membership, messages, receipts, attachments, groups, contacts, blocks, reports, notifications, and statuses.

The initial schema migration is applied to the production Neon database. The phone-discovery migration is additive: it adds nullable phone metadata, an empty-allowing unique E.164 index, and an opt-in privacy flag; existing phone records are not backfilled or treated as verified.

Before creating or applying a migration:

1. Confirm whether the Neon database is new/empty or contains existing data.
2. For an existing database, obtain a read-only schema export and compare tables, constraints, indexes, and migration history.
3. Generate SQL only after review:

   ```sh
   npm run db:generate
   ```

4. Inspect the generated SQL for destructive statements and schema/name conflicts.
5. Test against an isolated non-production database and verify backups/recovery before any production change.
6. Apply only to the explicitly selected database:

   ```sh
   npm run db:migrate
   ```

Do not run `db:migrate` against an unknown or production database without this review. See [DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md).

## API overview

API routes live under `src/app/api`. Authenticated routes use the HTTP-only session cookie. Browser mutations enforce same-origin checks, validate request data, and perform server-side authorization.

| Area | Routes |
|---|---|
| Authentication | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`, `/api/auth/forgot-password`, `/api/auth/reset-password` |
| Chats and messages | `/api/chats`, `/api/chats/[conversationId]/messages`, `/api/chats/[conversationId]/settings`, `/api/messages/[messageId]`, and message reaction/forward/star routes |
| Groups and discovery | `/api/groups`, `/api/groups/[conversationId]/members`, `/api/users/search` |
| Profiles and settings | `/api/profile`, `/api/profile/photo`, `/api/settings` |
| Status and notifications | `/api/status`, `/api/status/[statusId]/view`, `/api/notifications` |
| Safety and storage | `/api/blocks`, `/api/reports`, `/api/uploads/signature`, `/api/attachments/[attachmentId]` |
| Health and realtime auth | `/api/health`, `/api/realtime-token` |

See [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) for methods, payload expectations, and route-specific behavior.

## Realtime events

The browser obtains a short-lived token from `/api/realtime-token` and connects to the public Socket.IO URL. The service validates the token and checks its session. Conversation membership is checked before joins and event actions.

Implemented event families include conversation joins, typing indicators, messages, delivery/read receipts, conversation settings, notifications, and status updates. The current workspace uses REST to send messages; persisted message writes continue to work if realtime publishing is unavailable.

The internal `/internal/broadcast` endpoint uses `REALTIME_SERVER_SECRET`. Keep it private and do not expose this secret to browsers or logs. `/health` on the realtime service is a liveness check, not a database-readiness check.

See [SOCKET_EVENTS.md](./SOCKET_EVENTS.md).

## Security and privacy

- Passwords use bcrypt; session tokens are random and stored hashed.
- Session cookies are HTTP-only, SameSite=Lax, and Secure in production.
- Protected routes verify sessions and conversation membership server-side.
- Login, registration, and password-reset attempts use database-backed rate limits.
- Uploads use signed authenticated Cloudinary assets and private downloads.
- Search, profile fields, and status visibility apply privacy settings.
- Secrets belong in a deployment secret manager, never in source control or browser variables.

Uploaded file metadata is checked, but this application does not independently scan file bytes for content signatures. Configure provider limits and consider additional file inspection before production use. This project has not undergone a penetration test or security certification. See [SECURITY.md](./SECURITY.md).

## Deployment

Deploy the Next.js web application to Vercel or another compatible host. Configure the web environment variables in the hosting dashboard, including the Neon connection string, `AUTH_SECRET`, and `APP_ORIGIN`.

The Socket.IO service is a separate persistent Node.js application. Configure its database/auth settings and the shared realtime secret; then set the server-side `REALTIME_SERVER_URL` and browser-facing `NEXT_PUBLIC_REALTIME_URL` for the web app. Vercel serverless functions should not be used as the persistent Socket.IO host.

Set Cloudinary and SMTP variables when enabling uploads and password reset. Configure the final deployed app origin and HTTPS/WSS URLs before production use. Review migration SQL before changing any database.

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the full environment-variable and hosting checklist.

## Verification and known limitations

- `npm run typecheck` passes.
- `npm run lint` completes with non-blocking warnings, primarily for image optimization and navigation.
- The production build completed on Vercel, and the deployed login page and Neon health endpoint were verified.
- `npm test` includes phone-number normalization tests. Database-backed integration tests need an isolated test database.
- The Neon connection and initial schema migration are configured. Cloudinary, SMTP, Twilio Verify, and the separate realtime service have not been configured.
- Firebase Google sign-in requires enabling the Google provider and adding the deployed domain to Firebase Authentication's authorized domains.
- Voice/video calling, media statuses, push notifications, and some message-management UI actions remain incomplete.

## Further documentation

- [Architecture](./ARCHITECTURE.md)
- [Database schema and migration safety](./DATABASE_SCHEMA.md)
- [API documentation](./API_DOCUMENTATION.md)
- [Socket.IO events](./SOCKET_EVENTS.md)
- [Security notes](./SECURITY.md)
- [Deployment checklist](./DEPLOYMENT.md)
- [Current project report](./FINAL_PROJECT_REPORT.md)
