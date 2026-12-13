import { describe, expect, it } from "vitest";
import { ApiError } from "./api/client";
import type { ApiErrorCode } from "./api/types";
import { failureMessage, isAmbiguousFailure } from "./checkout";

const apiError = (status: number, code: ApiErrorCode, details?: unknown) =>
    new ApiError(status, code, `server says: ${code}`, details);

describe("isAmbiguousFailure", () => {
    it("is true when the outcome is unknown, so the retry must reuse the idempotency key", () => {
        expect(isAmbiguousFailure(apiError(0, "NETWORK_ERROR"))).toBe(true);
        expect(isAmbiguousFailure(apiError(500, "INTERNAL_ERROR"))).toBe(true);
        expect(isAmbiguousFailure(apiError(502, "UNEXPECTED_RESPONSE"))).toBe(true);
    });

    it.each([
        [400, "VALIDATION_ERROR"],
        [402, "PAYMENT_FAILED"],
        [409, "INSUFFICIENT_STOCK"],
        [422, "IDEMPOTENCY_KEY_REUSED"],
    ] as const)("is false for the definite answer %i %s", (status, code) => {
        expect(isAmbiguousFailure(apiError(status, code))).toBe(false);
    });

    it("is false for errors that are not API errors", () => {
        expect(isAmbiguousFailure(new Error("boom"))).toBe(false);
    });
});

describe("failureMessage", () => {
    it("names the tier that ran out", () => {
        const message = failureMessage(apiError(409, "INSUFFICIENT_STOCK", { tier: "FRONT_ROW", requested: 3 }));

        expect(message).toContain("enough Front Row tickets left");
        expect(message).toMatch(/someone else/i);
    });

    it("still reads well when the tier is unknown", () => {
        expect(failureMessage(apiError(409, "INSUFFICIENT_STOCK"))).toContain("there aren't enough tickets left");
    });

    it("tells the user a failed payment booked nothing", () => {
        expect(failureMessage(apiError(402, "PAYMENT_FAILED"))).toContain("no tickets were booked");
    });

    it("reassures the user that retrying after a dropped connection is safe", () => {
        expect(failureMessage(apiError(0, "NETWORK_ERROR"))).toContain("won't be booked twice");
    });

    it("reassures the user that retrying after a server error is safe", () => {
        expect(failureMessage(apiError(500, "INTERNAL_ERROR"))).toContain("won't be booked twice");
    });

    it("passes through the server's message for other client errors", () => {
        expect(failureMessage(apiError(400, "VALIDATION_ERROR"))).toBe("server says: VALIDATION_ERROR");
    });

    it("has a generic message for unknown errors", () => {
        expect(failureMessage(new Error("boom"))).toBe("Something went wrong. Please try again.");
    });
});
