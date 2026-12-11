import { Pool } from "pg";

// match docker-compose.yml to make it work without .env file.
const DEFAULT_DATABASE_URL = "postgres://ticket:ticket@localhost:5432/ticket_booking";

export const pool = new Pool({
    connectionString: process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL,
    max: 10,
});

pool.on("error", (err) => {
    console.error("Unexpected error on idle database client", err);
});
