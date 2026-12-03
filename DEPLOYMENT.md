# Deployment

## Prerequisites

- Node.js 20.9+ (the development environment used Node 24)
- Neon PostgreSQL connection string
- SMTP connection and sender address for password reset
- Cloudinary account configured for authenticated assets
- A persistent Node.js host for the Socket.IO process

## Web application

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and provide real values through a secret manager.
3. Inspect the existing database schema; do not apply the provisional Drizzle schema blindly.
4. After schema review, generate and review a migration against an isolated database.
5. Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.
6. Deploy the Next.js app to the selected host and configure all server-only credentials. Configure `NEXT_PUBLIC_REALTIME_URL` as a public HTTPS/WSS Socket.IO URL.
7. For Google sign-in, enable the Google provider in Firebase Authentication and add the deployed app domain to Firebase's authorized domains. Set the `NEXT_PUBLIC_FIREBASE_*` variables below and redeploy.

## Realtime service

Deploy `realtime/server.ts` as a separate persistent Node.js service. Set `DATABASE_URL`, `AUTH_SECRET`, `APP_ORIGIN`, `REALTIME_SERVER_SECRET`, and `REALTIME_PORT`. Configure the web app's `REALTIME_SERVER_URL` to reach its internal broadcast endpoint and use the same secret. Expose only the Socket.IO port and `/health` endpoint as required; protect `/internal/broadcast` with network policy in addition to its bearer secret.

## Environment variables

| Variable | Consumer | Purpose |
|---|---|---|
| `DATABASE_URL` | Web and realtime | Neon PostgreSQL |
| `AUTH_SECRET` | Web and realtime | JWT signing and keyed rate-limit hashes; at least 32 characters |
| `APP_ORIGIN` | Web and realtime | Canonical app origin / CORS allow-list |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID` | Browser and web | Firebase app config for Google sign-in; the server verifies Firebase ID tokens against the configured project |
| `REALTIME_SERVER_URL` | Web | Internal URL for event publishing |
| `REALTIME_SERVER_SECRET` | Web and realtime | Private inter-service bearer secret |
| `NEXT_PUBLIC_REALTIME_URL` | Browser bundle | Public Socket.IO URL |
| `REALTIME_PORT` | Realtime | Listen port (default 3001) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Web | Private file storage |
| `SMTP_URL`, `MAIL_FROM` | Web | Password-reset email |

No values in `.env.example` are production credentials. The web app is deployed on Vercel and its Neon connection has passed the health check. Production database migrations have not been applied, and Firebase Google sign-in still requires enabling the Google provider and authorizing the deployed domain. Cloudinary, SMTP, and the separate realtime service are not configured.
