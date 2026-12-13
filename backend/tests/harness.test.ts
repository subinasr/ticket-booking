import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "../src/db/pool";
import { listTiers } from "../src/services/tiers";
import { closeDb, getRemaining, resetDb, setStock } from "./helpers/db";

describe("test database harness", () => {
    beforeEach(resetDb);
    afterAll(closeDb);

    it("connects to the test database, not the development one", async () => {
        const { rows } = await pool.query<{ current_database: string }>("SELECT current_database()");
        expect(rows[0]!.current_database).toBe("ticket_booking_test");
    });

    it("resets to the seeded catalog", async () => {
        const tiers = await listTiers();
        expect(tiers.map((t) => [t.name, t.priceCents, t.remaining])).toEqual([
            ["VIP", 10000, 100],
            ["FRONT_ROW", 5000, 200],
            ["GA", 1000, 1000],
        ]);
    });

    it("setStock changes a tier and resetDb restores it", async () => {
        await setStock("VIP", 5);
        expect(await getRemaining("VIP")).toBe(5);

        await resetDb();
        expect(await getRemaining("VIP")).toBe(100);
    });

    it("database refuses negative stock", async () => {
        await setStock("VIP", 1);
        await expect(pool.query("UPDATE tiers SET remaining = remaining - 2 WHERE name = 'VIP'")).rejects.toThrow(
            /tiers_remaining_in_range/,
        );
    });
});
