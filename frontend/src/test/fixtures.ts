import { HttpResponse, http } from "msw";
import type { Booking, Tier } from "../api/types";

export function makeTiers(overrides: Partial<Record<Tier["name"], number>> = {}): Tier[] {
    return [
        { id: 1, name: "VIP", priceCents: 10000, total: 100, remaining: overrides.VIP ?? 100 },
        { id: 2, name: "FRONT_ROW", priceCents: 5000, total: 200, remaining: overrides.FRONT_ROW ?? 200 },
        { id: 3, name: "GA", priceCents: 1000, total: 1000, remaining: overrides.GA ?? 1000 },
    ];
}

export function makeBooking(overrides: Partial<Booking> = {}): Booking {
    return {
        id: "3391f5fe-55e7-4d24-9487-de66aedcae53",
        userId: "demo-user",
        status: "CONFIRMED",
        totalCents: 20000,
        idempotencyKey: "key",
        items: [{ tier: "VIP", quantity: 2, unitPriceCents: 10000 }],
        ...overrides,
    };
}

export const tiersHandler = (tiers: Tier[] = makeTiers()) =>
    http.get("/api/tiers", () => HttpResponse.json({ tiers }));

export const errorBody = (code: string, message: string, details?: unknown) => ({
    error: { code, message, details },
});
