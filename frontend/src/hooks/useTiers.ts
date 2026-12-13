import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, getTiers } from "../api/client";
import type { Tier } from "../api/types";

const POLL_INTERVAL_MS = 10_000;

interface TiersState {
    tiers: Tier[];
    loading: boolean;
    error: string | null;
}

type LoadResult = { tiers: Tier[] } | { error: string };

async function loadTiers(): Promise<LoadResult> {
    try {
        return { tiers: await getTiers() };
    } catch (err) {
        return { error: err instanceof ApiError ? err.message : "Something went wrong loading tickets." };
    }
}

function applyResult(prev: TiersState, result: LoadResult): TiersState {
    if ("tiers" in result) {
        return { tiers: result.tiers, loading: false, error: null };
    }
    return { ...prev, loading: false, error: result.error };
}

export function useTiers() {
    const [state, setState] = useState<TiersState>({ tiers: [], loading: true, error: null });
    // Only the most recent request updates the state
    const latestRequest = useRef(0);

    useEffect(() => {
        let active = true;

        const poll = () => {
            const requestId = ++latestRequest.current;
            void loadTiers().then((result) => {
                if (active && requestId === latestRequest.current) {
                    setState((prev) => applyResult(prev, result));
                }
            });
        };

        poll();
        const timer = setInterval(() => {
            if (!document.hidden) {
                poll();
            }
        }, POLL_INTERVAL_MS);

        return () => {
            active = false;
            clearInterval(timer);
        };
    }, []);

    const refresh = useCallback(async () => {
        const requestId = ++latestRequest.current;
        const result = await loadTiers();
        if (requestId === latestRequest.current) {
            setState((prev) => applyResult(prev, result));
        }
    }, []);

    const reload = useCallback(() => {
        setState((prev) => ({ ...prev, loading: true, error: null }));
        void refresh();
    }, [refresh]);

    return { ...state, reload, refresh };
}
