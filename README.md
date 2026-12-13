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

_TBD_

## How double-booking is prevented

_TBD_

## Idempotency and payment failure handling

_TBD_

## Trade-offs and decisions

_TBD_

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
