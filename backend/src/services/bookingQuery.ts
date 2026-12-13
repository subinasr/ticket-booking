import { pool } from "../db/pool";
import type { Booking } from "./booking";

export async function getBookingById(id: string): Promise<Booking | null> {
    const { rows } = await pool.query<{
        id: string;
        user_id: string;
        status: string;
        total_cents: number;
        idempotency_key: string;
        tier: string;
        quantity: number;
        unit_price_cents: number;
    }>(
        `SELECT b.id, b.user_id, b.status, b.total_cents, b.idempotency_key,
                t.name AS tier, bi.quantity, bi.unit_price_cents
         FROM bookings b
         JOIN booking_items bi ON bi.booking_id = b.id
         JOIN tiers t ON t.id = bi.tier_id
         WHERE b.id = $1
         ORDER BY t.id`,
        [id],
    );

    const first = rows[0];
    if (first === undefined) {
        return null;
    }

    return {
        id: first.id,
        userId: first.user_id,
        status: first.status,
        totalCents: first.total_cents,
        idempotencyKey: first.idempotency_key,
        items: rows.map((r) => ({ tier: r.tier, quantity: r.quantity, unitPriceCents: r.unit_price_cents })),
    };
}
