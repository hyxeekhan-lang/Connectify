# Security Notes

## Implemented controls

- Bcrypt password hashes; opaque random session tokens stored only as SHA-256 hashes.
- HTTP-only, SameSite=Lax cookies; Secure cookies in production.
- Server-side session checks for protected APIs and the realtime service.
- Zod request validation, same-origin checks for mutation routes, and membership checks before chat/message access.
- Database-backed rate limits for registration, login, and password-reset requests.
- Short-lived, one-use password-reset tokens stored hashed; password reset revokes existing sessions.
- Authenticated Cloudinary assets and a download route that checks active conversation membership.
- Privacy-aware user search, profile photo access, status listing, and group-member profile fields.
- Security response headers in `next.config.ts`.

## Limitations and required review

- No security test suite, penetration test, or production deployment verification has been performed.
- Direct browser uploads validate provider metadata, extension, MIME declaration, owner context, and size after upload. The provider flow does not independently inspect file bytes in this application; configure provider-side upload limits and consider server-side content-signature inspection before production.
- Secrets are blank in `.env.example`; provide strong unique values through the deployment secret manager.
- The realtime shared secret and `AUTH_SECRET` must each be long, random, and private. Use HTTPS/WSS in deployed environments.
- Profile privacy settings and realtime behavior need integration tests against real database data, including block, contact, and read-receipt edge cases.

Do not treat this document as a security certification.
