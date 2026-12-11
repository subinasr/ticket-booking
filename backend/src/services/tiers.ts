import { pool } from "../db/pool";

export interface Tier {
    id: number;
    name: string;
    priceCents: number;
    total: number;
    remaining: number;
}

export async function listTiers(): Promise<Tier[]> {
    const { rows } = await pool.query<{
        id: number;
        name: string;
        price_cents: number;
        total: number;
        remaining: number;
    }>("SELECT id, name, price_cents, total, remaining FROM tiers ORDER BY price_cents DESC");

    return rows.map((row) => ({
        id: row.id,
        name: row.name,
        priceCents: row.price_cents,
        total: row.total,
        remaining: row.remaining,
    }));
}
