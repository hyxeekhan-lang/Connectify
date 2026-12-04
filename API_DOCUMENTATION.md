# API Overview

All API routes are in `src/app/api`. Authenticated routes use the HTTP-only session cookie. Mutating browser requests require a same-origin `Origin` header. JSON errors use `{ "error": "..." }`.

## Authentication

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create account and session |
| POST | `/api/auth/phone/send-otp` | Send a signup phone verification code when Twilio Verify is configured |
| POST | `/api/auth/login` | Authenticate by username/email |
| POST | `/api/auth/logout` | Revoke current session |
| GET | `/api/auth/me` | Return current account |
| POST | `/api/auth/forgot-password` | Request a reset email |
| POST | `/api/auth/reset-password` | Consume a one-time reset token |
| GET | `/api/realtime-token` | Issue a short-lived realtime token |
| GET | `/api/health` | Check application and database readiness |

## Chats and messages

| Method | Route | Purpose |
|---|---|---|
| GET, POST | `/api/chats` | List conversations; create or return a direct conversation (`POST { userId }`) |
| POST | `/api/chats/by-phone` | Re-check phone-discovery eligibility and open or create a direct conversation |
| GET, POST | `/api/chats/{conversationId}/messages` | Read paginated history; send text or verified attachments |
| PATCH | `/api/chats/{conversationId}/settings` | Update per-user conversation settings |
| PATCH, DELETE | `/api/messages/{messageId}` | Edit or delete a message |
| POST | `/api/messages/{messageId}/reactions` | Toggle a reaction |
| POST | `/api/messages/{messageId}/forward` | Forward a message |
| POST | `/api/messages/{messageId}/star` | Toggle a personal star |

Message history accepts optional `limit` (1–100) and `before` timestamp query parameters. Sending uses a client-generated UUID `clientId`, `body`, optional `replyToId`, and up to five attachment descriptors. The combined attachment limit is 25 MiB. Voice notes are recorded in the chat composer, uploaded as authenticated audio attachments, and played inline for conversation members.

## Users, groups, and statuses

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/users/search?q=...` | Search accounts visible to the caller |
| POST | `/api/users/search-by-phone` | Rate-limited exact lookup of verified users who enabled phone discovery |
| GET | `/api/users/{userId}/photo` | Privacy-checked profile photo |
| POST | `/api/groups` | Create a group with a name and optional member IDs |
| GET, PATCH | `/api/groups/{conversationId}/members` | List members; add/remove/promote/demote/leave |
| GET, POST, DELETE | `/api/status` | Read statuses, create text/photo/video status, or delete own status |
| POST | `/api/status/{statusId}/view` | Record a visible status view |
| GET | `/api/status/{statusId}/media` | Recheck visibility/expiry and redirect to a short-lived private media URL |

Create a status with `POST /api/status` using `{ "text": "optional caption", "visibility": "contacts", "media": { "publicId": "...", "fileName": "...", "mimeType": "image/jpeg", "sizeBytes": 12345 } }`. `media` is optional; a non-empty caption or media file is required. Photos and videos are limited to 25 MiB and must first be uploaded using the signed `/api/uploads/signature` flow. The server verifies Cloudinary ownership and actual file metadata before saving the status. Statuses expire after 24 hours.

The `GET /api/status` response includes `kind` (`text`, `image`, or `video`) and a same-origin `mediaUrl` when media is attached. The media route checks authentication, expiration, status visibility, and blocks on every request before issuing a short-lived Cloudinary redirect. It does not expose the Cloudinary storage key in the status list.

## Profile, settings, storage, and safety

| Method | Route | Purpose |
|---|---|---|
| GET, PUT | `/api/profile` | Read/update profile |
| POST | `/api/profile/phone/send-otp` | Send an SMS verification code to the signed-in user's saved number |
| POST | `/api/profile/phone/verify-otp` | Verify an OTP and enable phone-discovery eligibility |
| POST | `/api/profile/photo` | Verify and save a private profile photo |
| GET, PATCH | `/api/settings` | Read/update account and privacy settings |
| POST | `/api/uploads/signature` | Sign an authenticated Cloudinary upload |
| GET | `/api/attachments/{attachmentId}` | Authorize and redirect to a short-lived private download |
| GET, POST, DELETE | `/api/blocks` | List/add/remove blocks |
| POST | `/api/reports` | Submit a report |
| GET, PATCH | `/api/notifications` | List and mark notifications read |

### Browser message alerts

Users can grant browser notification permission from **Settings → Notifications**. While an authenticated Connectify tab remains open, incoming messages can show a browser alert when the tab is backgrounded, unfocused, or a different conversation is selected. Alerts respect the user's notification, direct-message, and group-message preferences. No message preview is exposed in the browser alert. Web Push for a closed tab/browser is not implemented.

Voice/video call signaling is handled by the Socket.IO events documented in [SOCKET_EVENTS.md](./SOCKET_EVENTS.md); call audio/video is WebRTC peer-to-peer rather than an API upload. Start either call type from the direct-chat header or contact details. The browser requests microphone access when a call starts or is accepted, and camera access for video calls. In-call controls can mute the microphone and turn the camera off. Calls require HTTPS outside localhost and a healthy realtime service; the current client uses STUN only, so restrictive networks may also require a TURN relay.

Realtime delivery is best-effort: message writes remain persisted when the Socket.IO service is unavailable. The API response includes a `realtime` result for message sends.

## Final QA checklist

QA run: 2026-12-04. **1/14 product checks verified** in production. A checked item means the behavior itself was exercised; a successful build or unit test is not counted as an end-to-end pass. The remaining items need a dedicated test account/provider setup or two signed-in users.

| # | Check | Status | How to verify |
|---:|---|---|---|
| 1 | Create a new account | Manual | Register a new email/password account and confirm it opens an authenticated session. |
| 2 | Login with correct credentials | Manual | Sign out, then log in with the new account credentials. |
| 3 | Reject an incorrect password | Manual | Attempt login with a wrong password and confirm access is denied without revealing account details. |
| 4 | Google authentication works | Manual | Complete Google sign-in using an authorized Firebase test account and production domain. |
| 5 | Forgot password sends an email | Manual | Request a reset for a test inbox and verify receipt and successful one-time reset. |
| 6 | Logout and session expiry | Manual | Log out, verify protected pages redirect/deny access, then repeat after session expiry. |
| 7 | Search users | Manual | Search for a second test user by name, username, and email; confirm results can start a direct chat. |
| 8 | Send and receive messages instantly | Manual | Keep two accounts online and send a message in each direction without refreshing. |
| 9 | Message history persists after refresh | Manual | Refresh both clients and confirm saved messages and receipts reload. |
| 10 | Online/offline status updates | Manual | Connect and disconnect a second account and observe presence updates in the first. |
| 11 | Group chat works | Manual | Create a group with test accounts, exchange messages, and verify membership controls. |
| 12 | Mobile layout works | Manual | Check chat, navigation, contact details, and composer at narrow mobile viewport sizes. |
| 13 | Image sharing works | Manual | Configure Cloudinary, upload an image in a chat, and confirm authorized recipients can view it. |
| 14 | Protected routes reject unauthorized users | Pass | Production GET requests to `/api/auth/me`, `/api/chats`, `/api/status`, and `/api/users/search` without a session each returned HTTP 401. |

### Automated and service checks

- `npm run typecheck`: passed.
- `npm test`: passed, 12 tests across 3 files.
- `npm run build`: passed; status-media route included in the production route manifest.
- Targeted ESLint: no errors; existing non-blocking warnings remain.
- Production `/api/health`: HTTP 200.
- Realtime service `/health`: HTTP 200.

These checks do not verify account creation, email delivery, Google provider configuration, realtime message exchange between real accounts, mobile rendering, or Cloudinary uploads. Do not mark the remaining checklist items complete until those manual flows are exercised. For voice/video and photo/video statuses, also test with two signed-in accounts and configured Cloudinary/realtime services; calls may need TURN for restrictive networks.
