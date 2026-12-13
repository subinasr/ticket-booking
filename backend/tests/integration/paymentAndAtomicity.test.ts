import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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

afterEach(() => {
    vi.unstubAllEnvs();
});

const failPayments = () => vi.stubEnv("PAYMENT_FAILURE_RATE", "1");

const line = (tier: string, quantity = 1) => ({ tier, quantity });

const countRows = async (table: "bookings" | "booking_items") =>
    (await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table}`)).rows[0]!.n;

async function bookingStatuses(): Promise<string[]> {
    const { rows } = await pool.query<{ status: string }>("SELECT status FROM bookings ORDER BY created_at");
    return rows.map((r) => r.status);
}

// For one tier: tickets still held by bookings that were not released
async function heldQuantity(tier: string): Promise<number> {
    const { rows } = await pool.query<{ held: number }>(
        `SELECT COALESCE(SUM(bi.quantity), 0)::int AS held
         FROM booking_items bi
         JOIN bookings b ON b.id = bi.booking_id
         JOIN tiers t ON t.id = bi.tier_id
         WHERE t.name = $1 AND b.status <> 'FAILED'`,
        [tier],
    );
    return rows[0]!.held;
}

const statusCounts = (responses: Response[]) =>
    responses.reduce<Record<number, number>>((acc, res) => {
        acc[res.status] = (acc[res.status] ?? 0) + 1;
        return acc;
    }, {});

describe("successful payment", () => {
    it("marks the booking CONFIRMED in the database", async () => {
        await postBooking(server.baseUrl, [line("VIP", 2)]);

        expect(await bookingStatuses()).toEqual(["CONFIRMED"]);
    });
});

describe("payment failure", () => {
    it("returns 402 with the booking id", async () => {
        failPayments();

        const res = await postBooking(server.baseUrl, [line("VIP", 2)]);

        expect(res.status).toBe(402);
        const { error } = await res.json();
        expect(error.code).toBe("PAYMENT_FAILED");
        expect(error.details.bookingId).toMatch(/^[0-9a-f-]{36}$/);
    });

    it("restores the stock", async () => {
        failPayments();

        await postBooking(server.baseUrl, [line("VIP", 2)]);

        expect(await getRemaining("VIP")).toBe(100);
    });

    it("marks the booking FAILED and keeps it for the record", async () => {
        failPayments();

        const res = await postBooking(server.baseUrl, [line("VIP", 2)]);
        const { bookingId } = (await res.json()).error.details;

        expect(await bookingStatuses()).toEqual(["FAILED"]);
        const stored = await (await fetch(`${server.baseUrl}/api/bookings/${bookingId}`)).json();
        expect(stored.booking).toMatchObject({ status: "FAILED", totalCents: 20000 });
    });

    it("restores every tier of a multi-tier booking", async () => {
        failPayments();

        await postBooking(server.baseUrl, [line("VIP", 1), line("FRONT_ROW", 2), line("GA", 3)]);

        expect(await getRemaining("VIP")).toBe(100);
        expect(await getRemaining("FRONT_ROW")).toBe(200);
        expect(await getRemaining("GA")).toBe(1000);
    });

    it("restores the stock only once when the same key is retried", async () => {
        failPayments();
        await postBooking(server.baseUrl, [line("VIP", 2)], { key: "failed-once" });

        const retry = await postBooking(server.baseUrl, [line("VIP", 2)], { key: "failed-once" });

        expect(retry.status).toBe(402);
        expect(await getRemaining("VIP")).toBe(100);
        expect(await countRows("bookings")).toBe(1);
    });

    it("lets the user try again with a new key once payment works", async () => {
        failPayments();
        await postBooking(server.baseUrl, [line("VIP", 2)], { key: "attempt-1" });

        vi.stubEnv("PAYMENT_FAILURE_RATE", "0");
        const retry = await postBooking(server.baseUrl, [line("VIP", 2)], { key: "attempt-2" });

        expect(retry.status).toBe(201);
        expect(await getRemaining("VIP")).toBe(98);
        expect(await bookingStatuses()).toEqual(["FAILED", "CONFIRMED"]);
    });

    it("gives the tickets back so the next customer can buy them", async () => {
        await setStock("VIP", 1);
        failPayments();
        expect((await postBooking(server.baseUrl, [line("VIP")])).status).toBe(402);

        vi.stubEnv("PAYMENT_FAILURE_RATE", "0");
        expect((await postBooking(server.baseUrl, [line("VIP")])).status).toBe(201);
    });

    it("30 concurrent requests that all fail payment leave the stock fully restored", async () => {
        await setStock("VIP", 10);
        failPayments();

        const responses = await Promise.all(
            Array.from({ length: 30 }, () => postBooking(server.baseUrl, [line("VIP")])),
        );

        // Some are rejected for lack of stock while others hold tickets pending payment failure
        expect(responses.every((r) => r.status === 402 || r.status === 409)).toBe(true);
        expect(await getRemaining("VIP")).toBe(10);
        expect(await heldQuantity("VIP")).toBe(0);
        expect((await bookingStatuses()).every((s) => s === "FAILED")).toBe(true);
    });

    it("with half the payments failing, tickets sold plus tickets left always equals the stock", async () => {
        await setStock("VIP", 10);
        vi.stubEnv("PAYMENT_FAILURE_RATE", "0.5");

        await Promise.all(Array.from({ length: 100 }, () => postBooking(server.baseUrl, [line("VIP")])));

        expect(await getRemaining("VIP")).toBeGreaterThanOrEqual(0);
        expect((await heldQuantity("VIP")) + (await getRemaining("VIP"))).toBe(10);
    });
});

describe("booking is all-or-nothing", () => {
    it("takes nothing when the second tier is short (VIP available, GA not)", async () => {
        await setStock("VIP", 10);
        await setStock("GA", 1);

        const res = await postBooking(server.baseUrl, [line("VIP", 2), line("GA", 5)]);

        expect(res.status).toBe(409);
        expect((await res.json()).error.details).toMatchObject({ tier: "GA", requested: 5 });
        expect(await getRemaining("VIP")).toBe(10);
        expect(await getRemaining("GA")).toBe(1);
    });

    it("takes nothing when the first tier is short, whatever order the client lists them", async () => {
        await setStock("VIP", 1);
        await setStock("GA", 10);

        const res = await postBooking(server.baseUrl, [line("GA", 2), line("VIP", 5)]);

        expect(res.status).toBe(409);
        expect(await getRemaining("VIP")).toBe(1);
        expect(await getRemaining("GA")).toBe(10);
    });

    it("takes nothing from two tiers when only the third is short", async () => {
        await setStock("GA", 0);

        const res = await postBooking(server.baseUrl, [line("VIP", 1), line("FRONT_ROW", 1), line("GA", 1)]);

        expect(res.status).toBe(409);
        expect(await getRemaining("VIP")).toBe(100);
        expect(await getRemaining("FRONT_ROW")).toBe(200);
    });

    it("leaves no booking or items behind when rejected", async () => {
        await setStock("GA", 0);

        await postBooking(server.baseUrl, [line("VIP", 2), line("GA", 1)]);

        expect(await countRows("bookings")).toBe(0);
        expect(await countRows("booking_items")).toBe(0);
    });

    it("an unknown tier in a multi-tier request books nothing", async () => {
        const res = await postBooking(server.baseUrl, [line("VIP", 1), line("BALCONY", 1)]);

        expect(res.status).toBe(400);
        expect(await getRemaining("VIP")).toBe(100);
        expect(await countRows("bookings")).toBe(0);
    });

    it("under concurrency, failed multi-tier requests never leak stock from the other tier", async () => {
        await setStock("VIP", 100);
        await setStock("GA", 5);

        // 30 requests each want 1 VIP + 1 GA, but only 5 GA exist
        const responses = await Promise.all(
            Array.from({ length: 30 }, () => postBooking(server.baseUrl, [line("VIP"), line("GA")])),
        );

        expect(statusCounts(responses)).toEqual({ 201: 5, 409: 25 });
        expect(await getRemaining("GA")).toBe(0);
        expect(await getRemaining("VIP")).toBe(95);
        expect(await heldQuantity("VIP")).toBe(5);
    });
});
