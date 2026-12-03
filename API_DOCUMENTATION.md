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

Message history accepts optional `limit` (1–100) and `before` timestamp query parameters. Sending uses a client-generated UUID `clientId`, `body`, optional `replyToId`, and up to five attachment descriptors. The combined attachment limit is 25 MiB.

## Users, groups, and statuses

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/users/search?q=...` | Search accounts visible to the caller |
| POST | `/api/users/search-by-phone` | Rate-limited exact lookup of verified users who enabled phone discovery |
| GET | `/api/users/{userId}/photo` | Privacy-checked profile photo |
| POST | `/api/groups` | Create a group with a name and optional member IDs |
| GET, PATCH | `/api/groups/{conversationId}/members` | List members; add/remove/promote/demote/leave |
| GET, POST, DELETE | `/api/status` | Read, create text status, or delete own status |
| POST | `/api/status/{statusId}/view` | Record a visible status view |

Status posting currently supports text only; media status is not implemented.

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

Realtime delivery is best-effort: message writes remain persisted when the Socket.IO service is unavailable. The API response includes a `realtime` result for message sends.

## Validation status

The routes have not been exercised against a configured database or external provider. Route contracts and error behavior must be confirmed by integration tests after dependencies and test services are available.
