import { useCallback, useRef, useState } from "react";
import { ApiError, createBooking } from "../api/client";
import { newIdempotencyKey } from "../api/idempotency";
import type { ApiErrorCode, Booking } from "../api/types";
import { failureMessage, isAmbiguousFailure } from "../checkout";
import { toRequestItems, type OrderLine } from "../order";

export type CheckoutState =
    | { status: "idle" }
    | { status: "submitting" }
    | { status: "success"; booking: Booking }
    | { status: "error"; message: string };

export type CheckoutResult = { ok: true } | { ok: false; code: ApiErrorCode | null };

export function useCheckout() {
    const [state, setState] = useState<CheckoutState>({ status: "idle" });

    const attempt = useRef<{ key: string; signature: string } | null>(null);
    // using ref so a second click in the same tick is ignored before React re-renders
    const inFlight = useRef(false);

    const submit = useCallback(async (lines: OrderLine[]): Promise<CheckoutResult | null> => {
        if (inFlight.current || lines.length === 0) {
            return null;
        }
        inFlight.current = true;

        const items = toRequestItems(lines);
        const signature = JSON.stringify(items);
        // Retrying the same order keeps its key. A changed order is a new attempt with a new key.
        if (attempt.current?.signature !== signature) {
            attempt.current = { key: newIdempotencyKey(), signature };
        }
        const { key } = attempt.current;

        setState({ status: "submitting" });
        try {
            const { booking } = await createBooking(items, key);
            attempt.current = null;
            setState({ status: "success", booking });
            return { ok: true };
        } catch (err) {
            if (!isAmbiguousFailure(err)) {
                attempt.current = null;
            }
            setState({ status: "error", message: failureMessage(err) });
            return { ok: false, code: err instanceof ApiError ? err.code : null };
        } finally {
            inFlight.current = false;
        }
    }, []);

    return { state, submit };
}
