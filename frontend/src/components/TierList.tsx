import type { Tier } from "../api/types";
import { formatUsd, tierLabel } from "../format";
import { maxSelectable } from "../order";
import { QuantityStepper } from "./QuantityStepper";

interface TierListProps {
    tiers: Tier[];
    loading: boolean;
    error: string | null;
    onRetry: () => void;
    quantityFor: (tier: Tier) => number;
    onQuantityChange: (tier: Tier, quantity: number) => void;
}

export function TierList({ tiers, loading, error, onRetry, quantityFor, onQuantityChange }: TierListProps) {
    // Keep last known tiers visible while a reload is in progress
    if (loading && tiers.length === 0) {
        return <p role="status">Loading tickets…</p>;
    }

    if (error !== null && tiers.length === 0) {
        return (
            <div role="alert">
                <p>{error}</p>
                <button type="button" onClick={onRetry}>
                    Try again
                </button>
            </div>
        );
    }

    return (
        <>
            {error !== null && <p role="alert">Couldn't refresh availability, showing the last known numbers.</p>}
            <ul aria-label="Ticket tiers">
                {tiers.map((tier) => (
                    <li key={tier.id}>
                        <h2>{tierLabel(tier.name)}</h2>
                        <p>{formatUsd(tier.priceCents)}</p>
                        <p>{tier.remaining === 0 ? "Sold out" : `${tier.remaining} left`}</p>
                        <QuantityStepper
                            label={tierLabel(tier.name)}
                            value={quantityFor(tier)}
                            max={maxSelectable(tier)}
                            onChange={(quantity) => onQuantityChange(tier, quantity)}
                        />
                    </li>
                ))}
            </ul>
        </>
    );
}
