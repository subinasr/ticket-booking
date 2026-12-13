export interface PaymentResult {
    success: boolean;
    reason?: string;
}

export interface SimulatePaymentOptions {
    // probability in [0, 1] that the payment fails
    failureRate?: number;
    random?: () => number;
}

const DEFAULT_FAILURE_RATE = 0.2;

function failureRateFromEnv(): number {
    const raw = process.env.PAYMENT_FAILURE_RATE;
    const parsed = Number(raw);
    if (raw === undefined || raw.trim() === "" || Number.isNaN(parsed) || parsed < 0 || parsed > 1) {
        return DEFAULT_FAILURE_RATE;
    }
    return parsed;
}

// no real provider is called. The outcome is random.
export async function simulatePayment(
    _amountCents: number,
    options: SimulatePaymentOptions = {},
): Promise<PaymentResult> {
    const failureRate = options.failureRate ?? failureRateFromEnv();
    const random = options.random ?? Math.random;

    if (random() < failureRate) {
        return { success: false, reason: "Payment declined" };
    }
    return { success: true };
}
