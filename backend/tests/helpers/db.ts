import { readFileSync } from "node:fs";
import path from "node:path";
import { pool } from "../../src/db/pool";

const seedSql = readFileSync(path.join(__dirname, "../../seeds/001_tiers.sql"), "utf8");

export async function resetDb(): Promise<void> {
    await pool.query("TRUNCATE bookings, booking_items, tiers RESTART IDENTITY CASCADE");
    await pool.query(seedSql);
}

export async function setStock(tier: string, quantity: number): Promise<void> {
    await pool.query("UPDATE tiers SET total = $1, remaining = $1 WHERE name = $2", [quantity, tier]);
}

export async function getRemaining(tier: string): Promise<number> {
    const { rows } = await pool.query<{ remaining: number }>("SELECT remaining FROM tiers WHERE name = $1", [tier]);
    return rows[0]!.remaining;
}

export async function closeDb(): Promise<void> {
    await pool.end();
}
