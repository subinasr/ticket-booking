import type { ApiErrorCode, Booking, BookingItemRequest, Tier } from "./types";

export class ApiError extends Error {
    readonly status: number;
    readonly code: ApiErrorCode;
    readonly details?: unknown;

    constructor(status: number, code: ApiErrorCode, message: string, details?: unknown) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

const API_BASE = "/api";

async function request<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
    let response: Response;
    try {
        response = await fetch(`${API_BASE}${path}`, init);
    } catch {
        throw new ApiError(0, "NETWORK_ERROR", "Could not reach the server. Check your connection and try again.");
    }

    const body: unknown = await response.json().catch(() => null);

    if (!response.ok) {
        const error = (body as { error?: { code?: ApiErrorCode; message?: string; details?: unknown } } | null)?.error;
        const fallback =
            response.status >= 500
                ? "The server is unavailable. Please try again in a moment."
                : "Unexpected response from the server";
        throw new ApiError(
            response.status,
            error?.code ?? "UNEXPECTED_RESPONSE",
            error?.message ?? fallback,
            error?.details,
        );
    }
    if (body === null) {
        throw new ApiError(response.status, "UNEXPECTED_RESPONSE", "Unexpected response from the server");
    }

    return { status: response.status, body: body as T };
}

export async function getTiers(): Promise<Tier[]> {
    const { body } = await request<{ tiers: Tier[] }>("/tiers");
    return body.tiers;
}

export interface CreateBookingResult {
    booking: Booking;
    replayed: boolean;
}

export async function createBooking(items: BookingItemRequest[], idempotencyKey: string): Promise<CreateBookingResult> {
    const { status, body } = await request<{ booking: Booking }>("/bookings", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": idempotencyKey },
        body: JSON.stringify({ items }),
    });
    return { booking: body.booking, replayed: status === 200 };
}

export async function getBooking(id: string): Promise<Booking> {
    const { body } = await request<{ booking: Booking }>(`/bookings/${encodeURIComponent(id)}`);
    return body.booking;
}
