import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "pg";
import { adminDatabaseUrl, TEST_DATABASE_URL, testDatabaseName } from "./config";

const migrationSql = readFileSync(path.join(__dirname, "../migrations/001_init.sql"), "utf8");

async function withAdmin<T>(work: (admin: Client) => Promise<T>): Promise<T> {
    const admin = new Client({ connectionString: adminDatabaseUrl() });
    await admin.connect();
    try {
        return await work(admin);
    } finally {
        await admin.end();
    }
}

// Runs once before all test files
export async function setup() {
    const name = testDatabaseName();
    await withAdmin(async (admin) => {
        await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
        await admin.query(`CREATE DATABASE "${name}"`);
    });

    const db = new Client({ connectionString: TEST_DATABASE_URL });
    await db.connect();
    try {
        await db.query(migrationSql);
    } finally {
        await db.end();
    }
}

// Runs once after all test files.
export async function teardown() {
    await withAdmin((admin) => admin.query(`DROP DATABASE IF EXISTS "${testDatabaseName()}" WITH (FORCE)`));
}
