import express from "express";
import { healthRouter } from "./routes/health";
import { tiersRouter } from "./routes/tiers";

export function createApp() {
    const app = express();

    app.use(express.json());

    app.use("/health", healthRouter);
    app.use("/api/tiers", tiersRouter);

    return app;
}
