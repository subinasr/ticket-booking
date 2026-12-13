import { CheckoutPanel } from "./components/CheckoutPanel";
import { OrderSummary } from "./components/OrderSummary";
import { TierList } from "./components/TierList";
import { useCheckout } from "./hooks/useCheckout";
import { useOrder } from "./hooks/useOrder";
import { useTiers } from "./hooks/useTiers";

function App() {
    const { tiers, loading, error, reload } = useTiers();
    const { lines, totalCents, quantityFor, setQuantity } = useOrder(tiers);
    const { state, submit } = useCheckout();

    return (
        <main>
            <h1>Ticket Booking</h1>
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
                    <CheckoutPanel state={state} canSubmit={lines.length > 0} onSubmit={() => submit(lines)} />
                </>
            )}
        </main>
    );
}

export default App;
