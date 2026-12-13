import { OrderSummary } from "./components/OrderSummary";
import { TierList } from "./components/TierList";
import { useOrder } from "./hooks/useOrder";
import { useTiers } from "./hooks/useTiers";

function App() {
    const { tiers, loading, error, reload } = useTiers();
    const { lines, totalCents, quantityFor, setQuantity } = useOrder(tiers);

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
            {tiers.length > 0 && <OrderSummary lines={lines} totalCents={totalCents} />}
        </main>
    );
}

export default App;
