export type TierName = "VIP" | "FRONT_ROW" | "GA";

export interface Tier {
    id: number;
    name: TierName;
    priceCents: number;
    total: number;
    remaining: number;
}

export interface BookingItemRequest {
    tier: TierName;
    quantity: number;
}

export interface BookingItem {
    tier: TierName;
    quantity: number;
    unitPriceCents: number;
}

export type BookingStatus = "PENDING" | "CONFIRMED" | "FAILED";

export interface Booking {
    id: string;
    userId: string;
    status: BookingStatus;
    totalCents: number;
    idempotencyKey: string;
    items: BookingItem[];
}

// Error codes the backend can return
export type ApiErrorCode =
    | "VALIDATION_ERROR"
    | "INVALID_JSON"
    | "UNKNOWN_TIER"
    | "INSUFFICIENT_STOCK"
    | "PAYMENT_FAILED"
    | "IDEMPOTENCY_KEY_REUSED"
    | "BOOKING_NOT_FOUND"
    | "NOT_FOUND"
    | "INTERNAL_ERROR"
    // Raised by the client itself
    | "NETWORK_ERROR"
    | "UNEXPECTED_RESPONSE";
