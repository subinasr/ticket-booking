import { CheckoutPanel } from "./components/CheckoutPanel";
import { OrderSummary } from "./components/OrderSummary";
import { TierList } from "./components/TierList";
import { useCheckout } from "./hooks/useCheckout";
import { useOrder } from "./hooks/useOrder";
import { useTiers } from "./hooks/useTiers";

function App() {
    const { tiers, loading, error, reload, refresh } = useTiers();
    const { lines, totalCents, quantityFor, setQuantity, clear } = useOrder(tiers);
    const { state, submit } = useCheckout();

    async function handleSubmit() {
        const result = await submit(lines);
        if (result === null) {
            return;
        }
        if (result.ok) {
            clear();
            await refresh();
        } else if (result.code === "INSUFFICIENT_STOCK") {
            await refresh();
        }
    }

    return (
        <main className="app">
            <h1 className="app-title">Ticket Booking</h1>
            <TierList
                tiers={tiers}
                loading={loading}
                error={error}
                onRetry={reload}
                quantityFor={quantityFor}
                onQuantityChange={(tier, quantity) => setQuantity(tier.name, quantity)}
            />
            {tiers.length > 0 && (
                <>
                    <OrderSummary lines={lines} totalCents={totalCents} />
                    <CheckoutPanel state={state} canSubmit={lines.length > 0} onSubmit={handleSubmit} />
                </>
            )}
        </main>
    );
}

export default App;
