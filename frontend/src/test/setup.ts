import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";
import { server } from "./server";

const nativeFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === "string" && input.startsWith("/")) {
        return nativeFetch(new URL(input, window.location.origin), init);
    }
    return nativeFetch(input, init);
}) as typeof fetch;

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));

afterEach(() => {
    cleanup();
    server.resetHandlers();
});

afterAll(() => server.close());
