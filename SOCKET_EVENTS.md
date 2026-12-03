# Realtime Events

## Connection

The browser obtains a short-lived token from `GET /api/realtime-token` and connects to the configured Socket.IO URL with `{ auth: { token } }`. The service validates the JWT and confirms that its session exists and has not expired. Conversation membership is checked again for every join and before message persistence.

## Client to server

| Event | Payload | Behavior |
|---|---|---|
| `conversation:join` | `{ conversationId }` | Authorize membership and mark pending receipts delivered |
| `message:send` | `{ conversationId, clientId, body }` | Persist and broadcast a text message |
| `typing:start` / `typing:stop` | `{ conversationId }` | Broadcast a short-lived typing indicator to other members |
| `message:read` | `{ conversationId }` | Mark pending messages read, respecting read-receipt preferences |

The workspace currently sends messages through REST; the socket text-send event remains available for clients that use it. Attachments are sent through the REST route.

## Server to client

`presence:update`, `message:new`, `message:edited`, `message:deleted`, `message:delivered`, `message:read`, `reaction:update`, `message:starred`, `conversation:settings`, `notification:new`, `status:new`, `typing:start`, and `typing:stop`.

The workspace currently consumes message, typing, receipt, and conversation-settings events. Features without a corresponding UI are not claimed as functional.

## Internal publish endpoint

The web app posts `{ conversationId, event, payload }` to `/internal/broadcast` using the bearer `REALTIME_SERVER_SECRET`. The endpoint accepts a bounded body, validates its event shape, requires at least one active conversation member, then emits to current user rooms. Do not expose this shared secret to browsers or public logs.

`GET /health` is a liveness check only; it does not confirm database connectivity.
