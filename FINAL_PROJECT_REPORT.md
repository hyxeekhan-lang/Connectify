# Connectify — Project Report

## Application

Connectify is a WhatsApp-inspired messaging PWA built with Next.js, React, TypeScript, PostgreSQL, Drizzle ORM, Socket.IO, WebRTC, and Cloudinary.

## Implemented

- Email/password registration and authentication, HTTP-only sessions, and password reset.
- Direct/group conversations, user search, profile/settings, privacy controls, and message actions.
- Realtime presence, typing, message receipts, and conversation events.
- Text, photo, and video statuses with optional captions, audience controls, view tracking, and 24-hour expiry.
- One-to-one voice/video calls with WebRTC signaling over Socket.IO.
- Signed authenticated Cloudinary uploads and private media access checks.
- Responsive WhatsApp-inspired workspace, installable PWA manifest, offline fallback, and service worker.

## Architecture and data flow

The browser uses same-origin REST APIs on Vercel for authenticated data changes. Next.js validates requests and authorizes access before Drizzle reads/writes Neon PostgreSQL. Cloudinary stores authenticated private media; status media is accessed through an application route that rechecks visibility, expiry, and block relationships.

A separate persistent Socket.IO service authenticates a short-lived token and checks current conversation membership before relaying realtime events. For calls, it relays WebRTC offers, answers, and ICE candidates only; media streams flow peer-to-peer between browsers. See [ARCHITECTURE.md](./ARCHITECTURE.md), [the architecture diagram](./docs/architecture.svg), and [SOCKET_EVENTS.md](./SOCKET_EVENTS.md).

## Deployment

The production web app is deployed at [https://connectify-ui-mu.vercel.app](https://connectify-ui-mu.vercel.app). The realtime service is a separate Render deployment and must be kept healthy independently.

Photo/video uploads require Cloudinary credentials. Calls require the realtime service, HTTPS, and browser microphone/camera permission. The current WebRTC configuration uses STUN without TURN, so restrictive networks can prevent calls. Group calls and push notifications are not implemented.

## Verification

- `npm run typecheck` passes.
- `npm test` passes 12 unit tests.
- `npm run build` completes successfully, including the status-media API route.
- Targeted ESLint reports no errors; existing non-blocking warnings remain.
- End-to-end media and calls still need testing with configured providers and two signed-in accounts.
