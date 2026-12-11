-- Initial ticket catalog. Safe to run more than once: existing tiers are left
-- untouched, so re-running never resets stock that has already been sold.
INSERT INTO tiers (name, price_cents, total, remaining)
VALUES
    ('VIP',       10000,  100,  100),
    ('FRONT_ROW',  5000,  200,  200),
    ('GA',         1000, 1000, 1000)
ON CONFLICT (name) DO NOTHING;
