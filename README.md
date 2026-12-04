<p align="center">
  <img src="./public/icons/connectify.svg" alt="Connectify logo" width="88" height="88">
</p>

<h1 align="center">Connectify</h1>

<p align="center">Private chats, voice notes, calls, and status updates—together in an installable messaging app.</p>

<p align="center">
  <a href="https://connectify-ui-mu.vercel.app">Open Connectify</a>
  ·
  <a href="./ARCHITECTURE.md">Architecture and flows</a>
  ·
  <a href="./API_DOCUMENTATION.md">API reference</a>
</p>

Connectify is a WhatsApp-inspired messaging app built with Next.js, React, TypeScript, Neon PostgreSQL, Drizzle ORM, Socket.IO, WebRTC, and Cloudinary. It provides email-based accounts, direct and group chats, voice notes, one-to-one voice/video calls, and 24-hour status updates.

> **Production:** [connectify-ui-mu.vercel.app](https://connectify-ui-mu.vercel.app) on Vercel. The persistent Socket.IO service runs separately on [Render](https://connectify-realtime.onrender.com). Uploads, email, Google sign-in, and live calls depend on their respective provider settings and health.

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
- Email is sufficient to register; phone verification is optional and used only when Twilio Verify is configured.
- Direct and group conversations with persisted message history.
- Message delivery/read receipts, reactions, forwarding, editing, deletion, and personal stars through API capabilities.
- User discovery, contacts, privacy settings, block/report workflows, and notifications.
- Permission-controlled browser alerts and opt-in Web Push for direct and group messages, including while signed out or when the browser is closed.
- Exact phone-number discovery for verified users who opt in, with E.164 normalization and deduplicated direct conversations.
- SMS verification uses Twilio Verify when configured; without provider credentials, phone discovery remains disabled rather than treating numbers as verified.
- Text, photo, and video statuses with privacy choices and 24-hour expiry.
- Full-screen responsive WhatsApp-inspired workspace with an icon rail, chat list, conversation view, and theme preferences.
- Signed, authenticated Cloudinary uploads and private attachment/status-media access checks.
- Record and send in-chat voice notes with inline audio playback.
- Direct one-to-one voice/video calls using WebRTC, with permission-aware setup, in-call microphone/camera controls, and Socket.IO signaling.
- Socket.IO presence, typing, delivery/read updates, and conversation events.
- Installable PWA support with a service-worker offline page and cached static assets; private chat responses are never cached.
- A retained copy of the original static HTML/CSS prototype and assets.

Background Web Push requires notification permission, an opted-in device subscription, and the VAPID keys configured on the web server. The subscription remains associated with the account after sign-out; notification text is generic for privacy. Offline mode provides a safe fallback page and cached static assets, while sending and syncing messages still requires an internet connection. Complete workspace UI for all message-management API actions is also not implemented. Calls require an active realtime service and browser media permissions; the current client uses STUN without a configured TURN relay, so some networks may not connect.

## Product previews

These lightweight SVG previews show the current sign-in, signup, and chat experiences. The workspace preview is illustrative and contains no account or conversation data.

<table>
  <tr>
    <td align="center"><strong>Sign in</strong><br><img src="./docs/screenshots/login-preview.svg" alt="Connectify sign-in screen preview" width="100%"></td>
    <td align="center"><strong>Create an account</strong><br><img src="./docs/screenshots/signup-preview.svg" alt="Connectify signup screen preview" width="72%"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><strong>Chat workspace, voice notes, and call controls</strong><br><img src="./docs/screenshots/chat-preview.svg" alt="Connectify chat workspace preview with voice note and call controls" width="100%"></td>
  </tr>
</table>

## Main user flows

1. **Create an account:** register with full name, username, email, and password; phone verification is optional.
2. **Find people:** search by name or username, or use an exact email match, then open a direct chat.
3. **Chat:** send messages and supported attachments; messages persist in PostgreSQL, while Socket.IO keeps connected conversation views up to date.
4. **Send a voice note:** allow microphone access, record and stop, then send the queued audio attachment. Members of that conversation can play it inline.
5. **Start a call:** use the phone or video icon in a direct chat. The realtime service relays call signaling; browsers exchange audio/video directly using WebRTC.
6. **Share a status:** post text, a photo, or a video with an optional caption and audience setting. Statuses expire after 24 hours.
7. **Install the PWA:** use the browser's install control when available; the app includes a manifest and an offline fallback page.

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
8. Voice notes are recorded in the browser, uploaded as authenticated audio attachments, then played inline by conversation members through the authorized attachment route.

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
├── docs/
│   ├── architecture.svg     # System architecture diagram
│   └── screenshots/         # README product-preview illustrations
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

### Useful commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Next.js development server |
| `npm run realtime:dev` | Start the Socket.IO service locally |
| `npm run typecheck` | Run the TypeScript compiler without emitting files |
| `npm test` | Run the Vitest suite |
| `npm run lint` | Run ESLint |
| `npm run build` | Create the production web build |
| `npm run db:generate` | Generate a Drizzle migration; review the SQL before applying |
| `npm run db:migrate` | Apply reviewed migrations to the configured database |

## Environment variables

Set production values through the hosting provider's environment settings. Keep secrets server-side; only the explicitly listed `NEXT_PUBLIC_*` configuration values are intended for the browser bundle.

| Variable | Required for | Description |
|---|---|---|
| `DATABASE_URL` | Database-backed web routes and realtime | Neon PostgreSQL connection string |
| `AUTH_SECRET` | Web authentication and rate limiting | Random private secret, at least 32 characters |
| `APP_ORIGIN` | Production security checks and realtime | Canonical deployed application origin, e.g. `https://your-app.example` |
| `REALTIME_SERVER_URL` | Server-to-server event publishing | Private/internal base URL of the realtime service |
| `REALTIME_SERVER_SECRET` | Web/realtime communication | Shared private bearer secret; never expose to browser code |
| `REALTIME_AUTH_SECRET` | Optional web/realtime authentication | Private signing secret for short-lived Socket.IO tokens; if set, use the same value in both services. Otherwise the services fall back to `AUTH_SECRET`. |
| `NEXT_PUBLIC_REALTIME_URL` | Browser realtime connection | Public HTTPS/WSS Socket.IO URL |
| `REALTIME_PORT` | Realtime service | Listen port; defaults to `3001` |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID` | Google sign-in | Firebase web app configuration; authorize the deployed domain |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` | Optional phone verification | Server-side Twilio Verify credentials |
| `CLOUDINARY_CLOUD_NAME` | Upload/download features | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Upload/download features | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Upload/download features | Cloudinary API secret; server-side only |
| `SMTP_URL` | Password-reset email | SMTP transport connection URL |
| `MAIL_FROM` | Password-reset email | Verified sender address |
| `WEB_PUSH_VAPID_PUBLIC_KEY` | Background Web Push | Public VAPID key used when a device subscribes |
| `WEB_PUSH_VAPID_PRIVATE_KEY` | Background Web Push | Private VAPID key; store only in the web host's secret manager |
| `WEB_PUSH_SUBJECT` | Background Web Push | Contact URL or mailto address for the push service |

Voice notes, images, files, and photo/video status uploads use Cloudinary. The production web app and realtime service must share the same `DATABASE_URL`, `REALTIME_AUTH_SECRET`, and `REALTIME_SERVER_SECRET` where indicated. `NEXT_PUBLIC_*` values are included in browser-side code; never place private credentials in those variables.

## Database and migrations

The Drizzle schema currently describes a PostgreSQL schema named `connectify` and includes users, profiles, settings, sessions, conversations, membership, messages, receipts, attachments, groups, contacts, blocks, reports, notifications, push subscriptions, and statuses.

The initial schema migration is applied to the production Neon database. The phone-discovery migration is additive: it adds nullable phone metadata, an empty-allowing unique E.164 index, and an opt-in privacy flag; existing phone records are not backfilled or treated as verified.

Migration `0003_daffy_cyclops` adds the push-subscription table for opted-in devices. Review and apply this additive migration before enabling background notifications in production.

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

The internal `/internal/broadcast` endpoint uses `REALTIME_SERVER_SECRET`. Keep it private and do not expose this secret to browsers or logs. `/health` on the realtime service is a liveness check, not a database-readiness check. Voice-note audio itself is sent as a normal authenticated message attachment.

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

Deploy the Next.js web application to Vercel or another compatible host. Configure the web environment variables in the hosting dashboard, including the Neon connection string, `AUTH_SECRET`, `REALTIME_AUTH_SECRET`, `REALTIME_SERVER_SECRET`, and `APP_ORIGIN`.

The Socket.IO service is a separate persistent Node.js application. Configure its `DATABASE_URL`, `REALTIME_AUTH_SECRET`, and `REALTIME_SERVER_SECRET` to match the web app; then set the server-side `REALTIME_SERVER_URL` and browser-facing `NEXT_PUBLIC_REALTIME_URL` for the web app. Vercel serverless functions should not be used as the persistent Socket.IO host.

Set Cloudinary and SMTP variables when enabling uploads and password reset. Configure the final deployed app origin and HTTPS/WSS URLs before production use. Review migration SQL before changing any database.

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the full environment-variable and hosting checklist.

## Verification and known limitations

- `npm run typecheck` passes.
- `npm run lint` completes with non-blocking warnings, primarily for image optimization and navigation.
- The production Vercel deployment completed successfully. The application includes the status-media and authorized audio-attachment routes.
- `npm test` currently passes 12 unit tests for phone normalization and registration validation. Database-backed integration tests need an isolated test database.
- Cloudinary credentials are required for photo/video statuses and file uploads. SMTP and Twilio Verify are optional integrations. Calls also require a healthy persistent realtime service and user-granted microphone/camera access. Production media and calls should be tested using two signed-in accounts before relying on them.
- Firebase Google sign-in requires enabling the Google provider and adding the deployed domain to Firebase Authentication's authorized domains.
- The current WebRTC configuration uses STUN only; configure TURN credentials for more reliable calls across restrictive NAT/firewall networks.
- Web Push after the browser is closed and some message-management UI actions remain incomplete.

## Further documentation

- [Architecture](./ARCHITECTURE.md)
- [Database schema and migration safety](./DATABASE_SCHEMA.md)
- [API documentation](./API_DOCUMENTATION.md)
- [Socket.IO events](./SOCKET_EVENTS.md)
- [Security notes](./SECURITY.md)
- [Deployment checklist](./DEPLOYMENT.md)
- [Current project report](./FINAL_PROJECT_REPORT.md)
