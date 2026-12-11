import type { PoolClient } from "pg";
import { pool } from "./pool";

/*
 * Runs `work` inside a database transaction.
 * - If `work` resolves, the transaction is committed and its result returned.
 * - If `work` throws, the transaction is rolled back and the error is rethrown.
 */
export async function withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const result = await work(client);
        await client.query("COMMIT");
        return result;
    } catch (err) {
        try {
            await client.query("ROLLBACK");
        } catch (rollbackErr) {
            console.error("Failed to roll back transaction", rollbackErr);
        }
        throw err;
    } finally {
        // releasing connection even on failure
        client.release();
    }
}
