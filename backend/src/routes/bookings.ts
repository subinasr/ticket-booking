import { Router } from "express";
import { validateBody } from "../middleware/validate";
import { bookingHeadersSchema, createBookingBodySchema, type CreateBookingBody } from "../schemas/booking";
import { createBooking } from "../services/booking";

export const bookingsRouter = Router();

bookingsRouter.post("/", validateBody(createBookingBodySchema), async (req, res) => {
    const { idempotencyKey, userId } = bookingHeadersSchema.parse({
        idempotencyKey: req.header("idempotency-key"),
        userId: req.header("x-user-id"),
    });
    const body = req.body as CreateBookingBody;

    const { booking, replayed } = await createBooking({ userId, idempotencyKey, items: body.items });
    res.status(replayed ? 200 : 201).json({ booking });
});
