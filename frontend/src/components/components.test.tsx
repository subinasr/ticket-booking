import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { CheckoutState } from "../hooks/useCheckout";
import { buildOrderLines } from "../order";
import { makeBooking, makeTiers } from "../test/fixtures";
import { CheckoutPanel } from "./CheckoutPanel";
import { OrderSummary } from "./OrderSummary";
import { QuantityStepper } from "./QuantityStepper";
import { TierList } from "./TierList";

describe("QuantityStepper", () => {
    const setup = (value: number, max = 5) => {
        const onChange = vi.fn();
        render(<QuantityStepper label="VIP" value={value} max={max} onChange={onChange} />);
        return { onChange, user: userEvent.setup() };
    };

    it("shows the current value", () => {
        setup(3);

        expect(screen.getByLabelText("VIP selected")).toHaveTextContent("3");
    });

    it("asks for one more or one fewer", async () => {
        const { onChange, user } = setup(2);

        await user.click(screen.getByRole("button", { name: "Increase VIP" }));
        await user.click(screen.getByRole("button", { name: "Decrease VIP" }));

        expect(onChange.mock.calls).toEqual([[3], [1]]);
    });

    it("cannot go below zero", () => {
        setup(0);

        expect(screen.getByRole("button", { name: "Decrease VIP" })).toBeDisabled();
    });

    it("cannot go above the maximum", () => {
        setup(5, 5);

        expect(screen.getByRole("button", { name: "Increase VIP" })).toBeDisabled();
    });

    it("has both buttons disabled for a sold-out tier", () => {
        setup(0, 0);

        expect(screen.getByRole("button", { name: "Decrease VIP" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Increase VIP" })).toBeDisabled();
    });
});

describe("TierList", () => {
    const baseProps = { loading: false, error: null, onRetry: vi.fn(), quantityFor: () => 0, onQuantityChange: vi.fn() };

    it("shows a loading message while there is nothing to show yet", () => {
        render(<TierList {...baseProps} tiers={[]} loading />);

        expect(screen.getByRole("status")).toHaveTextContent("Loading tickets");
    });

    it("shows the error with a retry button when loading failed", async () => {
        const onRetry = vi.fn();
        render(<TierList {...baseProps} tiers={[]} error="The server is unavailable." onRetry={onRetry} />);

        expect(screen.getByRole("alert")).toHaveTextContent("The server is unavailable.");
        await userEvent.click(screen.getByRole("button", { name: "Try again" }));
        expect(onRetry).toHaveBeenCalledOnce();
    });

    it("shows each tier's name, price and remaining stock", () => {
        render(<TierList {...baseProps} tiers={makeTiers({ VIP: 8 })} />);

        const items = screen.getAllByRole("listitem");
        expect(items).toHaveLength(3);
        expect(items[0]).toHaveTextContent("VIP");
        expect(items[0]).toHaveTextContent("$100.00");
        expect(items[0]).toHaveTextContent("8 left");
        expect(items[1]).toHaveTextContent("Front Row");
        expect(items[1]).toHaveTextContent("$50.00");
        expect(items[2]).toHaveTextContent("General Admission");
        expect(items[2]).toHaveTextContent("$10.00");
    });

    it("marks a sold-out tier and disables its buttons", () => {
        render(<TierList {...baseProps} tiers={makeTiers({ GA: 0 })} />);

        expect(screen.getByText("Sold out")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Increase General Admission" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Increase VIP" })).toBeEnabled();
    });

    it("keeps showing the last known tiers, with a notice, when a refresh fails", () => {
        render(<TierList {...baseProps} tiers={makeTiers()} error="down" />);

        expect(screen.getAllByRole("listitem")).toHaveLength(3);
        expect(screen.getByRole("alert")).toHaveTextContent("Couldn't refresh availability");
    });

    it("reports the quantity change for the tier that was clicked", async () => {
        const onQuantityChange = vi.fn();
        render(<TierList {...baseProps} tiers={makeTiers()} onQuantityChange={onQuantityChange} />);

        await userEvent.click(screen.getByRole("button", { name: "Increase Front Row" }));

        expect(onQuantityChange).toHaveBeenCalledWith(expect.objectContaining({ name: "FRONT_ROW" }), 1);
    });
});

describe("OrderSummary", () => {
    it("invites the user to choose tickets when the order is empty", () => {
        render(<OrderSummary lines={[]} totalCents={0} />);

        expect(screen.getByText("Choose tickets above to start an order.")).toBeInTheDocument();
        expect(screen.getByText("$0.00")).toBeInTheDocument();
    });

    it("lists each line with its subtotal and the total", () => {
        const lines = buildOrderLines(makeTiers(), { VIP: 2, GA: 3 });
        render(<OrderSummary lines={lines} totalCents={23000} />);

        expect(screen.getByText(/2 × VIP/)).toHaveTextContent("$200.00");
        expect(screen.getByText(/3 × General Admission/)).toHaveTextContent("$30.00");
        expect(screen.getByText("$230.00")).toBeInTheDocument();
    });
});

describe("CheckoutPanel", () => {
    const renderPanel = (state: CheckoutState, canSubmit = true) => {
        const onSubmit = vi.fn();
        render(<CheckoutPanel state={state} canSubmit={canSubmit} onSubmit={onSubmit} />);
        return onSubmit;
    };

    it("submits when the button is clicked", async () => {
        const onSubmit = renderPanel({ status: "idle" });

        await userEvent.click(screen.getByRole("button", { name: "Book tickets" }));

        expect(onSubmit).toHaveBeenCalledOnce();
    });

    it("is disabled when nothing is selected", () => {
        renderPanel({ status: "idle" }, false);

        expect(screen.getByRole("button", { name: "Book tickets" })).toBeDisabled();
    });

    it("is disabled and says so while a booking is in flight", () => {
        renderPanel({ status: "submitting" });

        expect(screen.getByRole("button", { name: "Booking…" })).toBeDisabled();
    });

    it("shows the error message", () => {
        renderPanel({ status: "error", message: "Your payment didn't go through." });

        expect(screen.getByRole("alert")).toHaveTextContent("Your payment didn't go through.");
    });

    it("shows the confirmation with reference, items and total", () => {
        renderPanel({ status: "success", booking: makeBooking({ id: "abc-123", totalCents: 20000 }) });

        const confirmation = screen.getByRole("status");
        expect(confirmation).toHaveTextContent("Booking confirmed");
        expect(confirmation).toHaveTextContent("Reference: abc-123");
        expect(confirmation).toHaveTextContent("2 × VIP");
        expect(confirmation).toHaveTextContent("Total paid: $200.00");
    });
});
