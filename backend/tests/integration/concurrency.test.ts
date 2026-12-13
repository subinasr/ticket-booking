import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool";
import { closeDb, getRemaining, resetDb, setStock } from "../helpers/db";
import { postBooking, startTestServer, type TestServer } from "../helpers/http";

let server: TestServer;

beforeAll(async () => {
    server = await startTestServer();
});

afterAll(async () => {
    await server.close();
    await closeDb();
});

beforeEach(resetDb);

// Total tickets of a tier held by bookings that were not released
async function bookedQuantity(tier: string): Promise<number> {
    const { rows } = await pool.query<{ booked: number }>(
        `SELECT COALESCE(SUM(bi.quantity), 0)::int AS booked
         FROM booking_items bi
         JOIN bookings b ON b.id = bi.booking_id
         JOIN tiers t ON t.id = bi.tier_id
         WHERE t.name = $1 AND b.status <> 'FAILED'`,
        [tier],
    );
    return rows[0]!.booked;
}

const countByStatus = (responses: Response[]) =>
    responses.reduce<Record<number, number>>((acc, res) => {
        acc[res.status] = (acc[res.status] ?? 0) + 1;
        return acc;
    }, {});

describe("concurrent bookings never oversell", () => {
    it("50 simultaneous requests for 5 tickets: exactly 5 succeed", async () => {
        await setStock("VIP", 5);

        const responses = await Promise.all(
            Array.from({ length: 50 }, (_, i) =>
                postBooking(server.baseUrl, [{ tier: "VIP", quantity: 1 }], { userId: `user-${i}` }),
            ),
        );

        expect(countByStatus(responses)).toEqual({ 201: 5, 409: 45 });
        expect(await getRemaining("VIP")).toBe(0);
        expect(await bookedQuantity("VIP")).toBe(5);
    });

    it("two users racing for the last ticket: exactly one wins, every time", async () => {
        for (let round = 0; round < 20; round++) {
            await setStock("VIP", 1);

            const responses = await Promise.all([
                postBooking(server.baseUrl, [{ tier: "VIP", quantity: 1 }], { userId: "alice" }),
                postBooking(server.baseUrl, [{ tier: "VIP", quantity: 1 }], { userId: "bob" }),
            ]);

            expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
            expect(await getRemaining("VIP")).toBe(0);
        }
    });

    it("mixed quantities: tickets sold plus tickets left always equals the stock", async () => {
        await setStock("FRONT_ROW", 20);

        const responses = await Promise.all(
            Array.from({ length: 40 }, (_, i) => postBooking(server.baseUrl, [{ tier: "FRONT_ROW", quantity: (i % 3) + 1 }])),
        );

        const remaining = await getRemaining("FRONT_ROW");
        const booked = await bookedQuantity("FRONT_ROW");

        expect(responses.every((r) => r.status === 201 || r.status === 409)).toBe(true);
        expect(remaining).toBeGreaterThanOrEqual(0);
        expect(booked + remaining).toBe(20);
    });

    it("an oversized request that cannot fit is rejected without blocking smaller ones", async () => {
        await setStock("VIP", 5);

        const responses = await Promise.all([
            postBooking(server.baseUrl, [{ tier: "VIP", quantity: 10 }]),
            ...Array.from({ length: 5 }, () => postBooking(server.baseUrl, [{ tier: "VIP", quantity: 1 }])),
        ]);

        expect(responses[0]!.status).toBe(409);
        expect(responses.slice(1).every((r) => r.status === 201)).toBe(true);
        expect(await getRemaining("VIP")).toBe(0);
    });

    it("concurrent bookings on different tiers do not interfere", async () => {
        await setStock("VIP", 3);
        await setStock("GA", 3);

        const responses = await Promise.all([
            ...Array.from({ length: 10 }, () => postBooking(server.baseUrl, [{ tier: "VIP", quantity: 1 }])),
            ...Array.from({ length: 10 }, () => postBooking(server.baseUrl, [{ tier: "GA", quantity: 1 }])),
        ]);

        expect(countByStatus(responses)).toEqual({ 201: 6, 409: 14 });
        expect(await bookedQuantity("VIP")).toBe(3);
        expect(await bookedQuantity("GA")).toBe(3);
        expect(await getRemaining("VIP")).toBe(0);
        expect(await getRemaining("GA")).toBe(0);
    });
});
