# Database Schema

## Safety status

The application defines a provisional Drizzle schema under PostgreSQL schema `connectify`. The existing Neon database was not inspected, no migration was generated, and no database command was run. Review the real database schema and migration history before generating or applying any change.

## Defined tables

The current Drizzle models cover:

- Accounts and preferences: `users`, `user_profiles`, `user_settings`, `user_sessions`
- Authentication support: `auth_attempts`, `password_reset_tokens`
- Conversations: `conversations`, `conversation_members`, `conversation_settings`, `contacts`
- Messages: `messages`, `message_receipts`, `hidden_messages`, `starred_messages`, `attachments`, `reactions`
- Safety and activity: `blocked_users`, `reports`, `notifications`, `statuses`, `status_views`

Relationships and constraints are declared in `src/lib/db/schema.ts`. The schema uses UUID identifiers, foreign keys, unique indexes, enums, and timestamps. Messages store nullable text so deletion-for-everyone can preserve a tombstone; attachments are stored as authenticated Cloudinary asset identifiers.

## Migration workflow

1. Obtain a read-only schema export from the existing Neon environment, or use an isolated non-production database.
2. Compare existing tables, constraints, indexes, extensions, and data before changing `drizzle.config.ts` or the proposed schema.
3. Generate SQL with `npm run db:generate` only after dependencies are installed and the schema has been reviewed.
4. Review the generated SQL for destructive operations and name/schema collisions.
5. Apply only to an approved non-production database first; production migration requires explicit approval and a recovery plan.

`npm run db:migrate` exists but has not been run. Never use it against an unknown or production database without that review.
