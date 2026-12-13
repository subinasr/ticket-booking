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
/*
 * Atomic conditional UPDATE prevents overselling by serializing concurrent
 * requests and allowing only those with sufficient stock to succeed.
 * All tier updates run in one transaction; any failure rolls back everything.
 * Tiers are locked in ascending ID order to prevent deadlocks.
 * A database CHECK constraint prevents negative stock as a final safeguard.
 */
export async function createBooking(input: CreateBookingInput): Promise<Booking> {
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

        // `tiers` is already ordered by id, so this loop locks in a consistent order.
        const items: Booking["items"] = [];
        let totalCents = 0;
        for (const tier of tiers) {
            const quantity = quantityByTier.get(tier.name)!;

            const result = await client.query(
                "UPDATE tiers SET remaining = remaining - $1 WHERE id = $2 AND remaining >= $1",
                [quantity, tier.id],
            );
            if (result.rowCount === 0) {
                // rolls back the whole transaction including earlier ones
                throw new AppError(409, "INSUFFICIENT_STOCK", "Not enough tickets available", {
                    tier: tier.name,
                    requested: quantity,
                });
            }

            items.push({ tier: tier.name, quantity, unitPriceCents: tier.price_cents });
            totalCents += quantity * tier.price_cents;
        }

        const { rows } = await client.query<{ id: string }>(
            `INSERT INTO bookings (user_id, status, total_cents, idempotency_key)
             VALUES ($1, 'PENDING', $2, $3)
             RETURNING id`,
            [input.userId, totalCents, input.idempotencyKey],
        );
        const bookingId = rows[0]!.id;

        for (const tier of tiers) {
            const item = items.find((i) => i.tier === tier.name)!;
            await client.query(
                `INSERT INTO booking_items (booking_id, tier_id, quantity, unit_price_cents)
                 VALUES ($1, $2, $3, $4)`,
                [bookingId, tier.id, item.quantity, item.unitPriceCents],
            );
        }

        return {
            id: bookingId,
            userId: input.userId,
            status: "PENDING",
            totalCents,
            idempotencyKey: input.idempotencyKey,
            items,
        };
    });
}
