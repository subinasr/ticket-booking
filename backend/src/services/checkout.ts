import { pool } from "../db/pool";
import { withTransaction } from "../db/transaction";
import { simulatePayment } from "../payment/simulator";
import { createBooking, type CreateBookingInput, type CreateBookingResult } from "./booking";

/*
 * Reserves the tickets, then takes payment OUTSIDE the reservation transaction
 * Payment success confirms the booking. Failure releases the tickets.
 */
export async function placeBooking(input: CreateBookingInput): Promise<CreateBookingResult> {
    const created = await createBooking(input);

    if (created.replayed) {
        return created;
    }

    const { booking } = created;
    const payment = await simulatePayment(booking.totalCents);
    const status = payment.success ? await confirmBooking(booking.id) : await failBooking(booking.id);

    return { booking: { ...booking, status }, replayed: false };
}

async function confirmBooking(bookingId: string): Promise<string> {
    await pool.query("UPDATE bookings SET status = 'CONFIRMED' WHERE id = $1 AND status = 'PENDING'", [bookingId]);
    return "CONFIRMED";
}

async function failBooking(bookingId: string): Promise<string> {
    await withTransaction(async (client) => {
        // Only a PENDING booking can fail so the stock is restored once max
        const { rowCount } = await client.query(
            "UPDATE bookings SET status = 'FAILED' WHERE id = $1 AND status = 'PENDING'",
            [bookingId],
        );
        if (rowCount === 0) {
            return;
        }

        // Ascending tier id (similar to booking)
        const { rows: items } = await client.query<{ tier_id: number; quantity: number }>(
            "SELECT tier_id, quantity FROM booking_items WHERE booking_id = $1 ORDER BY tier_id",
            [bookingId],
        );
        for (const item of items) {
            await client.query("UPDATE tiers SET remaining = remaining + $1 WHERE id = $2", [
                item.quantity,
                item.tier_id,
            ]);
        }
    });
    return "FAILED";
}
