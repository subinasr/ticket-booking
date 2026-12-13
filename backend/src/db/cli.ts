import { runMigrations, runSeeds } from "./migrate";
import { pool } from "./pool";

const USAGE = "Usage: db <migrate | seed | setup>";

async function main(command: string | undefined): Promise<void> {
    if (command !== "migrate" && command !== "seed" && command !== "setup") {
        throw new Error(USAGE);
    }

    if (command === "migrate" || command === "setup") {
        const applied = await runMigrations(pool);
        console.log(applied.length > 0 ? `Applied migrations: ${applied.join(", ")}` : "No pending migrations");
    }
    if (command === "seed" || command === "setup") {
        const seeds = await runSeeds(pool);
        console.log(`Ran seeds: ${seeds.join(", ")}`);
    }
}

main(process.argv[2])
    .catch((err) => {
        console.error(err instanceof Error ? err.message : err);
        process.exitCode = 1;
    })
    .finally(() => pool.end());
