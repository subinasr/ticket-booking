import { formatUsd, tierLabel } from "../format";
import type { OrderLine } from "../order";

interface OrderSummaryProps {
    lines: OrderLine[];
    totalCents: number;
}

export function OrderSummary({ lines, totalCents }: OrderSummaryProps) {
    return (
        <section aria-label="Order summary">
            <h2>Your order</h2>
            {lines.length === 0 ? (
                <p>Choose tickets above to start an order.</p>
            ) : (
                <ul>
                    {lines.map((line) => (
                        <li key={line.tier.id}>
                            {line.quantity} × {tierLabel(line.tier.name)} ({formatUsd(line.tier.priceCents)}):{" "}
                            {formatUsd(line.subtotalCents)}
                        </li>
                    ))}
                </ul>
            )}
            <p>
                <strong>Total: {formatUsd(totalCents)}</strong>
            </p>
        </section>
    );
}
