import type { PoolClient } from "pg";
import { withTransaction } from "../db/transaction";
import { AppError } from "../errors";

export interface BookingItemInput {
    tier: string;
    quantity: number;
}

export interface CreateBookingInput {
    userId: string;
    idempotencyKey: string;
    items: BookingItemInput[];
}

export interface Booking {
    id: string;
    userId: string;
    status: string;
    totalCents: number;
    idempotencyKey: string;
    items: { tier: string; quantity: number; unitPriceCents: number }[];
}

export interface CreateBookingResult {
    booking: Booking;
    replayed: boolean;
}

/*
 * Atomic conditional UPDATE prevents overselling by serializing concurrent
 * requests and allowing only those with sufficient stock to succeed.
 * All tier updates run in one transaction and any failure rolls back everything.
 * Tiers are locked in ascending ID order to prevent deadlocks.
 * A database CHECK constraint prevents negative stock as a final safeguard.
 *
 * the booking row is inserted first to claim the idempotency key.
 * Concurrent requests with the same key wait for the first transaction
 * to commit, then return the existing booking on conflict.
 */

export async function createBooking(input: CreateBookingInput): Promise<CreateBookingResult> {
    return withTransaction(async (client) => {
        // making sure each tier is locked only once
        const quantityByTier = new Map<string, number>();
        for (const item of input.items) {
            quantityByTier.set(item.tier, (quantityByTier.get(item.tier) ?? 0) + item.quantity);
        }

        const { rows: tiers } = await client.query<{ id: number; name: string; price_cents: number }>(
            "SELECT id, name, price_cents FROM tiers WHERE name = ANY($1) ORDER BY id",
            [[...quantityByTier.keys()]],
        );

        const unknown = [...quantityByTier.keys()].filter((name) => !tiers.some((t) => t.name === name));
        if (unknown.length > 0) {
            throw new AppError(400, "UNKNOWN_TIER", "Unknown ticket tier", { tiers: unknown });
        }

        const items: Booking["items"] = tiers.map((tier) => ({
            tier: tier.name,
            quantity: quantityByTier.get(tier.name)!,
            unitPriceCents: tier.price_cents,
        }));
        const totalCents = items.reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0);

        const { rows } = await client.query<{ id: string }>(
            `INSERT INTO bookings (user_id, status, total_cents, idempotency_key)
             VALUES ($1, 'PENDING', $2, $3)
             ON CONFLICT (idempotency_key) DO NOTHING
             RETURNING id`,
            [input.userId, totalCents, input.idempotencyKey],
        );

        if (rows.length === 0) {
            return { booking: await replayExisting(client, input, items), replayed: true };
        }
        const bookingId = rows[0]!.id;

        for (const [index, tier] of tiers.entries()) {
            const item = items[index]!;

            const result = await client.query(
                "UPDATE tiers SET remaining = remaining - $1 WHERE id = $2 AND remaining >= $1",
                [item.quantity, tier.id],
            );
            if (result.rowCount === 0) {
                // rolls back the whole transaction including earlier ones
                throw new AppError(409, "INSUFFICIENT_STOCK", "Not enough tickets available", {
                    tier: tier.name,
                    requested: item.quantity,
                });
            }

            await client.query(
                `INSERT INTO booking_items (booking_id, tier_id, quantity, unit_price_cents)
                 VALUES ($1, $2, $3, $4)`,
                [bookingId, tier.id, item.quantity, item.unitPriceCents],
            );
        }

        return {
            booking: {
                id: bookingId,
                userId: input.userId,
                status: "PENDING",
                totalCents,
                idempotencyKey: input.idempotencyKey,
                items,
            },
            replayed: false,
        };
    });
}

async function replayExisting(
    client: PoolClient,
    input: CreateBookingInput,
    requestedItems: Booking["items"],
): Promise<Booking> {
    const { rows } = await client.query<{
        id: string;
        user_id: string;
        status: string;
        total_cents: number;
        tier: string;
        quantity: number;
        unit_price_cents: number;
    }>(
        `SELECT b.id, b.user_id, b.status, b.total_cents, t.name AS tier, bi.quantity, bi.unit_price_cents
         FROM bookings b
         JOIN booking_items bi ON bi.booking_id = b.id
         JOIN tiers t ON t.id = bi.tier_id
         WHERE b.idempotency_key = $1
         ORDER BY t.id`,
        [input.idempotencyKey],
    );

    const first = rows[0];
    const stored = rows.map((r) => ({ tier: r.tier, quantity: r.quantity, unitPriceCents: r.unit_price_cents }));
    const sameRequest =
        first !== undefined &&
        first.user_id === input.userId &&
        stored.length === requestedItems.length &&
        stored.every((s, i) => s.tier === requestedItems[i]!.tier && s.quantity === requestedItems[i]!.quantity);

    if (!sameRequest) {
        throw new AppError(422, "IDEMPOTENCY_KEY_REUSED", "Idempotency key was already used for a different request");
    }

    return {
        id: first.id,
        userId: first.user_id,
        status: first.status,
        totalCents: first.total_cents,
        idempotencyKey: input.idempotencyKey,
        items: stored,
    };
}
