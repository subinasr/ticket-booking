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

const statusCounts = (responses: Response[]) =>
    responses.reduce<Record<number, number>>((acc, res) => {
        acc[res.status] = (acc[res.status] ?? 0) + 1;
        return acc;
    }, {});

const vip = (quantity = 1) => [{ tier: "VIP", quantity }];

describe("replaying the same request", () => {
    it("returns the original booking with 200 instead of booking again", async () => {
        const first = await postBooking(server.baseUrl, vip(2), { key: "key-1", userId: "alice" });
        const second = await postBooking(server.baseUrl, vip(2), { key: "key-1", userId: "alice" });

        expect(first.status).toBe(201);
        expect(second.status).toBe(200);
        expect(await second.json()).toEqual(await first.json());
    });

    it("takes stock and creates a booking only once", async () => {
        for (let i = 0; i < 3; i++) {
            await postBooking(server.baseUrl, vip(2), { key: "key-1", userId: "alice" });
        }

        expect(await getRemaining("VIP")).toBe(98);
        expect(await countBookings()).toBe(1);
    });

    it("still returns the booking after the tier has sold out", async () => {
        await setStock("VIP", 1);

        const first = await postBooking(server.baseUrl, vip(), { key: "last-one", userId: "alice" });
        const other = await postBooking(server.baseUrl, vip(), { userId: "bob" });
        const retry = await postBooking(server.baseUrl, vip(), { key: "last-one", userId: "alice" });

        expect(first.status).toBe(201);
        expect(other.status).toBe(409);
        expect(retry.status).toBe(200);
        expect((await retry.json()).booking.id).toBe((await first.json()).booking.id);
    });

    it("replays a multi-tier booking with all of its items", async () => {
        const items = [
            { tier: "VIP", quantity: 1 },
            { tier: "GA", quantity: 3 },
        ];
        const first = await (await postBooking(server.baseUrl, items, { key: "multi" })).json();
        const replay = await (await postBooking(server.baseUrl, items, { key: "multi" })).json();

        expect(replay.booking.items).toHaveLength(2);
        expect(replay).toEqual(first);
    });
});

describe("concurrent requests with the same key", () => {
    it("10 simultaneous retries for the LAST ticket: one booking, everyone gets it, nobody gets 409", async () => {
        await setStock("VIP", 1);

        const responses = await Promise.all(
            Array.from({ length: 10 }, () => postBooking(server.baseUrl, vip(), { key: "double-click", userId: "alice" })),
        );

        expect(statusCounts(responses)).toEqual({ 201: 1, 200: 9 });
        const ids = new Set(await Promise.all(responses.map(async (r) => (await r.json()).booking.id)));
        expect(ids.size).toBe(1);
        expect(await getRemaining("VIP")).toBe(0);
        expect(await countBookings()).toBe(1);
    });

    it("20 simultaneous retries with plenty of stock still book only once", async () => {
        const responses = await Promise.all(
            Array.from({ length: 20 }, () => postBooking(server.baseUrl, vip(3), { key: "retry-storm", userId: "alice" })),
        );

        expect(statusCounts(responses)).toEqual({ 201: 1, 200: 19 });
        expect(await getRemaining("VIP")).toBe(97);
        expect(await countBookings()).toBe(1);
    });

    it("different keys racing together are independent bookings", async () => {
        await setStock("VIP", 5);

        // 10 distinct keys, each sent twice, 5 tickets: 5 keys win, and each winner's duplicate replays it
        const responses = await Promise.all(
            Array.from({ length: 20 }, (_, i) => postBooking(server.baseUrl, vip(), { key: `key-${i % 10}` })),
        );

        const counts = statusCounts(responses);
        expect(counts[201]).toBe(5);
        expect(counts[200]).toBe(5);
        expect(counts[409]).toBe(10);
        expect(await getRemaining("VIP")).toBe(0);
        expect(await countBookings()).toBe(5);
    });
});

describe("a key reused for a different request", () => {
    it.each([
        ["a different quantity", vip(2), "alice"],
        ["a different tier", [{ tier: "GA", quantity: 1 }], "alice"],
        ["a different user", vip(1), "bob"],
    ])("is rejected with 422 for %s and takes no stock", async (_name, items, userId) => {
        await postBooking(server.baseUrl, vip(1), { key: "shared-key", userId: "alice" });
        const before = [await getRemaining("VIP"), await getRemaining("GA")];

        const res = await postBooking(server.baseUrl, items, { key: "shared-key", userId });

        expect(res.status).toBe(422);
        expect((await res.json()).error.code).toBe("IDEMPOTENCY_KEY_REUSED");
        expect([await getRemaining("VIP"), await getRemaining("GA")]).toEqual(before);
        expect(await countBookings()).toBe(1);
    });
});

describe("different keys", () => {
    it("create separate bookings even for identical requests", async () => {
        const a = await (await postBooking(server.baseUrl, vip(), { key: "a", userId: "alice" })).json();
        const b = await (await postBooking(server.baseUrl, vip(), { key: "b", userId: "alice" })).json();

        expect(a.booking.id).not.toBe(b.booking.id);
        expect(await getRemaining("VIP")).toBe(98);
        expect(await countBookings()).toBe(2);
    });
});

describe("a rejected request does not use up its key", () => {
    it("the same key can succeed after stock becomes available", async () => {
        await setStock("VIP", 0);
        const rejected = await postBooking(server.baseUrl, vip(), { key: "try-again" });
        expect(rejected.status).toBe(409);
        expect(await countBookings()).toBe(0);

        await setStock("VIP", 5);
        const retry = await postBooking(server.baseUrl, vip(), { key: "try-again" });
        expect(retry.status).toBe(201);
        expect(await getRemaining("VIP")).toBe(4);
    });
});
