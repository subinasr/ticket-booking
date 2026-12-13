import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client, Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runMigrations, runSeeds } from "../../src/db/migrate";
import { adminDatabaseUrl, TEST_DATABASE_URL } from "../config";

// A database of its own, so the runner starts from nothing like a fresh install
const DB_NAME = "ticket_booking_migrate_test";
const dbUrl = (() => {
    const url = new URL(TEST_DATABASE_URL);
    url.pathname = `/${DB_NAME}`;
    return url.toString();
})();

let pool: Pool;
let dir: string;

const write = (name: string, sql: string) => writeFileSync(path.join(dir, name), sql);
const tables = async () =>
    (
        await pool.query<{ table_name: string }>(
            "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
        )
    ).rows.map((r) => r.table_name);

beforeAll(async () => {
    const admin = new Client({ connectionString: adminDatabaseUrl() });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS "${DB_NAME}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${DB_NAME}"`);
    await admin.end();
    pool = new Pool({ connectionString: dbUrl });
});

afterAll(async () => {
    await pool.end();
    const admin = new Client({ connectionString: adminDatabaseUrl() });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS "${DB_NAME}" WITH (FORCE)`);
    await admin.end();
});

beforeEach(async () => {
    await pool.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
    dir = mkdtempSync(path.join(os.tmpdir(), "migrations-"));
});

afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
});

describe("runMigrations", () => {
    it("applies the real migrations to an empty database", async () => {
        const applied = await runMigrations(pool);

        expect(applied).toEqual(["001_init.sql"]);
        expect(await tables()).toEqual(["booking_items", "bookings", "schema_migrations", "tiers"]);
    });

    it("does nothing the second time", async () => {
        await runMigrations(pool);

        expect(await runMigrations(pool)).toEqual([]);
        expect((await pool.query("SELECT count(*)::int AS n FROM schema_migrations")).rows[0].n).toBe(1);
    });

    it("applies only the new migrations, in filename order", async () => {
        write("001_a.sql", "CREATE TABLE a (id INT);");
        await runMigrations(pool, dir);

        write("003_c.sql", "CREATE TABLE c (id INT);");
        write("002_b.sql", "CREATE TABLE b (id INT);");
        const applied = await runMigrations(pool, dir);

        expect(applied).toEqual(["002_b.sql", "003_c.sql"]);
        expect(await tables()).toEqual(["a", "b", "c", "schema_migrations"]);
    });

    it("handles migration files that carry their own BEGIN and COMMIT", async () => {
        write("001_a.sql", "BEGIN;\nCREATE TABLE a (id INT);\nCOMMIT;\n");

        expect(await runMigrations(pool, dir)).toEqual(["001_a.sql"]);
        expect(await tables()).toContain("a");
    });

    it("rolls a failed migration back completely and does not record it", async () => {
        write("001_a.sql", "CREATE TABLE a (id INT);");
        write("002_bad.sql", "CREATE TABLE b (id INT); SELECT * FROM table_that_does_not_exist;");

        await expect(runMigrations(pool, dir)).rejects.toThrow(/002_bad\.sql failed/);

        // 001 stays applied, but nothing from the failed 002 is left behind
        expect(await tables()).toEqual(["a", "schema_migrations"]);
        const { rows } = await pool.query("SELECT name FROM schema_migrations");
        expect(rows.map((r) => r.name)).toEqual(["001_a.sql"]);
    });

    it("retries a migration that failed before once it is fixed", async () => {
        write("001_bad.sql", "SELECT * FROM table_that_does_not_exist;");
        await expect(runMigrations(pool, dir)).rejects.toThrow();

        write("001_bad.sql", "CREATE TABLE fixed (id INT);");

        expect(await runMigrations(pool, dir)).toEqual(["001_bad.sql"]);
    });

    it("two runners starting at once apply each migration exactly once", async () => {
        write("001_a.sql", "CREATE TABLE a (id INT);");
        write("002_b.sql", "CREATE TABLE b (id INT);");

        const results = await Promise.all([runMigrations(pool, dir), runMigrations(pool, dir)]);

        expect(results.flat().sort()).toEqual(["001_a.sql", "002_b.sql"]);
        expect(await tables()).toEqual(["a", "b", "schema_migrations"]);
    });
});

describe("runSeeds", () => {
    it("seeds the tiers, and running it again changes nothing", async () => {
        await runMigrations(pool);

        await runSeeds(pool);
        await pool.query("UPDATE tiers SET remaining = 5 WHERE name = 'VIP'");
        await runSeeds(pool);

        const { rows } = await pool.query("SELECT name, remaining FROM tiers ORDER BY id");
        expect(rows).toEqual([
            { name: "VIP", remaining: 5 },
            { name: "FRONT_ROW", remaining: 200 },
            { name: "GA", remaining: 1000 },
        ]);
    });
});
