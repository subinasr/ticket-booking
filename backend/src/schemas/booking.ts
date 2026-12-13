import { z } from "zod";

export const MAX_QUANTITY_PER_TIER = 10;

export const createBookingBodySchema = z.object({
    items: z
        .array(
            z.object({
                tier: z.enum(["VIP", "FRONT_ROW", "GA"]),
                quantity: z.number().int().min(1).max(MAX_QUANTITY_PER_TIER),
            }),
        )
        .min(1)
        .max(3),
});

export type CreateBookingBody = z.infer<typeof createBookingBodySchema>;

export const bookingIdParamsSchema = z.object({
    id: z.uuid(),
});

// Users are mocked
export const bookingHeadersSchema = z.object({
    idempotencyKey: z.string().min(1).max(128),
    userId: z.string().min(1).max(64).default("demo-user"),
});
