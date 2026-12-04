# Connectify

Connectify is a WhatsApp-inspired messaging application built with Next.js, React, TypeScript, PostgreSQL, and Socket.IO. The project keeps the original static prototype and assets while adding a database-backed application, authenticated APIs, and a responsive chat workspace.

> **Project status:** The web app is deployed at [connectify-ui-mu.vercel.app](https://connectify-ui-mu.vercel.app). The production build, TypeScript check, and current unit tests pass. External integrations such as Cloudinary and the persistent realtime service must be configured and healthy for their features to work.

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
- Text, photo, and video statuses with privacy choices and 24-hour expiry.
- Responsive chat workspace with theme preferences.
- Signed, authenticated Cloudinary uploads and private attachment/status-media access checks.
- Record and send in-chat voice notes with inline audio playback.
- Direct one-to-one voice/video calls using WebRTC, with Socket.IO signaling.
- Socket.IO presence, typing, delivery/read updates, and conversation events.
- Installable PWA support with a web app manifest and service worker.
- A retained copy of the original static HTML/CSS prototype and assets.

Push notifications and complete workspace UI for all message-management API actions are not implemented. Calls require an active realtime service and browser media permissions; the current client uses STUN without a configured TURN relay, so some networks may not connect.

## Architecture

![Connectify architecture diagram](./docs/architecture.svg)

### Request and message flow

1. The browser sends same-origin requests to Next.js with its HTTP-only session cookie.
2. The API route authenticates the session, validates input, checks authorization, and reads or writes PostgreSQL through Drizzle.
3. Message changes are persisted before the web process attempts to publish a realtime event. Realtime delivery is best-effort; the REST response and database remain canonical.
4. The separate Socket.IO service validates the short-lived token and active database session. It checks conversation membership before joins and event actions.
5. The client uses REST responses as the source of truth and uses realtime events to refresh open views.
6. For attachments and status media, Next.js signs restricted Cloudinary uploads. The status-media route rechecks status expiry, visibility, and blocks before redirecting to a short-lived private URL.
7. For calls, Socket.IO relays WebRTC offer/answer/ICE signaling between direct-chat members. After negotiation, audio/video travels peer-to-peer between browsers rather than through Vercel or the realtime service.

The web application and realtime service are separate deployables. Vercel hosts the Next.js application; the persistent Socket.IO process needs a separate Node.js host.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the architecture and detailed flows, and [SOCKET_EVENTS.md](./SOCKET_EVENTS.md) for signaling/event payloads.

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
- Cloudinary for attachment, profile-photo, and photo/video status uploads.
- SMTP service for password-reset email.
- A persistent Node.js host for Socket.IO if live events and calls are required.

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
| Status and notifications | `/api/status`, `/api/status/[statusId]/view`, `/api/status/[statusId]/media`, `/api/notifications` |
| Safety and storage | `/api/blocks`, `/api/reports`, `/api/uploads/signature`, `/api/attachments/[attachmentId]` |
| Health and realtime auth | `/api/health`, `/api/realtime-token` |

See [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) for methods, payload expectations, and route-specific behavior.

## Realtime events

The browser obtains a short-lived token from `/api/realtime-token` and connects to the public Socket.IO URL. The service validates the token and checks its session. Conversation membership is checked before joins and event actions.

Implemented event families include conversation joins, typing indicators, messages, delivery/read receipts, conversation settings, notifications, status updates, and direct-call signaling (`call:offer`, `call:answer`, `call:ice`, `call:end`). The current workspace uses REST to send messages; persisted message writes continue to work if realtime publishing is unavailable.

The internal `/internal/broadcast` endpoint uses `REALTIME_SERVER_SECRET`. Keep it private and do not expose this secret to browsers or logs. `/health` on the realtime service is a liveness check, not a database-readiness check.

See [SOCKET_EVENTS.md](./SOCKET_EVENTS.md).

## Security and privacy

- Passwords use bcrypt; session tokens are random and stored hashed.
- Session cookies are HTTP-only, SameSite=Lax, and Secure in production.
- Protected routes verify sessions and conversation membership server-side.
- Login, registration, and password-reset attempts use database-backed rate limits.
- Uploads use signed authenticated Cloudinary assets and private downloads.
- Search, profile fields, and status visibility apply privacy settings. Private status media is served only after the API rechecks status visibility, expiry, and block relationships.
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
- The production Vercel deployment completed successfully. The production build includes the status-media API route.
- `npm test` currently passes 12 unit tests for phone normalization and registration validation. Database-backed integration tests need an isolated test database.
- Cloudinary credentials are required for photo/video statuses and file uploads. SMTP and Twilio Verify are optional integrations. Calls also require a healthy persistent realtime service and user-granted microphone/camera access. Production media and calls should be tested using two signed-in accounts before relying on them.
- Firebase Google sign-in requires enabling the Google provider and adding the deployed domain to Firebase Authentication's authorized domains.
- The current WebRTC configuration uses STUN only; configure TURN credentials for more reliable calls across restrictive NAT/firewall networks.
- Push notifications and some message-management UI actions remain incomplete.

## Further documentation

- [Architecture](./ARCHITECTURE.md)
- [Database schema and migration safety](./DATABASE_SCHEMA.md)
- [API documentation](./API_DOCUMENTATION.md)
- [Socket.IO events](./SOCKET_EVENTS.md)
- [Security notes](./SECURITY.md)
- [Deployment checklist](./DEPLOYMENT.md)
- [Current project report](./FINAL_PROJECT_REPORT.md)
