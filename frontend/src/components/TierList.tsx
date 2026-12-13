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

const LOW_STOCK_THRESHOLD = 10;

export function TierList({ tiers, loading, error, onRetry, quantityFor, onQuantityChange }: TierListProps) {
    // Keep last known tiers visible while a reload is in progress
    if (loading && tiers.length === 0) {
        return (
            <p role="status" className="status-text">
                Loading tickets…
            </p>
        );
    }

    if (error !== null && tiers.length === 0) {
        return (
            <div role="alert" className="notice notice-error notice-action">
                <p>{error}</p>
                <button type="button" className="button button-secondary" onClick={onRetry}>
                    Try again
                </button>
            </div>
        );
    }

    return (
        <>
            {error !== null && (
                <p role="alert" className="notice notice-error">
                    Couldn't refresh availability, showing the last known numbers.
                </p>
            )}
            <ul aria-label="Ticket tiers" className="tier-list">
                {tiers.map((tier) => {
                    const soldOut = tier.remaining === 0;
                    const low = !soldOut && tier.remaining <= LOW_STOCK_THRESHOLD;

                    return (
                        <li key={tier.id} className={`card tier-card${soldOut ? " is-sold-out" : ""}`}>
                            <h2 className="tier-name">{tierLabel(tier.name)}</h2>
                            <p className="tier-price">{formatUsd(tier.priceCents)}</p>
                            <p className={`tier-stock${soldOut ? " is-sold-out" : low ? " is-low" : ""}`}>
                                {soldOut ? "Sold out" : `${tier.remaining} left`}
                            </p>
                            <QuantityStepper
                                label={tierLabel(tier.name)}
                                value={quantityFor(tier)}
                                max={maxSelectable(tier)}
                                onChange={(quantity) => onQuantityChange(tier, quantity)}
                            />
                        </li>
                    );
                })}
            </ul>
        </>
    );
}
