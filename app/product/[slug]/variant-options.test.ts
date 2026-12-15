import { expect, test } from "bun:test";
import { type SelectableVariant, variantOptions } from "@/app/product/[slug]/variant-options";
import { variantHashFor } from "@/lib/url-query";

const variant = (
	colour: string,
	fabric: string,
	side: string,
	stock: number | null = null,
): SelectableVariant => ({
	stock,
	combinations: Object.entries({ Colour: colour, Fabric: fabric, Side: side }).map(([label, value]) => ({
		variantValue: {
			id: `${label}-${value}`,
			value,
			colorValue: null,
			variantType: { label, type: label === "Colour" ? "color" : "string" },
		},
	})),
});

const grey = variant("Grey", "Velvet", "Right");
const tanLeft = variant("Tan", "Bouclé", "Left");
const tanRight = variant("Tan", "Bouclé", "Right");
const selected = new URLSearchParams({ Colour: "Grey", Fabric: "Velvet", Side: "Right" });

const targetOf = (variants: SelectableVariant[], value: string) =>
	variantOptions(variants, selected)
		.flatMap(({ choices }) => choices)
		.find(({ option }) => option.value === value)?.target;

test("colour and fabric choices target the same complete variant and keep the compatible side", () => {
	const variants = [grey, tanLeft, tanRight];
	const target = targetOf(variants, "Tan");
	expect(target).toBe(tanRight);
	expect(targetOf(variants, "Bouclé")).toBe(target);
	expect(variantHashFor(target?.combinations)).toBe("#Colour=Tan&Fabric=Boucl%C3%A9&Side=Right");
	expect(targetOf(variants, "Velvet")).toBe(grey);
});

test("ties keep the merchant's first matching variant", () => {
	const tanVelvet = variant("Tan", "Velvet", "Left");
	expect(targetOf([grey, tanVelvet, tanRight], "Tan")).toBe(tanVelvet);
	expect(targetOf([grey, tanRight, tanVelvet], "Tan")).toBe(tanRight);
});

test("a sold-out combination stays selectable even if another side is in stock", () => {
	const soldOut = variant("Tan", "Bouclé", "Right", 0);
	expect(targetOf([grey, tanLeft, soldOut], "Tan")).toBe(soldOut);
});

test("only groups with choices are shown and every value appears once in merchant order", () => {
	const groups = variantOptions([grey, tanRight, variant("Blue", "Velvet", "Right")], selected);
	expect(groups.map(({ label }) => label)).toEqual(["Colour", "Fabric"]);
	expect(groups[0]?.choices.map(({ option }) => option.value)).toEqual(["Grey", "Tan", "Blue"]);
	expect(variantOptions([grey], selected)).toEqual([]);
});
