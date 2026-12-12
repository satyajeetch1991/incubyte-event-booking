# Event Ticket Booking System

Boxseat is a full-stack event booking application for the Incubyte Software Craftsperson Apprentice assessment. Customers discover events, reserve tickets and cancel bookings. Administrators publish events and manage inventory. A React SPA consumes an Express API backed by PostgreSQL.

## Local setup

Use Node.js 22.13.1 and npm 10.9.2. From the repository root, run:

```sh
npm ci
npm run check
```

The check runs TypeScript in both workspaces, ESLint, Prettier, the backend compiler, and the Vite production build.

### Start the local application

Run `npm run dev:local` from the repository root, then open [Boxseat on localhost](http://localhost:5173/). The launcher builds the backend, migrates a local PostgreSQL database on port 55433, and starts the API on port 3000 and Vite on port 5173. Development data and generated credentials persist in the Git-ignored `.local/` directory. Stop the foreground launcher with Ctrl+C. A fresh catalog is empty until an administrator publishes an event.

For the local launcher, use `node --env-file=.local/development.env apps/backend/dist/provision-admin.js` as the final program in the provisioning pipeline below. Use a different email for the first admin and any existing public account.

### Frontend

The SPA supports registration, login, event discovery and detail pages, ticket confirmation, booking history, cancellation, and admin management. Sessions live in browser memory. Refreshing requires signing in again. Date filters use the viewer's calendar days and send offset-aware UTC bounds to the API. Prices default to INR. Set the public Vite variable `VITE_CURRENCY` to the installation's currency before building. This sets the displayed currency for all events.

The frontend uses React Router, React Hook Form with Zod, Tailwind CSS, Lucide, local fonts, and a centralized Fetch API client. Vite proxies `/api` to the backend during local development. Set `VITE_API_BASE_URL` for a separately hosted frontend. The header photograph is bundled locally. [Concert photograph on Unsplash](https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3)

Run `npm test -w @booking/frontend` for the Vitest and React Testing Library suites. For the desktop and mobile-width Playwright journey, build both workspaces, install Chromium with `npx playwright install chromium`, and run `npm run test:e2e -w @booking/backend`. An installed Chrome can be selected with `PLAYWRIGHT_CHANNEL=chrome`. The browser suite uses a disposable migrated database and tests admin creation/editing, booking, history, cancellation, seat restoration and access control. Setting `CAPTURE_UI=1` saves screenshots from the test run under `screenshots/`.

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

The upcoming-event and category indexes support date-ordered discovery. The booking indexes support per-user history and lookups by event. Timestamps represent instants. PostgreSQL checks individual rows. The booking service changes inventory and booking records together in one transaction.

The lockfile pins the local test server launcher, whose npm release carries a beta tag. It starts the PostgreSQL 19.0 server binary. CI uses PostgreSQL 18 directly. Root npm overrides pin patched versions of Effect, glob, and minimatch used by development tooling. Recheck those overrides when upgrading Prisma or Jest.

## Structure

- `apps/backend` houses the Node.js API workspace.
- `apps/frontend` houses the browser workspace.
- `.env.example` lists proposed local configuration with placeholders. Supply backend secrets only to the API environment.
- `prompts/` holds the assessment conversation archive and its collection status.

## Development Methodology

I broke the brief into acceptance criteria for identity, event discovery, inventory and booking history. I prioritized cases where an incorrect decision would change data, including two customers requesting the last seat and a cancellation waiting past the start time. I reviewed automated results, configured Vercel and Render, inspected deployment logs and tested administrator access and event creation.

## Test-Driven Development

I asked Codex to write tests before implementing each behavior. The schema, registration and login specifications have separate commits. Later test runs show the event API failing before its handlers existed and the reservation suite passing after transactional booking was added. Some tests and implementations share commits. The [TDD evidence](docs/tdd-evidence.md) explains what the records establish.

The latest isolated verification passed 90 backend tests, 10 frontend tests and one browser journey (101/101). Backend branch coverage was 93.33%. The browser journey checked that booking two tickets reduced seven available seats to five and cancellation restored seven.

## Development History

The work progressed from PostgreSQL constraints to authentication, events, reservations and cancellation, then the React interface, CI and deployment. The [development history](docs/development-history.md) connects the original commit subjects to tests and records where multiple milestones share a commit.

## My AI Usage

I used ChatGPT outside Codex to understand the assessment, frame the master prompt, plan the architecture and development phases, troubleshoot deployment, and review Git and submission requirements. I used OpenAI Codex in VS Code to inspect the repository, propose the schema and concurrency strategy, implement the API and UI, write and run tests, and prepare documentation. I approved the architecture and later authorized continuous implementation.

Codex tested booking and cancellation using independent PostgreSQL connections and forced failures to verify rollback. Component tests used controlled HTTP responses. Playwright exercised the built application with Express and PostgreSQL. I reviewed these results against the business rules.

Commit `7569a8b` contains AI-assisted work and lacks the required co-author trailer. The [conversation inventory](prompts/README.md) identifies the available records and missing exports.

### My personal contributions

**Problem understanding and task framing**

- Analyzed the assessment requirements, business rules, technical constraints, and expected deliverables.
- Broke down the problem into manageable development phases with defined objectives and acceptance criteria.
- Prepared structured implementation instructions covering architecture, functionality, testing, security, and deployment.
- Prioritized mandatory requirements and identified important edge cases before implementation.

**Implementation and engineering decisions**

- Selected and evaluated the technology stack based on scalability, maintainability, type safety, and database consistency.
- Prioritized modular architecture, separation of concerns, SOLID principles, and test-driven development.
- Emphasized transactional booking and cancellation operations to prevent overbooking and inconsistent seat availability.
- Guided AI-assisted implementation through structured tasks, incremental reviews, and requirement-based verification.
- Evaluated optional features against the assessment scope to avoid unnecessary complexity.

**Deployment decisions and troubleshooting**

- Configured the frontend on Vercel and the backend and PostgreSQL database on Render.
- Configured production environment variables, API connectivity, and CORS settings.
- Investigated database connectivity failures using PowerShell, network connectivity checks, and deployment logs.
- Adopted an alternative server-side administrator provisioning approach with AI assistance when direct database connectivity failed.
- Reviewed production security settings and temporary provisioning configurations.

**Manual testing and changes**

- Manually accessed and tested the deployed application.
- Verified administrator authentication and event management access.
- Created a test event through the administrator interface.
- Reviewed deployment logs to confirm successful database migrations, administrator provisioning, and backend startup.
- Reviewed automated test results for authentication, event management, booking, cancellation, and inventory restoration.
- Manually executed Git commands to inspect repository status, documentation changes, and whitespace validation.
- Compared the completed application against the original assessment requirements.

### How AI affected my workflow

Throughout the project, I used AI to accelerate implementation and troubleshooting while actively participating in problem analysis, task framing, technical decisions, deployment, and quality verification. This approach helped me develop a deeper understanding of the complete software development lifecycle.

## Assessment evidence

The [verification report](docs/verification.md) maps requirements to source and tests and records measured coverage. The following screenshots were taken by Playwright against the locally running application.

[Desktop sign-in](screenshots/sign-in.png) ? [Mobile event discovery](screenshots/discovery-mobile.png) ? [Mobile booking history](screenshots/my-bookings-mobile.png)

## Delivery

Follow the [step-by-step Render and Vercel deployment guide](docs/render-deployment.md) to connect the live frontend to the managed API and database.

GitHub Actions runs installation, type checks, lint, formatting, builds, Vitest, Jest with PostgreSQL 18, and the Chromium journey on pushes and pull requests. Coverage reports are attached to successful runs.

For Render, link the verified revision to the repository-root Blueprint. It provisions the API and PostgreSQL, links the internal database URI, and generates a signing secret. The Blueprint sets `CORS_ORIGIN` to the live Vercel origin. API startup applies pending migrations before listening. Automatic updates use passing checks. [Render Blueprint reference](https://render.com/docs/blueprint-spec)

For Vercel, import the repository root, select Node 22.x, and set `VITE_API_BASE_URL` to the HTTPS Render API URL including `/api`. The root Vercel configuration builds the frontend workspace and routes client navigation to the SPA. Use the production origin when configuring Render. Provision the admin with the documented operator command in an environment authorized to connect to the database. Verify registration, admin creation of a future event, search, booking, cancellation, seat restoration, and deep links on the two live origins before sharing deployment links. The [live frontend](https://incubyte-event-bookinglive.vercel.app/login) registered a customer against the [Render API](https://boxseat-api.onrender.com/api/events). The protected events endpoint requires a bearer token. See the [production verification record](docs/verification.md#production-verification). [Vercel configuration reference](https://vercel.com/docs/project-configuration/vercel-json)

### Automated frontend deployment

Enable automated Vercel delivery after linking the project. Set repository variables `VERCEL_DEPLOY_ENABLED=true`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`, and store `VERCEL_TOKEN` as a GitHub production environment secret. A push to main deploys the exact checkout after the check job passes. Git-triggered Vercel deployments are disabled in the project configuration.

## Known limits and future work

Reloading clears the in-memory access token. A second independent booking request can reserve tickets again if enough seats remain. A future checkout supporting automatic network retries should introduce client-generated idempotency keys. Authentication throttling is per process. A multi-instance deployment would need a shared rate-limit store.
