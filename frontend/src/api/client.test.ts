import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { errorBody, makeBooking, tiersHandler } from "../test/fixtures";
import { server } from "../test/server";
import { ApiError, createBooking, getBooking, getTiers } from "./client";
import { newIdempotencyKey } from "./idempotency";

async function caught(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise;
    } catch (err) {
        return err as ApiError;
    }
    throw new Error("expected the call to fail");
}

describe("getTiers", () => {
    it("returns the tiers", async () => {
        server.use(tiersHandler());

        const tiers = await getTiers();

        expect(tiers.map((t) => t.name)).toEqual(["VIP", "FRONT_ROW", "GA"]);
    });

    it("turns the backend's error format into an ApiError", async () => {
        server.use(
            http.get("/api/tiers", () => HttpResponse.json(errorBody("INTERNAL_ERROR", "Something went wrong"), { status: 500 })),
        );

        const err = await caught(getTiers());

        expect(err).toBeInstanceOf(ApiError);
        expect(err).toMatchObject({ status: 500, code: "INTERNAL_ERROR", message: "Something went wrong" });
    });

    it("says the server is unavailable for a 5xx that is not in the backend's format", async () => {
        server.use(http.get("/api/tiers", () => new HttpResponse("Bad gateway", { status: 502 })));

        const err = await caught(getTiers());

        expect(err).toMatchObject({ status: 502, code: "UNEXPECTED_RESPONSE" });
        expect(err.message).toContain("unavailable");
    });

    it("reports a dropped connection as NETWORK_ERROR", async () => {
        server.use(http.get("/api/tiers", () => HttpResponse.error()));

        const err = await caught(getTiers());

        expect(err).toMatchObject({ status: 0, code: "NETWORK_ERROR" });
    });
});

describe("createBooking", () => {
    it("sends the items and the idempotency key", async () => {
        let seen: { key: string | null; body: unknown } | undefined;
        server.use(
            http.post("/api/bookings", async ({ request }) => {
                seen = { key: request.headers.get("idempotency-key"), body: await request.json() };
                return HttpResponse.json({ booking: makeBooking() }, { status: 201 });
            }),
        );

        await createBooking([{ tier: "VIP", quantity: 2 }], "key-123");

        expect(seen).toEqual({ key: "key-123", body: { items: [{ tier: "VIP", quantity: 2 }] } });
    });

    it("reports a new booking as not replayed (201)", async () => {
        server.use(http.post("/api/bookings", () => HttpResponse.json({ booking: makeBooking() }, { status: 201 })));

        const result = await createBooking([{ tier: "VIP", quantity: 2 }], "k");

        expect(result.replayed).toBe(false);
        expect(result.booking.status).toBe("CONFIRMED");
    });

    it("reports a repeated key as replayed (200)", async () => {
        server.use(http.post("/api/bookings", () => HttpResponse.json({ booking: makeBooking() }, { status: 200 })));

        expect((await createBooking([{ tier: "VIP", quantity: 2 }], "k")).replayed).toBe(true);
    });

    it("keeps the error code and details for a sold-out tier", async () => {
        server.use(
            http.post("/api/bookings", () =>
                HttpResponse.json(errorBody("INSUFFICIENT_STOCK", "Not enough tickets available", { tier: "VIP", requested: 4 }), {
                    status: 409,
                }),
            ),
        );

        const err = await caught(createBooking([{ tier: "VIP", quantity: 4 }], "k"));

        expect(err).toMatchObject({ status: 409, code: "INSUFFICIENT_STOCK", details: { tier: "VIP", requested: 4 } });
    });
});

describe("getBooking", () => {
    it("fetches a booking by id", async () => {
        const booking = makeBooking();
        server.use(http.get(`/api/bookings/${booking.id}`, () => HttpResponse.json({ booking })));

        expect(await getBooking(booking.id)).toEqual(booking);
    });

    it("reports an unknown booking as a 404 ApiError", async () => {
        server.use(http.get("/api/bookings/:id", () => HttpResponse.json(errorBody("BOOKING_NOT_FOUND", "Booking not found"), { status: 404 })));

        expect(await caught(getBooking("missing"))).toMatchObject({ status: 404, code: "BOOKING_NOT_FOUND" });
    });
});

describe("newIdempotencyKey", () => {
    it("returns a different key each time", () => {
        const keys = new Set(Array.from({ length: 100 }, () => newIdempotencyKey()));

        expect(keys.size).toBe(100);
    });

    it("still works where crypto.randomUUID is unavailable (non-secure contexts)", () => {
        const original = crypto.randomUUID;
        // @ts-expect-error simulating an insecure context
        crypto.randomUUID = undefined;
        try {
            expect(newIdempotencyKey()).toMatch(/^[0-9a-f]{32}$/);
        } finally {
            crypto.randomUUID = original;
        }
    });
});
