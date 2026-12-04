# Architecture and Feature Flows

![Connectify architecture diagram](./docs/architecture.svg)

## Components

- **Browser:** Next.js client workspace, HTTP-only session cookie, WebSocket signaling client, and WebRTC peer connection.
- **Vercel web app:** Next.js App Router pages and API routes. It authenticates users, validates requests, enforces access rules, and coordinates database, storage, and realtime operations.
- **Neon PostgreSQL:** durable accounts, sessions, conversations, messages, settings, and status metadata, accessed through Drizzle ORM.
- **Render realtime service:** persistent Socket.IO process. It verifies short-lived realtime tokens and active sessions, checks conversation membership, and relays authorized events.
- **Cloudinary:** authenticated private storage for attachments, profile images, and status photos/videos.

The web app and realtime service are separate deployables. Vercel hosts the web app; the persistent Socket.IO process runs on a Node.js host such as Render.

## Voice-note flow

1. The chat composer requests microphone access and records audio with the browser's `MediaRecorder`.
2. Stopping the recording creates a supported WebM, M4A, or Ogg audio file. The existing signed-upload flow stores it as an authenticated Cloudinary asset.
3. The sender attaches the verified asset to a normal persisted message through the chat API.
4. Conversation members can play the note using an inline audio player; the attachment route checks conversation membership and issues a short-lived URL without forcing a download.

## Sign-in and request flow

1. The browser sends same-origin REST requests with its HTTP-only session cookie.
2. The Next.js route authenticates the session, validates input, checks permissions, and uses Drizzle to read or write Neon.
3. For realtime events, the browser requests a short-lived token from `/api/realtime-token` and connects to the configured Socket.IO service.
4. The service validates the token and active session. It rechecks conversation membership for joins and events before sending data to authorized user rooms.
5. REST/database responses remain canonical for persisted data; realtime events update open views and presence.

## Photo/video status flow

1. The user selects one supported photo or video (up to 25 MiB), optionally adds a caption, and chooses status visibility.
2. The browser requests a restricted authenticated upload signature from `/api/uploads/signature`, then uploads directly to Cloudinary.
3. `POST /api/status` verifies the Cloudinary asset owner, file type, and size before storing a status row with its type, private storage key, visibility, and 24-hour expiry.
4. `GET /api/status` returns visible status metadata and an application-owned media route, not a Cloudinary storage key.
5. When a viewer loads media, `/api/status/{statusId}/media` checks authentication, expiry, visibility, and block relationships. It then redirects to a short-lived private Cloudinary URL.
6. Deleting a status removes its database row. The private media route no longer grants access to it.

## Voice/video call flow

1. A user starts a voice or video call from a direct conversation. The browser checks that the realtime socket is connected and requests microphone (and, for video, camera) access.
2. The caller creates a WebRTC peer connection and sends a `call:offer` over Socket.IO. The realtime service checks membership and the recipient's incoming-call setting.
3. The recipient accepts, grants the required media permissions, installs the offer, and sends a `call:answer`.
4. Both browsers exchange ICE candidates over `call:ice`. The client queues candidates received before the remote session description is installed.
5. Once negotiated, audio/video flows directly between the browsers. The realtime service carries signaling, not the media stream. `call:end` closes the peer connection and releases local media tracks.

Calls are one-to-one; group calls are not implemented. The client currently uses a public STUN server without TURN credentials, so some networks behind restrictive NAT/firewalls may not establish a connection. HTTPS and browser media permissions are required.

## Security boundaries

- Passwords are bcrypt-hashed; session cookies are HTTP-only and session tokens are stored hashed.
- Mutating browser requests use same-origin checks, and server routes re-authorize the requested resource.
- Status privacy is enforced on both the status list and media redirect route. A previously obtained short-lived media URL can remain usable until it expires.
- Cloudinary uploads use signed, authenticated assets and are checked against the current user's ownership before status creation.
- Socket.IO events are authorized against current membership; `REALTIME_SERVER_SECRET` is private to the web/realtime service boundary.

## Operations and verification

Production web URL: [https://connectify-ui-mu.vercel.app](https://connectify-ui-mu.vercel.app). Configure Cloudinary credentials for uploads and a healthy persistent realtime service for live events and calls. Type-check, the 12 current unit tests, and the production build pass; lint completes with existing non-blocking warnings. End-to-end media and calls still need testing with configured providers and two signed-in accounts.
