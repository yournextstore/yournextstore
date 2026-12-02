type SourceValue = {
	id: string;
	value: string;
	colorValue: string | null;
	image?: string | null;
	alt?: string | null;
	variantType: { id: string; label: string; type: "string" | "color" };
};

type SourceVariant = {
	id: string;
	sku: string | null;
	stock: number | null;
	images: string[];
	price: string;
	priceGross?: string;
	originalPrice: string;
	originalPriceGross?: string | null;
	calculatedPrice?: string | null;
	calculatedPriceGross?: string | null;
	prePromotionPrice?: string | null;
	prePromotionPriceGross?: string | null;
	omnibusPrice: string | null;
	omnibusPriceGross?: string | null;
	combinations: { variantValue: SourceValue }[];
};

/**
 * The variants as the product page's client components read them. The API's variant carries several KB (custom
 * fields, timestamps, warehouse counts), so a product with many variants could pass the 2 MB Googlebot reads. Option
 * values are shared objects: the RSC payload writes each one once and points to it from every variant.
 */
export function browserVariants<V extends SourceVariant>(variants: readonly V[]) {
	const values = new Map<string, SourceValue>();
	const shared = ({ id, value, colorValue, image, alt, variantType }: SourceValue) => {
		const known = values.get(id);
		if (known) return known;
		const kept = {
			id,
			value,
			colorValue,
			image: image ?? null,
			alt: alt ?? null,
			variantType: { id: variantType.id, label: variantType.label, type: variantType.type },
		};
		values.set(id, kept);
		return kept;
	};
	return variants.map((variant) => ({
		id: variant.id,
		sku: variant.sku,
		stock: variant.stock,
		price: variant.price,
		priceGross: variant.priceGross,
		originalPrice: variant.originalPrice,
		originalPriceGross: variant.originalPriceGross,
		calculatedPrice: variant.calculatedPrice,
		calculatedPriceGross: variant.calculatedPriceGross,
		prePromotionPrice: variant.prePromotionPrice,
		prePromotionPriceGross: variant.prePromotionPriceGross,
		omnibusPrice: variant.omnibusPrice,
		omnibusPriceGross: variant.omnibusPriceGross,
		// The gallery shows every image already; a variant only needs its first, to jump to it.
		images: variant.images.slice(0, 1),
		combinations: variant.combinations.map(({ variantValue }) => ({ variantValue: shared(variantValue) })),
	}));
}
