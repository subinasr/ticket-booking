import { afterEach, describe, expect, it, vi } from "vitest";
import { simulatePayment } from "../../src/payment/simulator";

describe("simulatePayment", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it("succeeds when the random roll is above the failure rate", async () => {
        expect(await simulatePayment(1000, { failureRate: 0.2, random: () => 0.9 })).toEqual({ success: true });
    });

    it("fails with a reason when the random roll is below the failure rate", async () => {
        expect(await simulatePayment(1000, { failureRate: 0.2, random: () => 0.1 })).toEqual({
            success: false,
            reason: "Payment declined",
        });
    });

    it("treats a roll exactly equal to the failure rate as success", async () => {
        expect((await simulatePayment(1000, { failureRate: 0.2, random: () => 0.2 })).success).toBe(true);
    });

    it("never fails at rate 0, even on the lowest roll", async () => {
        expect((await simulatePayment(1000, { failureRate: 0, random: () => 0 })).success).toBe(true);
    });

    it("always fails at rate 1, even on the highest roll", async () => {
        expect((await simulatePayment(1000, { failureRate: 1, random: () => 0.999999 })).success).toBe(false);
    });

    describe("failure rate from the environment", () => {
        it("uses PAYMENT_FAILURE_RATE", async () => {
            vi.stubEnv("PAYMENT_FAILURE_RATE", "1");
            expect((await simulatePayment(1000, { random: () => 0.5 })).success).toBe(false);

            vi.stubEnv("PAYMENT_FAILURE_RATE", "0");
            expect((await simulatePayment(1000, { random: () => 0.5 })).success).toBe(true);
        });

        it.each(["", "abc", "-0.1", "1.5"])("falls back to the default of 0.2 for %j", async (value) => {
            vi.stubEnv("PAYMENT_FAILURE_RATE", value);
            // default rate is 0.2
            expect((await simulatePayment(1000, { random: () => 0.1 })).success).toBe(false);
            expect((await simulatePayment(1000, { random: () => 0.3 })).success).toBe(true);
        });

        it("prefers the explicit option over the environment", async () => {
            vi.stubEnv("PAYMENT_FAILURE_RATE", "1");
            expect((await simulatePayment(1000, { failureRate: 0, random: () => 0.5 })).success).toBe(true);
        });
    });
});
