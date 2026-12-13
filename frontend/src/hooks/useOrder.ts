import { useCallback, useMemo, useState } from "react";
import type { Tier, TierName } from "../api/types";
import { buildOrderLines, effectiveQuantity, maxSelectable, orderTotalCents, type Quantities } from "../order";

export function useOrder(tiers: Tier[]) {
    const [quantities, setQuantities] = useState<Quantities>({});

    const setQuantity = useCallback(
        (name: TierName, quantity: number) => {
            const tier = tiers.find((t) => t.name === name);
            if (tier === undefined) {
                return;
            }
            const clamped = Math.max(0, Math.min(quantity, maxSelectable(tier)));
            setQuantities((prev) => ({ ...prev, [name]: clamped }));
        },
        [tiers],
    );

    const clear = useCallback(() => setQuantities({}), []);

    const lines = useMemo(() => buildOrderLines(tiers, quantities), [tiers, quantities]);
    const totalCents = orderTotalCents(lines);

    const quantityFor = useCallback((tier: Tier) => effectiveQuantity(tier, quantities), [quantities]);

    return { lines, totalCents, quantityFor, setQuantity, clear };
}
