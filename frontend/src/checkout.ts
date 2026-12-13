import { ApiError } from "./api/client";

// True when the request may have reached the backend and been processed and the outcome is unknown.

export function isAmbiguousFailure(err: unknown): boolean {
    return err instanceof ApiError && (err.code === "NETWORK_ERROR" || err.status >= 500);
}
