import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Pool } from "pg";

// Same relative layout whether running from src/db (tsx) or dist/db (compiled)
const MIGRATIONS_DIR = path.join(__dirname, "../../migrations");
const SEEDS_DIR = path.join(__dirname, "../../seeds");

// Arbitrary constant: instances starting at the same time take turns instead of racing
const ADVISORY_LOCK_ID = 7_274_001;

function sqlFiles(dir: string): string[] {
    return readdirSync(dir)
        .filter((file) => file.endsWith(".sql"))
        .sort();
}

// Migration files wrap themselves in BEGIN/COMMIT so they are safe to run with psql.
// The runner supplies its own transaction so a migration and its bookkeeping row commit together.
function withoutTransactionControl(sql: string): string {
    return sql.replace(/^\s*(BEGIN|COMMIT);\s*$/gim, "");
}

// Applies every migration that has not run yet, in filename order. Returns the names it applied.
export async function runMigrations(pool: Pool, dir: string = MIGRATIONS_DIR): Promise<string[]> {
    const client = await pool.connect();
    try {
        await client.query("SELECT pg_advisory_lock($1)", [ADVISORY_LOCK_ID]);
        await client.query(
            `CREATE TABLE IF NOT EXISTS schema_migrations (
                name       TEXT        PRIMARY KEY,
                applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )`,
        );

        const { rows } = await client.query<{ name: string }>("SELECT name FROM schema_migrations");
        const applied = new Set(rows.map((row) => row.name));

        const newlyApplied: string[] = [];
        for (const file of sqlFiles(dir)) {
            if (applied.has(file)) {
                continue;
            }

            try {
                await client.query("BEGIN");
                await client.query(withoutTransactionControl(readFileSync(path.join(dir, file), "utf8")));
                await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
                await client.query("COMMIT");
            } catch (err) {
                await client.query("ROLLBACK").catch(() => undefined);
                throw new Error(`Migration ${file} failed: ${err instanceof Error ? err.message : String(err)}`, {
                    cause: err,
                });
            }
            newlyApplied.push(file);
        }
        return newlyApplied;
    } finally {
        await client.query("SELECT pg_advisory_unlock($1)", [ADVISORY_LOCK_ID]).catch(() => undefined);
        client.release();
    }
}

// Seeds are written to be safe to run repeatedly, so they run every time and are not tracked.
export async function runSeeds(pool: Pool, dir: string = SEEDS_DIR): Promise<string[]> {
    const ran: string[] = [];
    for (const file of sqlFiles(dir)) {
        await pool.query(readFileSync(path.join(dir, file), "utf8"));
        ran.push(file);
    }
    return ran;
}
