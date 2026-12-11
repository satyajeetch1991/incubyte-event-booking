# Event Ticket Booking System

A full-stack ticket booking kata for the Incubyte Software Craftsperson Apprentice assessment. The initial milestone establishes the TypeScript workspaces and their build tooling. Booking behavior and user-facing pages are scheduled for later TDD slices.

## Local setup

Use Node.js 22.13.1 and npm 10.9.2. From the repository root, run:

```sh
npm ci
npm run check
```

The check runs TypeScript in both workspaces, ESLint, Prettier, the backend compiler, and the Vite production build. Use `npm run dev -w @booking/frontend` to serve the frontend scaffold.

## Run the API

Set `DATABASE_URL`, a securely generated `JWT_SECRET` (at least 32 characters), and `CORS_ORIGIN` in the backend process environment. Use an exact origin such as `http://localhost:5173`. `PORT` defaults to 3000. Apply migrations, run `npm run build -w @booking/backend`, then `npm start -w @booking/backend`.

Public registration accepts `{name,email,password}` at `POST /api/auth/register` and returns 201. Login accepts `{email,password}` at `POST /api/auth/login` and returns 200. Both return `{data: {user: {id,name,email,role}, accessToken, tokenType, expiresIn}}`. The bearer token lasts 900 seconds. Send it in the Authorization header. Protected requests read the current account role from PostgreSQL. Registration requires at least 12 password characters and at most 72 UTF-8 bytes. Duplicate registration returns 409 and invalid credentials return 401. Authentication requests share a per-process limit of 30 per IP per 15 minutes.

### Provision an administrator from PowerShell

With the API built and `DATABASE_URL` set, run from the repository root. The credential dialog accepts the admin email and a hidden password. Repeating this command for an existing administrator preserves their credentials. An existing ordinary account cannot be promoted through this command.

```powershell
$adminCredential = Get-Credential -Message 'Enter the admin email and password'
@{ name = 'Administrator'; email = $adminCredential.UserName; password = $adminCredential.GetNetworkCredential().Password } |
  ConvertTo-Json -Compress | node apps/backend/dist/provision-admin.js
Remove-Variable adminCredential
```

## Event API

Sign in and send `Authorization: Bearer <accessToken>` for every event route. Event responses use `{data: event}`. Each event includes its UUID, code, name, venue, category, UTC start time, two-decimal price string, capacity and available seats.

| Method and path                  | Access    | Request and result                                                                                                                                    |
| -------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/events`               | Admin     | Send `{code,name,venue,category,startsAt,ticketPrice,availableSeats}`. A future event starts with capacity equal to its available seats. Returns 201. |
| `GET /api/events`                | Signed in | Lists upcoming events, including sold-out events, ordered by start time and UUID by default.                                                          |
| `GET /api/events/search`         | Signed in | Combines optional name and venue substrings, exact category, date bounds and inclusive price bounds.                                                  |
| `GET /api/events/:id`            | Signed in | Returns the event details and current inventory.                                                                                                      |
| `PUT /api/events/:id`            | Admin     | Replaces code, name, venue, category, startsAt and ticketPrice. Inventory changes use the seat endpoint. Existing bookings freeze the start time.     |
| `POST /api/events/:id/add-seats` | Admin     | Send `{"seats":2}`. Atomically increments capacity and availability by a positive integer.                                                            |
| `DELETE /api/events/:id`         | Admin     | Returns 204 for an event without bookings. Confirmed and cancelled bookings both protect history.                                                     |

Use ISO timestamps with an explicit offset and decimal strings for prices. List and search return `{data: [...], meta: {page,pageSize,total}}`. Pagination starts at page 1, defaults to 20 items and allows up to 100. Sort by `startsAt` or `ticketPrice`, with a leading minus for descending order. For example, `GET /api/events/search?venue=hall&category=music&minPrice=0&maxPrice=50.00&sort=-ticketPrice` combines the filters. Text matching ignores case. The date interval includes `from` and excludes `to`.

Validation errors return 400, missing credentials 401, insufficient permissions 403, and missing events 404. A conflicting event code, attempted deletion with booking history, or attempted reschedule with history returns 409 with a specific error code.

## Booking API

Send the bearer token on all three routes. The API gets ownership from the authenticated account.

| Method and path                           | Request                                      | Success                                                                                                 |
| ----------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `POST /api/events/:id/book`               | `{"tickets":2}` with a positive JSON integer | 201 with the confirmed booking, quantity, purchase timestamp, unit price and total                      |
| `GET /api/bookings/me?page=1&pageSize=20` | Optional pagination as in event discovery    | 200 with this user's newest bookings first, event summaries, cancellation eligibility and page metadata |
| `POST /api/bookings/:id/cancel`           | Empty body                                   | 200 with the cancelled booking and restored inventory in the database                                   |

Both mutations close at the event's start instant. Insufficient inventory, an event that has started, and a repeated cancellation return 409 with `INSUFFICIENT_SEATS`, `EVENT_STARTED`, or `ALREADY_CANCELLED`. Another user's booking and an unknown booking return the same 404. Invalid quantities return 400. Price fields are decimal strings. Updating an event price leaves existing booking totals intact.

### Why concurrent requests preserve inventory

Booking and cancellation acquire the event row lock before deciding whether the event has started. The production clock reads PostgreSQL's current wall time after any lock wait. A booking conditionally decrements available seats, computes the purchase total in PostgreSQL decimal arithmetic, and inserts the confirmed booking in the same transaction. An insert failure rolls back the decrement.

Cancellation first finds the booking by owner. Under the event lock it changes exactly one confirmed booking to cancelled and restores its tickets in the same transaction. A request that loses the race cannot restore the seats again. Event deletion, rescheduling and seat additions contend on the same event row. A client that submits a second independent booking can purchase again if inventory remains.

The contention tests hold an event lock from a separate PostgreSQL connection, wait until PostgreSQL reports the competing requests blocked, and then release it. They verify committed rows against `available seats + confirmed ticket quantity = capacity`. To run just the booking suite, use `npm run test:db -w @booking/backend -- tests/bookings.test.cjs`.

## Database setup and verification

Set `DATABASE_URL` in your shell to an existing PostgreSQL development database using the format in `.env.example`. The migration command creates the tables, constraints and indexes. It requires a database role with schema creation privileges.

```sh
npm run db:validate -w @booking/backend
npm run db:migrate -w @booking/backend
npm run test:db -w @booking/backend
```

The test command starts a disposable PostgreSQL server on loopback port 55432, applies migrations, checks for Prisma schema drift and runs Jest against the database. Set `TEST_POSTGRES_PORT` if that port is occupied. To use a separately provisioned test database, set `TEST_DATABASE_URL` to a dedicated database whose name ends in `_test`. CI uses this option with its PostgreSQL service. Schema specifications roll back their fixture transactions. API suites create uniquely named fixtures and remove them after the run.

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

For the booking engine, Codex wrote failing reservation and cancellation specifications, implemented the transactions, and exercised them against independent database connections. The tests also force a booking insert failure and a seat restoration failure to check both rollback paths.

Codex wrote and exercised the registration, login, permission, and operator-provisioning tests, then implemented the corresponding backend behavior. For event management, Codex ran the new HTTP specifications before adding the handlers. These suites exercise the API against a migrated PostgreSQL database and clean up their own fixtures.

For the database phase, Codex wrote and ran direct SQL specifications against an empty PostgreSQL database before creating the Prisma model and migration. The SQL migration includes the row checks that Prisma's model syntax cannot express.

The owner supplied the project brief, required genuine Red–Green–Refactor, and approved the Phase 0 architecture. OpenAI Codex in VS Code read the assessment, proposed the schema and concurrency strategy, and prepared the initial workspace tooling. Setup verification is separate from application tests. Future entries will identify decisions, corrections, validation, and the owner's own reflection as they occur.
