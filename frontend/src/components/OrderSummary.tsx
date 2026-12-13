import { formatUsd, tierLabel } from "../format";
import type { OrderLine } from "../order";

interface OrderSummaryProps {
    lines: OrderLine[];
    totalCents: number;
}

export function OrderSummary({ lines, totalCents }: OrderSummaryProps) {
    return (
        <section aria-label="Order summary" className="card summary">
            <h2 className="summary-title">Your order</h2>
            {lines.length === 0 ? (
                <p className="summary-empty">Choose tickets above to start an order.</p>
            ) : (
                <ul className="summary-lines">
                    {lines.map((line) => (
                        <li key={line.tier.id}>
                            {line.quantity} × {tierLabel(line.tier.name)} ({formatUsd(line.tier.priceCents)}):{" "}
                            {formatUsd(line.subtotalCents)}
                        </li>
                    ))}
                </ul>
            )}
            <p className="summary-total">
                <span>Total</span>
                <span>{formatUsd(totalCents)}</span>
            </p>
        </section>
    );
}
