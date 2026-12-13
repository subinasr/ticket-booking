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

const countBookings = async () => (await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM bookings")).rows[0]!.n;

describe("GET /api/tiers", () => {
    it("lists the three tiers with prices and stock, most expensive first", async () => {
        const res = await fetch(`${server.baseUrl}/api/tiers`);
        expect(res.status).toBe(200);

        const { tiers } = (await res.json()) as { tiers: { name: string; priceCents: number; remaining: number }[] };
        expect(tiers.map((t) => [t.name, t.priceCents, t.remaining])).toEqual([
            ["VIP", 10000, 100],
            ["FRONT_ROW", 5000, 200],
            ["GA", 1000, 1000],
        ]);
    });

    it("reflects stock after a booking", async () => {
        await postBooking(server.baseUrl, [{ tier: "GA", quantity: 4 }]);

        const { tiers } = await (await fetch(`${server.baseUrl}/api/tiers`)).json();
        const ga = tiers.find((t: { name: string }) => t.name === "GA");
        expect(ga.remaining).toBe(996);
    });
});

describe("POST /api/bookings: happy path", () => {
    it("books a single tier and returns a confirmed booking", async () => {
        const res = await postBooking(server.baseUrl, [{ tier: "VIP", quantity: 2 }]);
        expect(res.status).toBe(201);

        const { booking } = await res.json();
        expect(booking).toMatchObject({
            status: "CONFIRMED",
            totalCents: 20000,
            items: [{ tier: "VIP", quantity: 2, unitPriceCents: 10000 }],
        });
        expect(booking.id).toMatch(/^[0-9a-f-]{36}$/);
    });

    it("reduces stock only for the booked tier", async () => {
        await postBooking(server.baseUrl, [{ tier: "VIP", quantity: 2 }]);

        expect(await getRemaining("VIP")).toBe(98);
        expect(await getRemaining("FRONT_ROW")).toBe(200);
        expect(await getRemaining("GA")).toBe(1000);
    });

    it("prices a multi-tier booking correctly (2 VIP + 1 Front Row + 3 GA = $280.00)", async () => {
        const res = await postBooking(server.baseUrl, [
            { tier: "VIP", quantity: 2 },
            { tier: "FRONT_ROW", quantity: 1 },
            { tier: "GA", quantity: 3 },
        ]);
        expect(res.status).toBe(201);

        const { booking } = await res.json();
        expect(booking.totalCents).toBe(2 * 10000 + 5000 + 3 * 1000);
        expect(booking.items).toHaveLength(3);
        expect(await getRemaining("VIP")).toBe(98);
        expect(await getRemaining("FRONT_ROW")).toBe(199);
        expect(await getRemaining("GA")).toBe(997);
    });

    it("merges repeated tier lines into one", async () => {
        const res = await postBooking(server.baseUrl, [
            { tier: "GA", quantity: 2 },
            { tier: "GA", quantity: 3 },
        ]);

        const { booking } = await res.json();
        expect(booking.items).toEqual([{ tier: "GA", quantity: 5, unitPriceCents: 1000 }]);
        expect(booking.totalCents).toBe(5000);
        expect(await getRemaining("GA")).toBe(995);
    });

    it("records the user from X-User-Id and defaults to the demo user", async () => {
        const named = await (await postBooking(server.baseUrl, [{ tier: "GA", quantity: 1 }], { userId: "alice" })).json();
        const anonymous = await (await postBooking(server.baseUrl, [{ tier: "GA", quantity: 1 }])).json();

        expect(named.booking.userId).toBe("alice");
        expect(anonymous.booking.userId).toBe("demo-user");
    });

    it("can be fetched afterwards with GET /api/bookings/:id", async () => {
        const created = await (await postBooking(server.baseUrl, [{ tier: "FRONT_ROW", quantity: 2 }])).json();

        const res = await fetch(`${server.baseUrl}/api/bookings/${created.booking.id}`);
        expect(res.status).toBe(200);
        expect((await res.json()).booking).toEqual(created.booking);
    });

    it("lets separate users book different tickets of the same tier", async () => {
        const first = await postBooking(server.baseUrl, [{ tier: "VIP", quantity: 1 }], { userId: "alice" });
        const second = await postBooking(server.baseUrl, [{ tier: "VIP", quantity: 1 }], { userId: "bob" });

        expect([first.status, second.status]).toEqual([201, 201]);
        expect(await getRemaining("VIP")).toBe(98);
        expect(await countBookings()).toBe(2);
    });
});

describe("POST /api/bookings: insufficient stock", () => {
    it("rejects a request for more tickets than remain with 409", async () => {
        await setStock("VIP", 3);

        const res = await postBooking(server.baseUrl, [{ tier: "VIP", quantity: 4 }]);
        expect(res.status).toBe(409);

        const { error } = await res.json();
        expect(error).toMatchObject({
            code: "INSUFFICIENT_STOCK",
            details: { tier: "VIP", requested: 4 },
        });
    });

    it("leaves stock unchanged and creates no booking when rejected", async () => {
        await setStock("VIP", 3);

        await postBooking(server.baseUrl, [{ tier: "VIP", quantity: 4 }]);

        expect(await getRemaining("VIP")).toBe(3);
        expect(await countBookings()).toBe(0);
    });

    it("allows booking exactly the remaining stock, then rejects the next request", async () => {
        await setStock("VIP", 3);

        const exact = await postBooking(server.baseUrl, [{ tier: "VIP", quantity: 3 }]);
        expect(exact.status).toBe(201);
        expect(await getRemaining("VIP")).toBe(0);

        const next = await postBooking(server.baseUrl, [{ tier: "VIP", quantity: 1 }]);
        expect(next.status).toBe(409);
        expect(await getRemaining("VIP")).toBe(0);
    });

    it("never lets stock go negative across repeated requests", async () => {
        await setStock("VIP", 5);

        const statuses: number[] = [];
        for (let i = 0; i < 8; i++) {
            statuses.push((await postBooking(server.baseUrl, [{ tier: "VIP", quantity: 1 }])).status);
        }

        expect(statuses.filter((s) => s === 201)).toHaveLength(5);
        expect(statuses.filter((s) => s === 409)).toHaveLength(3);
        expect(await getRemaining("VIP")).toBe(0);
    });

    it("a sold-out tier does not block other tiers", async () => {
        await setStock("VIP", 0);

        expect((await postBooking(server.baseUrl, [{ tier: "VIP", quantity: 1 }])).status).toBe(409);
        expect((await postBooking(server.baseUrl, [{ tier: "GA", quantity: 1 }])).status).toBe(201);
    });
});

describe("request errors", () => {
    it("returns 400 when the Idempotency-Key header is missing", async () => {
        const res = await fetch(`${server.baseUrl}/api/bookings`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ items: [{ tier: "GA", quantity: 1 }] }),
        });

        expect(res.status).toBe(400);
        expect((await res.json()).error.code).toBe("VALIDATION_ERROR");
        expect(await countBookings()).toBe(0);
    });

    it("returns 400 for an invalid body and books nothing", async () => {
        const res = await postBooking(server.baseUrl, [{ tier: "GA", quantity: 0 }]);

        expect(res.status).toBe(400);
        expect(await getRemaining("GA")).toBe(1000);
    });

    it("returns 400 for malformed JSON", async () => {
        const res = await fetch(`${server.baseUrl}/api/bookings`, {
            method: "POST",
            headers: { "content-type": "application/json", "idempotency-key": "bad-json" },
            body: "{not json",
        });

        expect(res.status).toBe(400);
        expect((await res.json()).error.code).toBe("INVALID_JSON");
    });

    it("returns 404 for an unknown booking and 400 for a malformed id", async () => {
        const unknown = await fetch(`${server.baseUrl}/api/bookings/00000000-0000-4000-8000-000000000000`);
        expect(unknown.status).toBe(404);

        const malformed = await fetch(`${server.baseUrl}/api/bookings/not-a-uuid`);
        expect(malformed.status).toBe(400);
    });

    it("returns 404 for an unknown route", async () => {
        expect((await fetch(`${server.baseUrl}/api/nope`)).status).toBe(404);
    });
});

describe("GET /health", () => {
    it("reports ok when the database is reachable", async () => {
        const res = await fetch(`${server.baseUrl}/health`);
        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ status: "ok" });
    });
});
