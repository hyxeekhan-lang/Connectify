# Database Schema

## Safety status

The application defines its Drizzle schema under PostgreSQL schema `connectify`. The initial migration was reviewed and applied to Neon only after a read-only check confirmed that the target schema had no existing relations or custom types and no Drizzle migration journal. It created three enums and 21 tables, indexes, and foreign keys. A follow-up additive migration adds canonical E.164 numbers, country codes, verification timestamps, and opt-in phone discovery; it does not rewrite existing account data.

## Defined tables

The current Drizzle models cover:

- Accounts and preferences: `users`, `user_profiles`, `user_settings`, `user_sessions`
- Authentication support: `auth_attempts`, `password_reset_tokens`
- Conversations: `conversations`, `conversation_members`, `conversation_settings`, `contacts`
- Messages: `messages`, `message_receipts`, `hidden_messages`, `starred_messages`, `attachments`, `reactions`
- Safety and activity: `blocked_users`, `reports`, `notifications`, `statuses`, `status_views`

Relationships and constraints are declared in `src/lib/db/schema.ts`. The schema uses UUID identifiers, foreign keys, unique indexes, enums, and timestamps. Messages store nullable text so deletion-for-everyone can preserve a tombstone; attachments and photo/video statuses store authenticated Cloudinary asset identifiers, while status media type, audience, and expiry stay in PostgreSQL.

## Migration workflow

1. Obtain a read-only schema export from the existing Neon environment, or use an isolated non-production database.
2. Compare existing tables, constraints, indexes, extensions, and data before changing `drizzle.config.ts` or the proposed schema.
3. Generate SQL with `npm run db:generate` only after dependencies are installed and the schema has been reviewed.
4. Review the generated SQL for destructive operations and name/schema collisions. The current initial migration contains only schema/type/table/index/foreign-key creation statements.
5. Before applying to another database, confirm the target `connectify` schema has no existing objects or data.

The initial migration was applied with Drizzle's migrator, which records it in the Drizzle migration journal. Never apply it to another database without checking the target schema first.
