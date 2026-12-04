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
| `call:offer` | `{ conversationId, callId, kind, sdp }` | Start a direct voice/video call; acknowledges whether an eligible recipient session received the offer |
| `call:answer` | `{ conversationId, callId, kind, sdp }` | Return the callee's WebRTC session description |
| `call:ice` | `{ conversationId, callId, kind, candidate }` | Relay an ICE candidate for the current call |
| `call:end` | `{ conversationId, callId, kind }` | End or decline the current call |

The workspace currently sends messages through REST; the socket text-send event remains available for clients that use it. Attachments are sent through the REST route.

## Server to client

`presence:update`, `message:new`, `message:edited`, `message:deleted`, `message:delivered`, `message:read`, `reaction:update`, `message:starred`, `conversation:settings`, `notification:new`, `status:new`, `typing:start`, `typing:stop`, and the call signaling events `call:offer`, `call:answer`, `call:ice`, and `call:end`.

Call events are accepted only from authenticated conversation members; the recipient does not need to have the conversation open. Incoming-call preferences are checked before offers are delivered, and the caller receives an explicit failure if no eligible recipient session is online. The client buffers ICE candidates until the remote description is installed.

Calls currently support direct conversations only. WebRTC audio/video flows between the two browsers; Socket.IO transports signaling only. The client is configured with STUN but no TURN relay, so some NAT/firewall combinations can prevent connection. The workspace consumes message, typing, receipt, conversation-settings, and call events.

## Internal publish endpoint

The web app posts `{ conversationId, event, payload }` to `/internal/broadcast` using the bearer `REALTIME_SERVER_SECRET`. The endpoint accepts a bounded body, validates its event shape, requires at least one active conversation member, then emits to current user rooms. Do not expose this shared secret to browsers or public logs.

`GET /health` is a liveness check only; it does not confirm database connectivity.
