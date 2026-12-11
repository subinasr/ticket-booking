import { Router } from "express";
import { listTiers } from "../services/tiers";

export const tiersRouter = Router();

tiersRouter.get("/", async (_req, res) => {
    const tiers = await listTiers();
    res.json({ tiers });
});
