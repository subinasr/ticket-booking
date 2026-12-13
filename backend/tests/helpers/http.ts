import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createApp } from "../../src/app";

export interface TestServer {
    baseUrl: string;
    close: () => Promise<void>;
}

export async function startTestServer(): Promise<TestServer> {
    const server = createApp().listen(0, "127.0.0.1");
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;

    return {
        baseUrl: `http://127.0.0.1:${port}`,
        close: () =>
            new Promise((resolve, reject) => {
                server.close((err) => (err ? reject(err) : resolve()));
                server.closeAllConnections();
            }),
    };
}

export interface BookOptions {
    key?: string;
    userId?: string;
}

export interface BookItem {
    tier: string;
    quantity: number;
}

export function postBooking(baseUrl: string, items: BookItem[], options: BookOptions = {}): Promise<Response> {
    const headers: Record<string, string> = {
        "content-type": "application/json",
        "idempotency-key": options.key ?? randomUUID(),
    };
    if (options.userId !== undefined) {
        headers["x-user-id"] = options.userId;
    }
    return fetch(`${baseUrl}/api/bookings`, { method: "POST", headers, body: JSON.stringify({ items }) });
}
