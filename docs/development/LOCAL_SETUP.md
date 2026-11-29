# Local setup

## Prerequisites

- Windows, macOS, or Linux with Git.
- Node.js 24.13.0 LTS (the project runtime pin is authoritative); pnpm 12.23.0 through Corepack.
- Docker Desktop / Docker Engine with Compose v2 for the container path, or a local PostgreSQL matching the documented schema.

## Verified local workflow

## Intended workflow

1. Copy `.env.example` to `.env`; set a unique `SESSION_SECRET` of at least 32 random bytes. Keep `.env` local.
2. Run package-manager commands through the repository pin, for example `corepack pnpm@12.23.0 install --frozen-lockfile`.
3. Start PostgreSQL with `docker compose up -d db`; it binds only to loopback on port 5432.
4. Apply schema migrations with `corepack pnpm@12.23.0 db:migrate`.
5. Start API and web development servers with `corepack pnpm@12.23.0 dev`. The API is at `http://localhost:3000`, and Vite serves the web app at `http://localhost:5173`.
6. Run checks with `corepack pnpm@12.23.0 typecheck`, `corepack pnpm@12.23.0 build`, and `corepack pnpm@12.23.0 test`.
7. To seed a local demo account, set `DEMO_PASSWORD` (at least 12 characters) and run `corepack pnpm@12.23.0 db:seed`. The script prints the demo email and requires that password; do not use demo credentials outside a local environment.

`corepack pnpm@12.23.0 docker:up` builds and starts the full Compose stack. Database data and uploaded maps use named Docker volumes; `docker compose down` preserves them, while `docker compose down -v` deletes them.

The CI database image is pinned by digest to PostgreSQL 16.15, an available supported line. The local app and CI use the same database image.

`corepack pnpm@12.23.0 db:backup [name]` creates a no-overwrite PostgreSQL custom dump and media copy under `.backups`, then writes and verifies a SHA-256 manifest. `corepack pnpm@12.23.0 db:backup:verify <name>` verifies an existing backup. Install PostgreSQL client tools matching the server, or use the loopback Docker Compose fallback. Stop writes and drain the API before creating the backup; these commands do not stop application services. Production requires operator-managed secrets, HTTPS, scheduled backup retention, and deployment-specific quiescence and restore procedures.

## Drizzle migration baseline

Drizzle Kit 0.31.11 can generate a PostgreSQL snapshot with `generateDrizzleJson` from `drizzle-kit/api`. The tracked `0022_snapshot.json` describes the managed TypeScript schema after SQL migrations through `0022_scene_geometry`. Its parent is the previous tracked snapshot, `0019_snapshot.json`. The journal remains the history of SQL to apply. The baseline adds no journal entry or SQL.

`rest_operation_receipts` is SQL-managed. Its table, constraints and `NULLS NOT DISTINCT` unique index are defined by `0021_rest_operation_receipts.sql`. Keep it outside the ORM snapshot. Apply changes to it through a reviewed SQL migration and verify them on disposable PostgreSQL. Use snapshot-based `drizzle-kit generate` for managed tables. Avoid schema-wide `push` or adopting an unfiltered introspected schema, since it includes objects outside the managed snapshot.

Before adding a migration on a new base, run generation with the unchanged TypeScript schema in a copy of the migration folder. Expect no generated SQL. Review the actual migration against the latest journal and snapshot, then test a clean database and an upgrade with data. Preserve the names, order and contents of applied SQL files.
