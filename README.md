# Ticket Booking System

A concert ticket booking app.

- **Frontend:** React + TypeScript (Vite)
- **Backend:** Node.js + TypeScript (Express)
- **Database:** Postgres (Docker Compose)

## Quick start

### Option 1: everything in Docker

Requires Docker with Compose.

```bash
cp .env.example .env
docker compose up --build
```

Then open http://localhost:8080. The API is also available at http://localhost:3000.

On startup the backend waits for Postgres, applies any pending migrations and seeds the three ticket tiers, so there is no manual database setup. To start over with a clean database:

```bash
docker compose down -v
```

### Option 2: local development

Requires Node.js 22 or newer and Docker (for Postgres).

```bash
cp .env.example .env
docker compose up -d postgres      # database only

cd backend
npm install
npm run db:setup                   # migrations + seed data
npm run dev                        # API on http://localhost:3000

cd ../frontend                     # in a second terminal
npm install
npm run dev                        # UI on http://localhost:5173
```

The Vite dev server proxies `/api` to the backend on port 3000.

### Configuration

Set these in `.env` (see `.env.example`).

| Variable | Default | Purpose |
|---|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | `ticket` / `ticket` / `ticket_booking` | Database credentials |
| `POSTGRES_PORT` | `5432` | Host port for Postgres |
| `WEB_PORT` | `8080` | Host port for the UI (Docker) |
| `BACKEND_PORT` | `3000` | Host port for the API (Docker) |
| `PAYMENT_FAILURE_RATE` | `0.2` | Chance (0 to 1) that the simulated payment fails. Use `0` for no failures and `1` for always |
| `DATABASE_URL` | local Postgres URL | Connection string when the backend runs outside Docker |

Port 3000 is used by both modes, so run only one of them at a time or change `BACKEND_PORT`.

## Architecture overview

```
Browser ──► nginx (UI + /api proxy) ──► Express API ──► Postgres
```

- **Frontend** (`frontend/`): a React single-page app. It shows the tiers with live availability (refreshed every 10 seconds and after any conflict), builds an order, and submits it with an idempotency key.
- **Backend** (`backend/`): a stateless Express API with `GET /api/tiers`, `POST /api/bookings`, `GET /api/bookings/:id` and `GET /health`. Requests are validated with zod, and all errors use one `{ error: { code, message, details } }` shape.
- **Database**: three tables. `tiers` holds price and remaining stock, `bookings` holds the order and its status, and `booking_items` holds the lines of each order. Prices are stored as integer cents in USD.
- **Users** are mocked: every request is made as a demo user unless an `X-User-Id` header says otherwise.
- **Docker**: Compose runs Postgres, the API (which migrates and seeds on start) and nginx, which serves the built UI and forwards `/api` to the API so the browser sees a single origin.

Because the API keeps no state in memory, any number of copies can run behind a load balancer. Postgres is the single source of truth for stock.

## How double-booking is prevented

The risk is two buyers reading "1 ticket left" at the same moment and both succeeding (a read-then-write race). The system avoids it by never reading stock in application code. The database checks and decrements it in a single statement:

```sql
UPDATE tiers SET remaining = remaining - $1 WHERE id = $2 AND remaining >= $1
```

- **Atomic check-and-decrement.** Postgres locks the row for the duration of the update. Concurrent requests for the same tier queue behind each other, and each re-checks `remaining >= $1` against the latest committed value. When no stock is left the update affects 0 rows and the request fails with `409 INSUFFICIENT_STOCK`.
- **One transaction per booking.** A booking can include several tiers. If any tier is short, the whole transaction rolls back, so the user never gets a partial order.
- **No deadlocks.** Tiers are always updated in ascending id order, so two orders such as VIP + GA and GA + VIP cannot wait on each other.
- **Database backstop.** `CHECK (remaining >= 0 AND remaining <= total)` rejects any bug that would oversell, or restore more stock than exists.
- **No locks held during payment.** The reservation commits first. Payment runs afterwards, so a slow payment never blocks other buyers.

The concurrency tests fire dozens of simultaneous requests at limited stock (for example 50 requests for 5 tickets) and assert that exactly the available number succeed, stock never goes negative, and tickets sold plus tickets left always equals the original stock.

## Idempotency and payment failure handling

### Idempotent requests

Networks drop responses, and users double-click. Retrying a booking must not buy tickets twice, so `POST /api/bookings` requires an `Idempotency-Key` header, which the frontend generates.

- The booking row is inserted first, with a `UNIQUE` constraint on the key and `ON CONFLICT DO NOTHING`. Whoever inserts first owns the key. A concurrent request with the same key waits for the first transaction, then returns the stored booking instead of reserving again.
- A repeat returns the original booking with `200` (a first request returns `201`).
- The same key with a different order or user returns `422 IDEMPOTENCY_KEY_REUSED`.
- Rejected requests (for example `409` when sold out) roll back, so they do not consume the key.
- The frontend reuses a key only when the outcome is unknown (network error or a 5xx response) and the order is unchanged. After a definite result, or when the order changes, it uses a new key. It also ignores clicks while a request is in flight.

### Payment failure

Payment is simulated and fails randomly at `PAYMENT_FAILURE_RATE` (default 20%). A booking moves through these states:

| Status | Meaning |
|---|---|
| `PENDING` | Tickets are reserved, payment not finished |
| `CONFIRMED` | Payment succeeded |
| `FAILED` | Payment failed and the reserved stock was returned |

1. A transaction reserves stock and creates the booking as `PENDING`.
2. The payment is attempted outside any transaction.
3. On success the booking becomes `CONFIRMED` (`201`).
4. On failure a compensating transaction restores the stock and marks the booking `FAILED` (`402 PAYMENT_FAILED`). The status update is guarded with `WHERE status = 'PENDING'`, so stock is restored at most once.

The user sees that nothing was booked, and retrying creates a fresh booking with a new key. A replayed key returns the stored result, so a retry never charges twice. Tests cover the failure path, stock restoration, and failure under concurrent load.

The assignment lists only `CONFIRMED` and `FAILED`. `PENDING` is the extra state that lets a reservation exist while payment is in progress.

## Trade-offs and decisions

| Decision | Why | What it costs |
|---|---|---|
| Atomic conditional `UPDATE` on a stock counter | Simple, fast, and correct under any concurrency. No explicit locks or retries in application code | Stock is a count per tier, not individual seats, so users cannot pick seats |
| Postgres as the only store | Transactions and constraints give correctness guarantees directly. One system to run | The hot tier rows are a throughput ceiling (see Scaling) |
| Payment outside the reservation transaction | Locks are held for milliseconds, not for the duration of a payment call | Needs a compensating step to return stock when payment fails |
| `PENDING` status in addition to `CONFIRMED` and `FAILED` | Lets stock be reserved before payment, so nobody pays for tickets that are gone | A crash between reserving and finishing payment leaves a booking stuck in `PENDING` with its stock held (see Future improvements) |
| Client-generated `Idempotency-Key` | Makes retries safe even when the response is lost | The server stores a key per booking, and keys are not yet expired |
| Reject on insufficient stock (409) instead of waiting or queuing | Fast, predictable and easy to reason about | Under heavy contention users must retry by hand |
| Polling every 10 seconds for availability | Simple, works through any proxy | Stock shown can be a few seconds stale. The server stays correct, and a conflict refreshes the page |
| Plain SQL with `pg`, no ORM | The concurrency-critical statements stay explicit and reviewable | More hand-written SQL |
| Migration runner with advisory lock | Safe when several API instances start together | Forward-only, with no down migrations |
| Simulated payment and mocked users | Matches the assignment scope | No authentication, so any caller can read any booking by id |
| Integer cents in USD | Avoids floating-point errors | Only one currency (see Scaling for global users) |

## Scaling discussion

_TBD_ (99.99% availability, 1M DAU / 50k concurrent users, p95 < 500ms, global users)

## Testing

```bash
docker compose up -d postgres    # tests need a running Postgres

cd backend && npm test           # unit and integration tests
cd frontend && npm test          # component and flow tests
```

Backend tests create their own `ticket_booking_test` database on the same Postgres server and drop it afterwards, so your development data is never touched. Set `TEST_DATABASE_URL` to use a different server. Frontend tests mock the API with MSW and need no backend.

Other checks: `npm run lint` and `npm run typecheck` in `backend/`, `npm run lint` and `npm run build` in `frontend/`.

## Future improvements

_TBD_

## Project layout

```
ticket-booking/
  backend/    Express + TypeScript API
  frontend/   React + TypeScript UI
```
