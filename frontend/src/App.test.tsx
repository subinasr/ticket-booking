import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, HttpResponse, http } from "msw";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Tier } from "./api/types";
import App from "./App";
import { errorBody, makeBooking, makeTiers, tiersHandler } from "./test/fixtures";
import { server } from "./test/server";

const user = () => userEvent.setup();

const tierCard = (name: string) => screen.getByRole("heading", { name }).closest("li") as HTMLElement;
const summary = () => screen.getByLabelText("Order summary");
const bookButton = () => screen.getByRole("button", { name: /Book tickets|Booking…/ });

async function renderApp(tiers: Tier[] = makeTiers()) {
    server.use(tiersHandler(tiers));
    render(<App />);
    await screen.findByRole("list", { name: "Ticket tiers" });
}

async function choose(u: ReturnType<typeof user>, label: string, times = 1) {
    for (let i = 0; i < times; i++) {
        await u.click(screen.getByRole("button", { name: `Increase ${label}` }));
    }
}

function bookingEndpoint(respond: (attempt: number) => Response | Promise<Response>) {
    const keys: string[] = [];
    const bodies: unknown[] = [];
    server.use(
        http.post("/api/bookings", async ({ request }) => {
            keys.push(request.headers.get("idempotency-key") ?? "");
            bodies.push(await request.json());
            return respond(keys.length);
        }),
    );
    return { keys, bodies };
}

const created = (overrides = {}) => HttpResponse.json({ booking: makeBooking(overrides) }, { status: 201 });

afterEach(() => {
    vi.useRealTimers();
});

describe("loading the tiers", () => {
    it("shows a loading message and then the tiers", async () => {
        server.use(tiersHandler());
        render(<App />);

        expect(screen.getByRole("status")).toHaveTextContent("Loading tickets");
        expect(await screen.findByRole("heading", { name: "VIP" })).toBeInTheDocument();
        expect(tierCard("VIP")).toHaveTextContent("$100.00");
        expect(tierCard("General Admission")).toHaveTextContent("1000 left");
    });

    it("shows an error with a retry that loads the tiers once the server is back", async () => {
        const u = user();
        server.use(http.get("/api/tiers", () => new HttpResponse("Bad gateway", { status: 502 })));
        render(<App />);

        expect(await screen.findByRole("alert")).toHaveTextContent("The server is unavailable");

        server.use(tiersHandler());
        await u.click(screen.getByRole("button", { name: "Try again" }));

        expect(await screen.findByRole("heading", { name: "VIP" })).toBeInTheDocument();
    });
});

describe("choosing tickets", () => {
    it("starts with the book button disabled and an empty order", async () => {
        await renderApp();

        expect(bookButton()).toBeDisabled();
        expect(summary()).toHaveTextContent("Choose tickets above to start an order.");
    });

    it("updates the order total as quantities change", async () => {
        const u = user();
        await renderApp();

        await choose(u, "VIP", 2);
        await choose(u, "General Admission", 3);

        expect(summary()).toHaveTextContent("2 × VIP");
        expect(summary()).toHaveTextContent("3 × General Admission");
        expect(summary()).toHaveTextContent("$230.00");
        expect(bookButton()).toBeEnabled();

        await u.click(screen.getByRole("button", { name: "Decrease VIP" }));
        expect(summary()).toHaveTextContent("$130.00");
    });

    it("stops at the stock that is left", async () => {
        const u = user();
        await renderApp(makeTiers({ FRONT_ROW: 3 }));

        await choose(u, "Front Row", 6);

        expect(screen.getByLabelText("Front Row selected")).toHaveTextContent("3");
        expect(screen.getByRole("button", { name: "Increase Front Row" })).toBeDisabled();
    });

    it("stops at the per-request limit of 10", async () => {
        const u = user();
        await renderApp();

        await choose(u, "General Admission", 12);

        expect(screen.getByLabelText("General Admission selected")).toHaveTextContent("10");
    });
});

describe("booking successfully", () => {
    it("sends the chosen items with an idempotency key", async () => {
        const u = user();
        await renderApp();
        const { keys, bodies } = bookingEndpoint(() => created());

        await choose(u, "VIP", 2);
        await choose(u, "General Admission", 1);
        await u.click(bookButton());
        await screen.findByText("Booking confirmed");

        expect(bodies).toEqual([{ items: [{ tier: "VIP", quantity: 2 }, { tier: "GA", quantity: 1 }] }]);
        expect(keys).toHaveLength(1);
        expect(keys[0]).not.toBe("");
    });

    it("shows the confirmation, clears the order and shows the stock that is left", async () => {
        const u = user();
        let tierRequests = 0;
        server.use(
            http.get("/api/tiers", () =>
                HttpResponse.json({ tiers: tierRequests++ === 0 ? makeTiers() : makeTiers({ VIP: 98 }) }),
            ),
        );
        render(<App />);
        await screen.findByRole("list", { name: "Ticket tiers" });
        bookingEndpoint(() => created({ id: "booking-42", totalCents: 20000 }));

        await choose(u, "VIP", 2);
        await u.click(bookButton());

        const confirmation = await screen.findByText("Booking confirmed");
        expect(confirmation.closest("[role=status]")).toHaveTextContent("booking-42");
        expect(confirmation.closest("[role=status]")).toHaveTextContent("Total paid: $200.00");
        expect(screen.getByLabelText("VIP selected")).toHaveTextContent("0");
        expect(summary()).toHaveTextContent("Choose tickets above to start an order.");
        await waitFor(() => expect(tierCard("VIP")).toHaveTextContent("98 left"));
    });

    it("sends one request when the button is clicked twice quickly, and disables it meanwhile", async () => {
        const u = user();
        await renderApp();
        const { keys } = bookingEndpoint(async () => {
            await delay(100);
            return created();
        });
        await choose(u, "VIP");

        await u.dblClick(bookButton());

        expect(bookButton()).toBeDisabled();
        expect(bookButton()).toHaveTextContent("Booking…");
        await screen.findByText("Booking confirmed");
        expect(keys).toHaveLength(1);
    });

    it("uses a new idempotency key for each new booking", async () => {
        const u = user();
        await renderApp();
        const { keys } = bookingEndpoint(() => created());

        await choose(u, "VIP");
        await u.click(bookButton());
        await screen.findByText("Booking confirmed");
        await choose(u, "VIP");
        await u.click(bookButton());
        await waitFor(() => expect(keys).toHaveLength(2));

        expect(keys[0]).not.toBe(keys[1]);
    });
});

describe("when someone else takes the tickets first", () => {
    it("explains what happened, refreshes the stock and trims the selection", async () => {
        const u = user();
        let tierRequests = 0;
        server.use(
            http.get("/api/tiers", () =>
                HttpResponse.json({ tiers: tierRequests++ === 0 ? makeTiers() : makeTiers({ VIP: 2 }) }),
            ),
        );
        render(<App />);
        await screen.findByRole("list", { name: "Ticket tiers" });
        bookingEndpoint(() =>
            HttpResponse.json(errorBody("INSUFFICIENT_STOCK", "Not enough tickets available", { tier: "VIP", requested: 5 }), {
                status: 409,
            }),
        );

        await choose(u, "VIP", 5);
        await u.click(bookButton());

        expect(await screen.findByRole("alert")).toHaveTextContent("there aren't enough VIP tickets left");
        await waitFor(() => expect(tierCard("VIP")).toHaveTextContent("2 left"));
        expect(screen.getByLabelText("VIP selected")).toHaveTextContent("2");
        expect(screen.queryByText("Booking confirmed")).not.toBeInTheDocument();
    });
});

describe("when the payment fails", () => {
    it("tells the user nothing was booked and keeps their selection", async () => {
        const u = user();
        await renderApp();
        bookingEndpoint(() =>
            HttpResponse.json(errorBody("PAYMENT_FAILED", "Payment failed. Your tickets were released."), { status: 402 }),
        );

        await choose(u, "Front Row", 2);
        await u.click(bookButton());

        expect(await screen.findByRole("alert")).toHaveTextContent("no tickets were booked");
        expect(screen.getByLabelText("Front Row selected")).toHaveTextContent("2");
        expect(bookButton()).toBeEnabled();
    });

    it("uses a NEW idempotency key when the user tries again", async () => {
        const u = user();
        await renderApp();
        const { keys } = bookingEndpoint((attempt) =>
            attempt === 1
                ? HttpResponse.json(errorBody("PAYMENT_FAILED", "Payment failed."), { status: 402 })
                : created(),
        );

        await choose(u, "Front Row");
        await u.click(bookButton());
        await screen.findByRole("alert");
        await u.click(bookButton());
        await screen.findByText("Booking confirmed");

        expect(keys).toHaveLength(2);
        expect(keys[0]).not.toBe(keys[1]);
    });
});

describe("when the outcome is unknown", () => {
    it("reuses the SAME idempotency key after a dropped connection", async () => {
        const u = user();
        await renderApp();
        const { keys } = bookingEndpoint((attempt) => (attempt === 1 ? HttpResponse.error() : created()));

        await choose(u, "VIP");
        await u.click(bookButton());
        expect(await screen.findByRole("alert")).toHaveTextContent("won't be booked twice");
        await u.click(bookButton());
        await screen.findByText("Booking confirmed");

        expect(keys).toHaveLength(2);
        expect(keys[0]).toBe(keys[1]);
    });

    it("reuses the same key after a server error", async () => {
        const u = user();
        await renderApp();
        const { keys } = bookingEndpoint((attempt) =>
            attempt === 1 ? new HttpResponse("Bad gateway", { status: 502 }) : created(),
        );

        await choose(u, "VIP");
        await u.click(bookButton());
        await screen.findByRole("alert");
        await u.click(bookButton());
        await screen.findByText("Booking confirmed");

        expect(keys[0]).toBe(keys[1]);
    });

    it("uses a NEW key if the user changes the order before retrying", async () => {
        const u = user();
        await renderApp();
        const { keys } = bookingEndpoint((attempt) => (attempt === 1 ? HttpResponse.error() : created()));

        await choose(u, "VIP");
        await u.click(bookButton());
        await screen.findByRole("alert");
        await choose(u, "General Admission");
        await u.click(bookButton());
        await screen.findByText("Booking confirmed");

        expect(keys[0]).not.toBe(keys[1]);
    });
});

describe("keeping availability fresh", () => {
    it("polls for new stock every 10 seconds", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
        let tierRequests = 0;
        server.use(
            http.get("/api/tiers", () =>
                HttpResponse.json({ tiers: tierRequests++ === 0 ? makeTiers() : makeTiers({ FRONT_ROW: 7 }) }),
            ),
        );
        render(<App />);
        await screen.findByRole("list", { name: "Ticket tiers" });
        expect(tierCard("Front Row")).toHaveTextContent("200 left");

        await act(async () => {
            vi.advanceTimersByTime(10_000);
        });

        await waitFor(() => expect(tierCard("Front Row")).toHaveTextContent("7 left"));
    });

    it("keeps the list on screen and warns when a refresh fails", async () => {
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
        let tierRequests = 0;
        server.use(
            http.get("/api/tiers", () =>
                tierRequests++ === 0 ? HttpResponse.json({ tiers: makeTiers() }) : HttpResponse.error(),
            ),
        );
        render(<App />);
        await screen.findByRole("list", { name: "Ticket tiers" });

        await act(async () => {
            vi.advanceTimersByTime(10_000);
        });

        expect(await screen.findByText(/Couldn't refresh availability/)).toBeInTheDocument();
        expect(within(tierCard("VIP")).getByText("100 left")).toBeInTheDocument();
    });
});
