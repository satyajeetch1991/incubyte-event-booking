# Event Ticket Booking System

A full-stack ticket booking kata for the Incubyte Software Craftsperson Apprentice assessment. The initial milestone establishes the TypeScript workspaces and their build tooling. Booking behavior and user-facing pages are scheduled for later TDD slices.

## Local setup

Use Node.js 22.13.1 and npm 10.9.2. From the repository root, run:

```sh
npm ci
npm run check
```

The check runs TypeScript in both workspaces, ESLint, Prettier, the backend compiler, and the Vite production build. Use `npm run dev -w @booking/frontend` to serve the frontend scaffold. The API and user-facing pages are scheduled for later slices.

## Database setup and verification

Set `DATABASE_URL` in your shell to an existing PostgreSQL development database using the format in `.env.example`. The migration command creates the tables, constraints and indexes. It requires a database role with schema creation privileges.

```sh
npm run db:validate -w @booking/backend
npm run db:migrate -w @booking/backend
npm run test:db -w @booking/backend
```

The test command starts a disposable PostgreSQL server on loopback port 55432, applies migrations, checks for Prisma schema drift and runs Jest against the database. Set `TEST_POSTGRES_PORT` if that port is occupied. To use a separately provisioned test database, set `TEST_DATABASE_URL` to a dedicated database whose name ends in `_test`. CI uses this option with its PostgreSQL service. Each specification rolls back its own fixture transaction.

| Table    | Responsibility              | Database guarantees                                                                                                                 |
| -------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Users    | Identity and role           | UUID primary key, unique lowercase trimmed email, default USER role                                                                 |
| Events   | Catalog and inventory       | Unique uppercase trimmed code, exact decimal price, available seats bounded by capacity                                             |
| Bookings | Ownership and price history | Restrictive event and user foreign keys, positive integer quantity, snapshot unit price and exact total, confirmed/cancelled status |

The upcoming-event and category indexes support date-ordered discovery. The booking indexes support per-user history and lookups by event. Timestamps represent instants. PostgreSQL checks individual rows. The later booking engine must change inventory and booking records together in one transaction.

The lockfile pins the local test server launcher, whose npm release carries a beta tag. It starts the PostgreSQL 19.0 server binary. CI uses PostgreSQL 18 directly. Root npm overrides pin patched versions of Effect, glob, and minimatch used by development tooling. Recheck those overrides when upgrading Prisma or Jest.

## Structure

- `apps/backend` houses the Node.js API workspace.
- `apps/frontend` houses the browser workspace.
- `.env.example` lists proposed local configuration with placeholders. Supply backend secrets only to the API environment.
- `prompts/` holds the assessment conversation archive and its collection status.

## My AI Usage

For the database phase, Codex wrote and ran direct SQL specifications against an empty PostgreSQL database before creating the Prisma model and migration. The SQL migration includes the row checks that Prisma's model syntax cannot express.

The owner supplied the project brief, required genuine Red–Green–Refactor, and approved the Phase 0 architecture. OpenAI Codex in VS Code read the assessment, proposed the schema and concurrency strategy, and prepared the initial workspace tooling. Setup verification is separate from application tests. Future entries will identify decisions, corrections, validation, and the owner's own reflection as they occur.
