import type { JSONContent } from "@tiptap/core";

export function featuredVariantOnly<
	Product extends { images: string[]; variants: { id: string; images: string[] }[] },
>(product: Product, variantId: string | undefined): Product {
	const variant = variantId ? product.variants.find((v) => v.id === variantId.toLowerCase()) : undefined;
	if (!variant) return product;
	const images = [...new Set([...variant.images, ...product.images])];
	return { ...product, images, variants: [variant] };
}

// A malformed ID would make the card endpoint reject every product in the shared batch.
const productId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function embedProductIds(nodes: JSONContent[]): string[] {
	const ids = new Set<string>();
	const collect = (node: JSONContent) => {
		const products: unknown = node.attrs?.productIds;
		if (node.type === "productEmbed" && Array.isArray(products)) {
			for (const id of products) {
				if (typeof id === "string" && productId.test(id)) ids.add(id.toLowerCase());
			}
		}
		for (const child of node.content ?? []) collect(child);
	};
	for (const node of nodes) collect(node);
	return [...ids].sort();
}

const MAX_IDS = 100;

export function embedQueries(ids: string[]) {
	return Array.from({ length: Math.ceil(ids.length / MAX_IDS) }, (_, index) => {
		const batch = ids.slice(index * MAX_IDS, (index + 1) * MAX_IDS);
		return { active: true, includeEvents: true, ids: batch.join(","), limit: batch.length };
	});
}
