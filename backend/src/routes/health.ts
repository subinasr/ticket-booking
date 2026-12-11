import { Router } from "express";
import { pool } from "../db/pool";

export const healthRouter = Router();

// 503 when the database can't be reached
healthRouter.get("/", async (_req, res) => {
    try {
        await pool.query("SELECT 1");
        res.json({ status: "ok" });
    } catch {
        res.status(503).json({ status: "unavailable" });
    }
});
