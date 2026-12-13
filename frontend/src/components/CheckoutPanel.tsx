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
        <section aria-label="Checkout" className="checkout">
            <button
                type="button"
                className="button button-primary"
                disabled={!canSubmit || submitting}
                onClick={onSubmit}
            >
                {submitting ? "Booking…" : "Book tickets"}
            </button>

            {state.status === "error" && (
                <p role="alert" className="notice notice-error">
                    {state.message}
                </p>
            )}

            {state.status === "success" && (
                <div role="status" className="notice notice-success">
                    <h2 className="notice-title">Booking confirmed</h2>
                    <p className="reference">Reference: {state.booking.id}</p>
                    <ul className="notice-list">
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
