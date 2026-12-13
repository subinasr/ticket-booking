import { describe, expect, it } from "vitest";
import {
    buildOrderLines,
    effectiveQuantity,
    MAX_QUANTITY_PER_TIER,
    maxSelectable,
    orderTotalCents,
    toRequestItems,
} from "./order";
import { makeTiers } from "./test/fixtures";

const [vip, frontRow, ga] = makeTiers();

describe("maxSelectable", () => {
    it("is capped at the per-request limit", () => {
        expect(maxSelectable(vip!)).toBe(MAX_QUANTITY_PER_TIER);
    });

    it("is capped at the remaining stock when that is lower", () => {
        expect(maxSelectable({ ...vip!, remaining: 3 })).toBe(3);
    });

    it("is 0 when sold out", () => {
        expect(maxSelectable({ ...vip!, remaining: 0 })).toBe(0);
    });
});

describe("effectiveQuantity", () => {
    it("returns the selected quantity", () => {
        expect(effectiveQuantity(vip!, { VIP: 4 })).toBe(4);
    });

    it("defaults to 0 when nothing is selected", () => {
        expect(effectiveQuantity(vip!, {})).toBe(0);
    });

    it("clamps to the remaining stock when stock drops after selecting", () => {
        expect(effectiveQuantity({ ...vip!, remaining: 2 }, { VIP: 6 })).toBe(2);
    });

    it("clamps to the per-request limit", () => {
        expect(effectiveQuantity(vip!, { VIP: 99 })).toBe(MAX_QUANTITY_PER_TIER);
    });

    it("never goes below 0", () => {
        expect(effectiveQuantity(vip!, { VIP: -3 })).toBe(0);
    });
});

describe("buildOrderLines", () => {
    const tiers = [vip!, frontRow!, ga!];

    it("lists only tiers with a quantity, with subtotals", () => {
        const lines = buildOrderLines(tiers, { VIP: 2, GA: 3 });

        expect(lines.map((l) => [l.tier.name, l.quantity, l.subtotalCents])).toEqual([
            ["VIP", 2, 20000],
            ["GA", 3, 3000],
        ]);
    });

    it("is empty when nothing is selected", () => {
        expect(buildOrderLines(tiers, {})).toEqual([]);
    });

    it("drops a tier that sold out after it was selected", () => {
        const soldOut = [{ ...vip!, remaining: 0 }, frontRow!, ga!];

        expect(buildOrderLines(soldOut, { VIP: 2, GA: 1 }).map((l) => l.tier.name)).toEqual(["GA"]);
    });
});

describe("orderTotalCents", () => {
    it("sums the subtotals (2 VIP + 1 Front Row + 3 GA = $280.00)", () => {
        const lines = buildOrderLines([vip!, frontRow!, ga!], { VIP: 2, FRONT_ROW: 1, GA: 3 });

        expect(orderTotalCents(lines)).toBe(28000);
    });

    it("is 0 for an empty order", () => {
        expect(orderTotalCents([])).toBe(0);
    });
});

describe("toRequestItems", () => {
    it("maps lines to the API request shape", () => {
        const lines = buildOrderLines([vip!, frontRow!, ga!], { VIP: 1, GA: 2 });

        expect(toRequestItems(lines)).toEqual([
            { tier: "VIP", quantity: 1 },
            { tier: "GA", quantity: 2 },
        ]);
    });
});
