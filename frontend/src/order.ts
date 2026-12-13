import type { BookingItemRequest, Tier, TierName } from "./api/types";

export const MAX_QUANTITY_PER_TIER = 10;

export type Quantities = Partial<Record<TierName, number>>;

export interface OrderLine {
    tier: Tier;
    quantity: number;
    subtotalCents: number;
}

export function maxSelectable(tier: Tier): number {
    return Math.min(MAX_QUANTITY_PER_TIER, tier.remaining);
}

export function effectiveQuantity(tier: Tier, quantities: Quantities): number {
    const selected = quantities[tier.name] ?? 0;
    return Math.max(0, Math.min(selected, maxSelectable(tier)));
}

export function buildOrderLines(tiers: Tier[], quantities: Quantities): OrderLine[] {
    return tiers
        .map((tier) => {
            const quantity = effectiveQuantity(tier, quantities);
            return { tier, quantity, subtotalCents: quantity * tier.priceCents };
        })
        .filter((line) => line.quantity > 0);
}

export function orderTotalCents(lines: OrderLine[]): number {
    return lines.reduce((sum, line) => sum + line.subtotalCents, 0);
}

export function toRequestItems(lines: OrderLine[]): BookingItemRequest[] {
    return lines.map((line) => ({ tier: line.tier.name, quantity: line.quantity }));
}
