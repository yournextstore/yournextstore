import { expect, test } from "bun:test";
import { isLightSwatch, swatchName, swatchStyle } from "@/lib/color-swatch";

test("swatchStyle shows the picture, else the hex, else white", () => {
	expect(swatchStyle({ image: "https://blob/x.webp", colorValue: null })).toEqual({
		backgroundImage: 'url("https://blob/x.webp")',
		backgroundSize: "cover",
		backgroundPosition: "center",
	});
	expect(swatchStyle({ colorValue: "#191a1c", image: null })).toEqual({ backgroundColor: "#191a1c" });
	expect(swatchStyle({})).toEqual({ backgroundColor: "#ffffff" });
});

test("isLightSwatch borders near-white colours, missing colours and pictures", () => {
	expect(isLightSwatch({ colorValue: "#FFFFFF" })).toBe(true);
	expect(isLightSwatch({ colorValue: "#fff" })).toBe(true);
	expect(isLightSwatch({ colorValue: "#fffff0" })).toBe(true);
	expect(isLightSwatch({ colorValue: "#191a1c" })).toBe(false);
	expect(isLightSwatch({ colorValue: null })).toBe(true);
	expect(isLightSwatch({ image: "https://blob/x.webp" })).toBe(true);
});

test("swatchName reads the swatch title, falling back to the value", () => {
	expect(swatchName({ value: "Black", alt: "Black (36)" })).toBe("Black (36)");
	expect(swatchName({ value: "Black", alt: null })).toBe("Black");
	expect(swatchName({ value: "Black", alt: "  " })).toBe("Black");
	expect(swatchName({ value: "Black" })).toBe("Black");
});
