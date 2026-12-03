# Connectify Phone Chat Report

## Architecture findings

- Next.js App Router web application with Neon PostgreSQL and Drizzle ORM.
- Existing password, session, profile, chat, attachment, status, privacy, and group features were preserved.
- Socket.IO realtime service is implemented as a separate Node.js process.
- Firebase is used for Google identity verification.
- Twilio Verify is optional for phone OTP verification.
- Cloudinary is used for authenticated profile/photo and attachment storage.

## Implemented changes

- Added international phone normalization and Pakistan (+92) as the default country.
- Added verified-phone discovery, exact phone lookup, privacy filtering, search rate limits, and direct-chat deduplication.
- Replaced direct New Chat name/username lookup with a country-aware phone search UI.
- Added incoming-call settings.
- Enabled browser WebRTC voice and video call controls for direct conversations.
- Calls use Socket.IO for offer, answer, ICE candidate, and end signaling with authenticated conversation membership checks.
- Added a public Google STUN server for basic NAT traversal. A TURN server is not included.
- Removed exposed Cloudinary credentials from `.env.example`.

## Database

- `0001_flat_tyrannus.sql` adds normalized phone fields and phone discovery privacy.
- `0002_add_incoming_calls.sql` adds `allow_incoming_calls` to `user_settings`.
- Existing production data is preserved; migrations use additive columns and do not truncate or reset tables.

## API endpoints

- `POST /api/auth/phone/send-otp`
- `POST /api/profile/phone/send-otp`
- `POST /api/profile/phone/verify-otp`
- `POST /api/users/search-by-phone`
- `POST /api/chats/by-phone`
- Existing chat, message, settings, realtime, and attachment APIs remain in use.

## Verification

- Production build: passed.
- Focused phone normalization tests: 5 passed.
- API and core phone modules: ESLint passed.
- Production health endpoint: passed.
- Neon `0001` phone columns: verified.
- `0002` call setting migration: applied and verified in production.

## Missing or external configuration

- Twilio Verify credentials are not configured in production, so OTP sending remains unavailable and unverified numbers cannot use discovery.
- Firebase production sign-in requires the Google provider and deployed domain to be authorized in Firebase.
- Realtime environment variables remain required on Vercel and the separate realtime service host.
- Cloudinary credentials must be supplied through Vercel secret environment variables. The previous credentials in `.env.example` must be rotated at Cloudinary.
- SMS verification and WebRTC calls require browser/device testing with real accounts.
- Render Socket.IO service is provisioned at `https://connectify-realtime.onrender.com` on the free plan. Vercel realtime URLs and shared service secret are configured, but Render still needs the Neon `DATABASE_URL` and the matching `AUTH_SECRET` entered directly in its dashboard before the service can start.
