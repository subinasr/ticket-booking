import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { validateBody } from "../../src/middleware/validate";
import {
    bookingHeadersSchema,
    bookingIdParamsSchema,
    createBookingBodySchema,
    MAX_QUANTITY_PER_TIER,
} from "../../src/schemas/booking";

describe("createBookingBodySchema", () => {
    const parse = (body: unknown) => createBookingBodySchema.safeParse(body);

    it("accepts a valid multi-tier request", () => {
        const result = parse({
            items: [
                { tier: "VIP", quantity: 2 },
                { tier: "GA", quantity: 1 },
            ],
        });
        expect(result.success).toBe(true);
    });

    it("accepts the maximum quantity per tier", () => {
        expect(parse({ items: [{ tier: "GA", quantity: MAX_QUANTITY_PER_TIER }] }).success).toBe(true);
    });

    it.each([
        ["quantity 0", { items: [{ tier: "GA", quantity: 0 }] }],
        ["negative quantity", { items: [{ tier: "GA", quantity: -1 }] }],
        ["fractional quantity", { items: [{ tier: "GA", quantity: 1.5 }] }],
        ["quantity above the maximum", { items: [{ tier: "GA", quantity: MAX_QUANTITY_PER_TIER + 1 }] }],
        ["quantity as a string", { items: [{ tier: "GA", quantity: "2" }] }],
        ["unknown tier", { items: [{ tier: "BALCONY", quantity: 1 }] }],
        ["lowercase tier", { items: [{ tier: "vip", quantity: 1 }] }],
        ["empty items", { items: [] }],
        ["missing items", {}],
        ["items not an array", { items: "VIP" }],
        [
            "more than 3 lines",
            {
                items: [
                    { tier: "VIP", quantity: 1 },
                    { tier: "FRONT_ROW", quantity: 1 },
                    { tier: "GA", quantity: 1 },
                    { tier: "GA", quantity: 1 },
                ],
            },
        ],
        ["no body at all", undefined],
    ])("rejects %s", (_name, body) => {
        expect(parse(body).success).toBe(false);
    });

    it("reports which field is invalid", () => {
        const result = parse({ items: [{ tier: "GA", quantity: 0 }] });
        expect(result.success).toBe(false);
        expect(result.error?.issues[0]?.path).toEqual(["items", 0, "quantity"]);
    });
});

describe("bookingHeadersSchema", () => {
    it("defaults the user to the demo user", () => {
        expect(bookingHeadersSchema.parse({ idempotencyKey: "k1" })).toEqual({
            idempotencyKey: "k1",
            userId: "demo-user",
        });
    });

    it("keeps a provided user id", () => {
        expect(bookingHeadersSchema.parse({ idempotencyKey: "k1", userId: "alice" }).userId).toBe("alice");
    });

    it.each([
        ["missing key", { userId: "alice" }],
        ["empty key", { idempotencyKey: "" }],
        ["key longer than 128 characters", { idempotencyKey: "k".repeat(129) }],
        ["empty user id", { idempotencyKey: "k1", userId: "" }],
    ])("rejects %s", (_name, headers) => {
        expect(bookingHeadersSchema.safeParse(headers).success).toBe(false);
    });
});

describe("bookingIdParamsSchema", () => {
    it("accepts a UUID", () => {
        expect(bookingIdParamsSchema.safeParse({ id: "3391f5fe-55e7-4d24-9487-de66aedcae53" }).success).toBe(true);
    });

    it.each(["not-a-uuid", "123", "", "3391f5fe-55e7-4d24-9487"])("rejects %j", (id) => {
        expect(bookingIdParamsSchema.safeParse({ id }).success).toBe(false);
    });
});

describe("validateBody middleware", () => {
    const schema = createBookingBodySchema;

    it("replaces the body with the parsed value and continues", () => {
        const req = { body: { items: [{ tier: "VIP", quantity: 1 }], extra: "dropped" } } as Request;
        const next = vi.fn();

        validateBody(schema)(req, {} as Response, next);

        expect(req.body).toEqual({ items: [{ tier: "VIP", quantity: 1 }] });
        expect(next).toHaveBeenCalledOnce();
    });

    it("throws a ZodError for an invalid body and does not continue", () => {
        const req = { body: { items: [] } } as Request;
        const next = vi.fn();

        expect(() => validateBody(schema)(req, {} as Response, next)).toThrow(ZodError);
        expect(next).not.toHaveBeenCalled();
    });
});
