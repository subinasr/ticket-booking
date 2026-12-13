import { formatUsd, tierLabel } from "../format";
import type { CheckoutState } from "../hooks/useCheckout";

interface CheckoutPanelProps {
    state: CheckoutState;
    canSubmit: boolean;
    onSubmit: () => void;
}

export function CheckoutPanel({ state, canSubmit, onSubmit }: CheckoutPanelProps) {
    const submitting = state.status === "submitting";

    return (
        <section aria-label="Checkout">
            <button type="button" disabled={!canSubmit || submitting} onClick={onSubmit}>
                {submitting ? "Booking…" : "Book tickets"}
            </button>

            {state.status === "error" && <p role="alert">{state.message}</p>}

            {state.status === "success" && (
                <div role="status">
                    <h2>Booking confirmed</h2>
                    <p>Reference: {state.booking.id}</p>
                    <ul>
                        {state.booking.items.map((item) => (
                            <li key={item.tier}>
                                {item.quantity} × {tierLabel(item.tier)}
                            </li>
                        ))}
                    </ul>
                    <p>
                        <strong>Total paid: {formatUsd(state.booking.totalCents)}</strong>
                    </p>
                </div>
            )}
        </section>
    );
}
