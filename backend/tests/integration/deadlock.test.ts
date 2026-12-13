import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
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

const line = (tier: string) => ({ tier, quantity: 1 });

const statusCounts = (responses: Response[]) =>
    responses.reduce<Record<number, number>>((acc, res) => {
        acc[res.status] = (acc[res.status] ?? 0) + 1;
        return acc;
    }, {});

// If two requests lock tiers in opposite orders (A then B, B then A) they wait on each
// other forever and Postgres aborts one of them, which would show up here as a 500.
describe("multi-tier bookings in opposite orders do not deadlock", () => {
    it("100 simultaneous requests alternating VIP→GA and GA→VIP all succeed", async () => {
        await setStock("VIP", 1000);
        await setStock("GA", 1000);

        const responses = await Promise.all(
            Array.from({ length: 100 }, (_, i) =>
                postBooking(server.baseUrl, i % 2 === 0 ? [line("VIP"), line("GA")] : [line("GA"), line("VIP")]),
            ),
        );

        expect(statusCounts(responses)).toEqual({ 201: 100 });
        expect(await getRemaining("VIP")).toBe(900);
        expect(await getRemaining("GA")).toBe(900);
    });

    it("every ordering of all three tiers succeeds together", async () => {
        const orders = [
            ["VIP", "FRONT_ROW", "GA"],
            ["VIP", "GA", "FRONT_ROW"],
            ["FRONT_ROW", "VIP", "GA"],
            ["FRONT_ROW", "GA", "VIP"],
            ["GA", "VIP", "FRONT_ROW"],
            ["GA", "FRONT_ROW", "VIP"],
        ];
        for (const tier of ["VIP", "FRONT_ROW", "GA"]) {
            await setStock(tier, 1000);
        }

        // 20 requests per ordering
        const responses = await Promise.all(
            orders.flatMap((order) => Array.from({ length: 20 }, () => postBooking(server.baseUrl, order.map(line)))),
        );

        expect(statusCounts(responses)).toEqual({ 201: 120 });
        for (const tier of ["VIP", "FRONT_ROW", "GA"]) {
            expect(await getRemaining(tier)).toBe(880);
        }
    });

    it("limited stock: exactly as many bookings succeed as there are tickets, the rest get 409, none fail", async () => {
        await setStock("VIP", 10);
        await setStock("GA", 10);

        const responses = await Promise.all(
            Array.from({ length: 60 }, (_, i) =>
                postBooking(server.baseUrl, i % 2 === 0 ? [line("VIP"), line("GA")] : [line("GA"), line("VIP")]),
            ),
        );

        expect(statusCounts(responses)).toEqual({ 201: 10, 409: 50 });
        expect(await getRemaining("VIP")).toBe(0);
        expect(await getRemaining("GA")).toBe(0);
    });
});
