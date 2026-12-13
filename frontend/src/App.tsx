import { TierList } from "./components/TierList";
import { useTiers } from "./hooks/useTiers";

function App() {
    const { tiers, loading, error, reload } = useTiers();

    return (
        <main>
            <h1>Ticket Booking</h1>
            <TierList tiers={tiers} loading={loading} error={error} onRetry={reload} />
        </main>
    );
}

export default App;
