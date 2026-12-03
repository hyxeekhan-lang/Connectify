# Architecture

## Current design

- **Web application:** Next.js App Router with React and TypeScript. Server-rendered page entry points call authenticated server helpers; interactive workspace behavior lives in client components.
- **Database:** Neon PostgreSQL through `@neondatabase/serverless` and Drizzle ORM. Application objects are scoped to the `connectify` PostgreSQL schema.
- **Authentication:** random opaque session tokens are stored as SHA-256 hashes in `connectify.user_sessions`; browser cookies are HTTP-only, SameSite=Lax, and Secure in production. Passwords use bcrypt.
- **Realtime:** a standalone Node.js Socket.IO service runs as a persistent process. It validates short-lived JWTs and checks that the associated session remains active. Events are emitted only to current conversation members.
- **Attachments:** the web app signs restricted Cloudinary upload parameters. Files use authenticated delivery and an application download route checks conversation membership before creating a short-lived URL.

## Request flow

1. The browser sends same-origin requests to Next.js API routes with its session cookie.
2. The route authenticates the user, validates input, authorizes membership, and performs database work.
3. Message changes are persisted before the web process attempts to publish a realtime event.
4. The realtime process rechecks conversation membership and emits to active member user rooms.
5. The client treats REST responses as canonical; realtime events update open views and reload chat summaries.

## Operational boundary

The Next.js app and Socket.IO service are separate deployables. Configure `REALTIME_SERVER_URL` for server-to-server publishing and `NEXT_PUBLIC_REALTIME_URL` for browser connections. They may point to different internal/public URLs. The realtime service needs the same `DATABASE_URL` and `AUTH_SECRET` as the web app, plus the shared `REALTIME_SERVER_SECRET`.

The Drizzle schema is provisional until it is compared against a safe export of the existing database. Do not apply a migration to production based on this code alone.

## Known gaps

- No automated test files or integration tests are present. Typecheck and lint have been run; the production build and unauthenticated page smoke check succeeded from an E-drive validation copy.
- No production database, SMTP, Cloudinary, or persistent realtime service has been configured.
- Status media, voice/video calls, push notifications, and complete UI coverage for all message actions are not implemented.
