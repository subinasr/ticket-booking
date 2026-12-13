import { describe, expect, it } from "vitest";
import { formatUsd, tierLabel } from "./format";

describe("formatUsd", () => {
    it.each([
        [0, "$0.00"],
        [1000, "$10.00"],
        [10000, "$100.00"],
        [28050, "$280.50"],
        [123456789, "$1,234,567.89"],
    ])("formats %i cents as %s", (cents, expected) => {
        expect(formatUsd(cents)).toBe(expected);
    });
});

describe("tierLabel", () => {
    it("gives each tier a readable name", () => {
        expect(tierLabel("VIP")).toBe("VIP");
        expect(tierLabel("FRONT_ROW")).toBe("Front Row");
        expect(tierLabel("GA")).toBe("General Admission");
    });
});
