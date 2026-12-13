import { useCallback, useEffect, useState } from "react";
import { ApiError, getTiers } from "../api/client";
import type { Tier } from "../api/types";

interface TiersState {
    tiers: Tier[];
    loading: boolean;
    error: string | null;
}

export function useTiers() {
    const [state, setState] = useState<TiersState>({ tiers: [], loading: true, error: null });
    const [reloadCount, setReloadCount] = useState(0);

    useEffect(() => {
        let cancelled = false;

        getTiers()
            .then((tiers) => {
                if (!cancelled) {
                    setState({ tiers, loading: false, error: null });
                }
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    const message = err instanceof ApiError ? err.message : "Something went wrong loading tickets.";
                    setState((prev) => ({ ...prev, loading: false, error: message }));
                }
            });

        return () => {
            cancelled = true;
        };
    }, [reloadCount]);

    const reload = useCallback(() => {
        setState((prev) => ({ ...prev, loading: true, error: null }));
        setReloadCount((count) => count + 1);
    }, []);

    return { ...state, reload };
}
