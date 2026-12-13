import express from "express";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { bookingsRouter } from "./routes/bookings";
import { healthRouter } from "./routes/health";
import { tiersRouter } from "./routes/tiers";

export function createApp() {
    const app = express();

    app.use(express.json());

    app.use("/health", healthRouter);
    app.use("/api/tiers", tiersRouter);
    app.use("/api/bookings", bookingsRouter);

    app.use(notFoundHandler);
    app.use(errorHandler);

    return app;
}
