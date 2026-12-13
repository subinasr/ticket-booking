import { Router } from "express";
import { AppError } from "../errors";
import { validateBody } from "../middleware/validate";
import {
    bookingHeadersSchema,
    bookingIdParamsSchema,
    createBookingBodySchema,
    type CreateBookingBody,
} from "../schemas/booking";
import { getBookingById } from "../services/bookingQuery";
import { placeBooking } from "../services/checkout";

export const bookingsRouter = Router();

bookingsRouter.post("/", validateBody(createBookingBodySchema), async (req, res) => {
    const { idempotencyKey, userId } = bookingHeadersSchema.parse({
        idempotencyKey: req.header("idempotency-key"),
        userId: req.header("x-user-id"),
    });
    const body = req.body as CreateBookingBody;

    const { booking, replayed } = await placeBooking({ userId, idempotencyKey, items: body.items });

    // retrying needs a new idempotency key
    if (booking.status === "FAILED") {
        throw new AppError(402, "PAYMENT_FAILED", "Payment failed. Your tickets were released.", {
            bookingId: booking.id,
        });
    }

    res.status(replayed ? 200 : 201).json({ booking });
});

bookingsRouter.get("/:id", async (req, res) => {
    const { id } = bookingIdParamsSchema.parse(req.params);

    const booking = await getBookingById(id);
    if (booking === null) {
        throw new AppError(404, "BOOKING_NOT_FOUND", "Booking not found");
    }

    res.json({ booking });
});
