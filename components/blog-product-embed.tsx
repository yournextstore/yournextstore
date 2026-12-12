import type { APIProductCardsResult } from "commerce-kit";
import { ProductCard } from "@/components/product-card";
import { cacheUntil, nextChangeAtOf } from "@/lib/cache-life";
import { tagKinds } from "@/lib/cache-tags";
import { commerce } from "@/lib/commerce";
import { embedQueries } from "@/lib/embed-products";

type CardProduct = APIProductCardsResult["data"][number];

/** Narrow to the featured variant (its price, image, quick-add); unknown ids keep the full product. */
const featuredVariantOnly = (product: CardProduct, variantId: string | undefined): CardProduct => {
	const variant = variantId ? product.variants.find((v) => v.id === variantId) : undefined;
	return variant ? { ...product, variants: [variant] } : product;
};

export async function getEmbedCards(ids: string[]) {
	"use cache";
	tagKinds("product");
	const pages = await Promise.all(embedQueries(ids).map((query) => commerce.productCards(query)));
	cacheUntil(nextChangeAtOf(...pages));
	return new Map(pages.flatMap((page) => page.data).map((product) => [product.id, product]));
}

/** The editor stores product ids (plus an optional productId → variantId map); the storefront resolves them. */
export async function BlogProductEmbed({
	cards,
	productIds,
	variantIds = {},
}: {
	cards: ReturnType<typeof getEmbedCards>;
	productIds: string[];
	variantIds?: Record<string, string>;
}) {
	// The list comes back in the store's order; the post shows them in the order the editor placed them.
	const byId = await cards;
	const instances = new Map<string, number>();
	const products = productIds.flatMap((id) => {
		const product = byId.get(id.toLowerCase());
		if (!product) return [];
		const occurrence = (instances.get(id) ?? 0) + 1;
		instances.set(id, occurrence);
		return [{ key: `${id}-${occurrence}`, product: featuredVariantOnly(product, variantIds[id]) }];
	});

	if (products.length === 0) {
		return null;
	}

	return (
		<div className="not-prose clear-both my-8 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
			{products.map(({ product, key }) => (
				<ProductCard key={key} product={product} />
			))}
		</div>
	);
}
