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
| CI and managed hosting                                                                                                 | .github/workflows/check.yml, render.yaml, vercel.json                                              | GitHub Actions passed on ab65973. Production smoke test awaits hosting.                             |
| Setup, API contracts, test report, screenshots and AI usage                                                            | README.md, this report, screenshots/, prompts/                                                     | Original dialogue export requires a final check after the session closes                            |
| Fresh repository and genuine TDD history                                                                               | Git history and assessment dialogue                                                                | Existing commit 7569a8b lacks the AI trailer for AI-assisted work. README discloses its provenance. |

## Submission checklist

- [x] Local database, API, component and browser suites passed.
- [x] Linux builds and required CI checks passed on the application revision. [GitHub Actions run](https://github.com/satyajeetch1991/incubyte-event-booking/actions/runs/48932581703)
- [x] Screenshots, API documentation, traceability matrix and measured coverage recorded.
- [x] Historical attribution exception disclosed in README.
- [ ] Owner deploys the verified application branch to Render and Vercel and supplies both HTTPS origins for live verification.
- [ ] After the last assessment conversation, reconcile the original user-facing exports against every session and regenerate the final submission bundle.
