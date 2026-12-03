# Deployment

## Prerequisites

- Node.js 20.9+ (the development environment used Node 24)
- Neon PostgreSQL connection string
- SMTP connection and sender address for password reset
- Optional Twilio Verify service for phone-number verification and discovery
- Cloudinary account configured for authenticated assets
- A persistent Node.js host for the Socket.IO process

## Web application

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and provide real values through a secret manager.
3. Inspect the existing database schema; review every generated migration before applying it.
4. Apply migrations with the existing Drizzle setup after confirming they preserve existing data.
5. Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.
6. Deploy the Next.js app to the selected host and configure all server-only credentials. Configure `NEXT_PUBLIC_REALTIME_URL` as a public HTTPS/WSS Socket.IO URL.
7. For Google sign-in, enable the Google provider in Firebase Authentication and add the deployed app domain to Firebase's authorized domains. Set the `NEXT_PUBLIC_FIREBASE_*` variables below and redeploy.
8. For phone OTP, configure all three `TWILIO_*` variables. Without them, accounts can register with an unverified number, but phone lookup and discovery stay disabled until a number is verified.

## Realtime service

The Socket.IO service is hosted separately from Vercel because serverless functions do not provide a persistent WebSocket process. The current service is `https://connectify-realtime.onrender.com`, configured from `render.yaml` on Render's free plan. Free instances may spin down while idle.

Set the Neon `DATABASE_URL` directly in the Render service's environment settings. The service also requires `APP_ORIGIN=https://connectify-ui-mu.vercel.app`, `REALTIME_SERVER_SECRET`, `REALTIME_AUTH_SECRET`, and `REALTIME_PORT=10000`. The two realtime secrets are separate from the app's `AUTH_SECRET` and must match between Render and Vercel. Vercel's realtime URLs and shared secrets are configured for this service.

The Render service will not become healthy until its Neon `DATABASE_URL` has been added. Expose only the Socket.IO port and `/health` endpoint as required; protect `/internal/broadcast` with network policy in addition to its bearer secret.

## Environment variables

| Variable | Consumer | Purpose |
|---|---|---|
| `DATABASE_URL` | Web and realtime | Neon PostgreSQL |
| `AUTH_SECRET` | Web | Session signing and keyed rate-limit hashes; at least 32 characters |
| `APP_ORIGIN` | Web and realtime | Canonical app origin / CORS allow-list |
| `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID` | Browser and web | Firebase app config for Google sign-in; the server verifies Firebase ID tokens against the configured project |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` | Web | Optional Twilio Verify credentials for sending and checking phone OTPs; keep these server-only |
| `REALTIME_SERVER_URL` | Web | Internal URL for event publishing |
| `REALTIME_SERVER_SECRET` | Web and realtime | Private inter-service bearer secret |
| `REALTIME_AUTH_SECRET` | Web and realtime | Private realtime token-signing secret |
| `NEXT_PUBLIC_REALTIME_URL` | Browser bundle | Public Socket.IO URL |
| `REALTIME_PORT` | Realtime | Listen port (default 3001) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Web | Private file storage |
| `SMTP_URL`, `MAIL_FROM` | Web | Password-reset email |

The web app is deployed on Vercel and its Neon connection has passed the health check. Firebase Google sign-in requires enabling the Google provider and authorizing the deployed domain. Phone discovery requires Twilio Verify configuration and per-account phone verification. Cloudinary and SMTP still need production credentials. The Render realtime service is provisioned, but needs its Neon `DATABASE_URL` before it is healthy.
