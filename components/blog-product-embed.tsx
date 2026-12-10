import type { APIProductCardsResult } from "commerce-kit";
import { ProductCard } from "@/components/product-card";
import { cacheUntil, nextChangeAtOf } from "@/lib/cache-life";
import { tagKinds } from "@/lib/cache-tags";
import { commerce } from "@/lib/commerce";

type CardProduct = APIProductCardsResult["data"][number];

/** Narrow to the featured variant (its price, image, quick-add); unknown ids keep the full product. */
const featuredVariantOnly = (product: CardProduct, variantId: string | undefined): CardProduct => {
	const variant = variantId ? product.variants.find((v) => v.id === variantId) : undefined;
	return variant ? { ...product, variants: [variant] } : product;
};

/** The editor stores product ids (plus an optional productId → variantId map); the storefront resolves them. */
export async function BlogProductEmbed({
	productIds,
	variantIds = {},
}: {
	productIds: string[];
	variantIds?: Record<string, string>;
}) {
	"use cache";
	tagKinds("product");

	const ids = [...new Set(productIds)];
	// `includeEvents`: a list leaves event products out unless asked, and an embed names them on purpose.
	const cards =
		ids.length > 0
			? await commerce.productCards({
					active: true,
					includeEvents: true,
					ids: ids.join(","),
					limit: ids.length,
				})
			: null;
	cacheUntil(nextChangeAtOf(cards));
	// The list comes back in the store's order; the post shows them in the order the editor placed them.
	const byId = new Map((cards?.data ?? []).map((product) => [product.id, product]));
	const products = productIds.flatMap((id) => {
		const product = byId.get(id);
		return product ? [featuredVariantOnly(product, variantIds[id])] : [];
	});

	if (products.length === 0) {
		return null;
	}

	return (
		<div className="not-prose clear-both my-8 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
			{products.map((product) => (
				<ProductCard key={product.id} product={product} />
			))}
		</div>
	);
}
