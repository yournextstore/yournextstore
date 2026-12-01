import type { CSSProperties } from "react";

/**
 * A colour value's swatch from the API: its hex, or a picture for a two-tone, striped or textured fabric. The
 * platform keeps one or the other, never both; an older API version sends neither field.
 */
export type Swatch = { colorValue?: string | null; image?: string | null };

const FALLBACK = "#ffffff";

/** The swatch as a background: the picture, else the hex, else white. */
export const swatchStyle = (swatch: Swatch): CSSProperties =>
	swatch.image
		? {
				backgroundImage: `url(${JSON.stringify(swatch.image)})`,
				backgroundSize: "cover",
				backgroundPosition: "center",
			}
		: { backgroundColor: swatch.colorValue ?? FALLBACK };

/** True for near-white colours, a missing colour and pictures (often white-based), which need a border on white. */
export function isLightSwatch(swatch: Swatch): boolean {
	if (swatch.image) return true;
	const hex = swatch.colorValue ?? FALLBACK;
	const full = /^#[0-9a-f]{3}$/i.test(hex) ? `#${[...hex.slice(1)].map((c) => c + c).join("")}` : hex;
	if (!/^#[0-9a-f]{6}$/i.test(full)) return true;
	const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(full.slice(i, i + 2), 16));
	return (r ?? 0) * 0.299 + (g ?? 0) * 0.587 + (b ?? 0) * 0.114 > 225;
}

/** The name a shopper reads for a value: its swatch title ("Black (36)") when set, else the value itself. */
export const swatchName = (value: { value: string; alt?: string | null }) => value.alt?.trim() || value.value;
