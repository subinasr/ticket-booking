import { ApiError } from "./api/client";
import type { TierName } from "./api/types";
import { tierLabel } from "./format";

// True when the request may have reached the backend and been processed and the outcome is unknown.

export function isAmbiguousFailure(err: unknown): boolean {
    return err instanceof ApiError && (err.code === "NETWORK_ERROR" || err.status >= 500);
}

export function failureMessage(err: unknown): string {
    if (!(err instanceof ApiError)) {
        return "Something went wrong. Please try again.";
    }

    switch (err.code) {
        case "INSUFFICIENT_STOCK": {
            const tier = (err.details as { tier?: TierName } | undefined)?.tier;
            const name = tier === undefined ? "the selected" : tierLabel(tier);
            return `Sorry, there aren't enough ${name} tickets left. Someone else may have booked them first. We've updated the availability, so please adjust your order.`;
        }
        case "PAYMENT_FAILED":
            return "Your payment didn't go through, so no tickets were booked. Please try again.";
        case "NETWORK_ERROR":
            return "We couldn't confirm your booking because the connection dropped. Press Book tickets again, you won't be booked twice.";
        default:
            if (err.status >= 500) {
                return "The server ran into a problem. Press Book tickets again, you won't be booked twice.";
            }
            return err.message;
    }
}
