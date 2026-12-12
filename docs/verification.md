# Assessment verification

The local verification on 12 December 2026 used production builds, a disposable migrated PostgreSQL database, and installed Chrome. The test harness reported no Prisma schema drift.

| Suite                                 | Result    | Statements | Branches | Functions |  Lines |
| ------------------------------------- | --------- | ---------: | -------: | --------: | -----: |
| Jest, four database and API suites    | 90 passed |     83.35% |   93.33% |    92.30% | 83.35% |
| Vitest and React Testing Library      | 10 passed |     74.47% |   66.89% |    74.22% | 74.80% |
| Playwright with real API and database | 1 passed  |          — |        — |         — |      — |

Jest measured compiled backend JavaScript under `dist/`. Vitest measured frontend source under `src/`. Playwright coverage is excluded from both sets of percentages. Reproduce these measurements using the commands in `.github/workflows/check.yml`. Local Playwright can use an installed Chrome with `PLAYWRIGHT_CHANNEL=chrome`.

## Requirement traceability

Backend paths below are relative to `apps/backend`. UI paths are relative to `apps/frontend`.

| Acceptance criterion                                                                                                   | Implementation                                                                                     | Verification                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Register name, normalized unique email and bcrypt password. Enforce input limits and reject role injection.            | src/auth/validation.ts, src/auth/service.ts, User constraints                                      | tests/auth.test.cjs, tests/schema.test.cjs                                                          |
| Login, signed expiring JWT, safe credential errors, current role and authenticated resources                           | src/app.ts, src/auth/authorization.ts                                                              | tests/auth.test.cjs                                                                                 |
| Explicit administrator provisioning                                                                                    | src/provision-admin.ts                                                                             | tests/auth.test.cjs and real operator command in e2e/booking.spec.ts                                |
| Bound request bodies, rate limits, headers, CORS, safe errors and process configuration                                | src/app.ts, src/errors.ts, src/server.ts                                                           | tests/auth.test.cjs and startup during browser test                                                 |
| Event ID, unique code on create and update, name, venue, category, full timestamp, price, inventory                    | prisma/schema.prisma, prisma/migrations, src/events/validation.ts, src/events/service.ts           | tests/schema.test.cjs, tests/events.test.cjs                                                        |
| Admin-only create, update, seat addition and delete. Preserve history on delete.                                       | src/events/routes.ts, src/events/service.ts, relational constraints                                | tests/events.test.cjs, tests/bookings.test.cjs, browser journey                                     |
| Authenticated upcoming list, sold-out visibility, name, venue, category, date and price range, ordering and pagination | src/events/queries.ts, src/events/routes.ts, src/pagination.ts                                     | tests/events.test.cjs                                                                               |
| Reject missing, malformed, fractional, nonpositive and excessive quantities. Check full start instant.                 | src/bookings/routes.ts, src/bookings/service.ts                                                    | tests/bookings.test.cjs, including boundary and lock-wait cases                                     |
| Preserve exact historical unit price and total, timestamp, ownership and status                                        | Booking model, SQL checks, src/bookings/service.ts                                                 | tests/schema.test.cjs, tests/bookings.test.cjs                                                      |
| Concurrent reservations never oversell. Failed writes roll back.                                                       | Event-row locking, conditional inventory update and booking transaction in src/bookings/service.ts | tests/bookings.test.cjs, independent PostgreSQL connections                                         |
| Own booking history and owner-only pre-start cancellation. Restore seats once across retries or concurrent requests.   | src/bookings/routes.ts, src/bookings/service.ts                                                    | tests/bookings.test.cjs and browser journey                                                         |
| Login and registration validation, protected routes, sign-out, token expiry, admin-only controls                       | UI src/Auth.tsx, src/session.tsx, src/App.tsx                                                      | UI tests/app.test.tsx                                                                               |
| Discovery, filters, sorting, pagination, details, ticket selection, sold-out, loading, empty and failure states        | UI src/Events.tsx, src/api.ts, src/ui.tsx                                                          | UI tests/app.test.tsx, e2e/booking.spec.ts                                                          |
| Real booking, history, confirmation, cancellation, historical totals and mobile layout                                 | UI src/Events.tsx, src/Bookings.tsx, src/style.css                                                 | UI tests/app.test.tsx, e2e/booking.spec.ts and screenshots                                          |
| Admin create, edit, add seats and delete with validation and error feedback                                            | UI src/Admin.tsx                                                                                   | UI tests/app.test.tsx, e2e/booking.spec.ts, backend events suite                                    |
| Schema migration, constraints, indexes, environment settings, local and production builds                              | prisma/, scripts/test-database.mjs, root npm workspaces and .env.example                           | Migration deploy and drift check, SQL tests, npm run check                                          |
| CI and managed hosting                                                                                                 | .github/workflows/check.yml, render.yaml, vercel.json                                              | CI passed on 88cbe03. See production results below.                                                 |
| Setup, API contracts, test report, screenshots and AI usage                                                            | README.md, this report, screenshots/, prompts/                                                     | Original dialogue export requires a final check after the session closes                            |
| Fresh repository and genuine TDD history                                                                               | Git history and assessment dialogue                                                                | Existing commit 7569a8b lacks the AI trailer for AI-assisted work. README discloses its provenance. |

## Production verification

On 12 December 2026, Chrome registered a customer through [Vercel](https://incubyte-event-bookinglive.vercel.app/register) and signed out. Subsequent checks used browser fetch from that origin against [Render](https://boxseat-api.onrender.com/api/events), exercising CORS. The earlier local Playwright test covers the complete UI journey.

| Independent production check | Observed result                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Customer authentication      | Registration 201, incorrect password 401, login 200 with USER role                                                                         |
| Access controls              | Anonymous listing 401. Customer POST to the admin event endpoint with an empty body returned 403.                                          |
| Discovery                    | Listing and combined name, venue, category, time and price search returned CJNJHNK. Inverted price range returned 400.                     |
| Preflight                    | Three seats available and over 15 minutes before start. Zero tickets returned 400 and left three available.                                |
| Reservation                  | Two tickets returned 201. Availability fell to one. History showed CONFIRMED, correct quantity, event, purchase price and total.           |
| Cancellation                 | Returned 200 and restored three seats. Repeating returned 409 ALREADY_CANCELLED. History showed CANCELLED and availability remained three. |

Two dedicated customer accounts remain. The first run stopped at a browser test harness error before booking. One cancelled booking remains as intentional history. Local database tests cover cross-owner cancellation, admin mutations and contention.

The owner reports deployment from phase-3-authentication at 88cbe03 with boxseat-db, admin login and removal of temporary provisioning settings. Provider configuration and logs require dashboard access. [GitHub Actions passed for 88cbe03](https://github.com/satyajeetch1991/incubyte-event-booking/actions/runs/48935937929). Application code, lockfile and hosting manifests match submission HEAD 71812ea.

## Security review

The owner-reported ERR_ERL_UNEXPECTED_X_FORWARDED_FOR is consistent with Express using its default proxy setting while the authentication limiter receives forwarded addresses. Multiple customers may share a proxy's 30-request allowance. The warning itself was not independently observed.

Confirm Render's trusted ingress addresses, forwarding behavior and all possible paths. Prefer explicit trusted proxy addresses in apps/backend/src/app.ts before the limiter. Use a one-hop setting only if every request traverses exactly one trusted proxy supplying the correct client address and direct access is blocked. Keep local direct connections untrusted. Avoid global trust and leave validation enabled. First test that distinct clients have separate budgets, untrusted forwarded values cannot change the budget, and request 31 returns 429. Validate in staging. [Express proxy guidance](https://expressjs.com/en/guide/behind-proxies/) and [limiter diagnostic](https://express-rate-limit.mintlify.app/reference/error-codes#err-erl-unexpected-x-forwarded-for)

npm audit reported zero known vulnerabilities. A targeted tracked-file scan found zero matches for common private keys, GitHub tokens, AWS access IDs, credentialed database URLs with long passwords and JWTs. Git ignores .env and .local/development.env. This review excludes provider secrets, logs and historical blob contents.

See the [submission checklist](owner-handoff.md).
