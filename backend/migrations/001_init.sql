BEGIN;

CREATE TABLE tiers (
    id          SMALLINT    GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name        TEXT        NOT NULL UNIQUE CHECK (name IN ('VIP', 'FRONT_ROW', 'GA')),
    price_cents INTEGER     NOT NULL CHECK (price_cents > 0),
    total       INTEGER     NOT NULL CHECK (total >= 0),
    remaining   INTEGER     NOT NULL,
    CONSTRAINT tiers_remaining_in_range CHECK (remaining >= 0 AND remaining <= total)
);

CREATE TABLE bookings (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         TEXT        NOT NULL,
    status          TEXT        NOT NULL CHECK (status IN ('PENDING', 'CONFIRMED', 'FAILED')),
    total_cents     INTEGER     NOT NULL CHECK (total_cents > 0),
    idempotency_key TEXT        NOT NULL UNIQUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE booking_items (
    id               BIGINT   GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id       UUID     NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
    tier_id          SMALLINT NOT NULL REFERENCES tiers (id),
    quantity         INTEGER  NOT NULL CHECK (quantity > 0),
    unit_price_cents INTEGER  NOT NULL CHECK (unit_price_cents > 0),
    UNIQUE (booking_id, tier_id)
);

COMMIT;
