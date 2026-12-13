import type { TierName } from "./api/types";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function formatUsd(cents: number): string {
    return usd.format(cents / 100);
}

const TIER_LABELS: Record<TierName, string> = {
    VIP: "VIP",
    FRONT_ROW: "Front Row",
    GA: "General Admission",
};

export function tierLabel(name: TierName): string {
    return TIER_LABELS[name];
}
