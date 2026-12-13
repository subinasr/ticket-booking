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
            {state.status === "success" && <p role="status">Booking confirmed. Reference: {state.booking.id}</p>}
            {state.status === "error" && <p role="alert">{state.message}</p>}
        </section>
    );
}
