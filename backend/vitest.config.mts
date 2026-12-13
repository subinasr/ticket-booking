import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        include: ["tests/**/*.test.ts"],
        globalSetup: ["./tests/globalSetup.ts"],
        setupFiles: ["./tests/setupEnv.ts"],
        fileParallelism: false,
        testTimeout: 30_000,
    },
});
