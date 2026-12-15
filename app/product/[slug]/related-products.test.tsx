import { expect, mock, test } from "bun:test";
import type { APIProductCardsResult } from "commerce-kit";
import { renderToReadableStream } from "react-dom/server";

process.env.YNS_API_KEY ??= "test-key";
const commerceModule = await import("@/lib/commerce");
const cache = await import("@/lib/cache-life");
const tags = await import("@/lib/cache-tags");
const cacheUntil = mock((_date: string | null) => {});
const tagKinds = mock((..._kinds: string[]) => {});
mock.module("@/lib/cache-life", () => ({ ...cache, cacheUntil }));
mock.module("@/lib/cache-tags", () => ({ ...tags, tagKinds }));
mock.module("@/lib/store-config", () => ({
	getStoreConfig: async () => ({ currency: "USD", locale: "en-US", taxBehavior: "inclusive" }),
}));
const QuickAddButton = ({
	variantId,
	variantPriceGross,
}: {
	variantId: string;
	variantPriceGross: string;
}) => (
	<button type="button" data-variant={variantId}>
		{variantPriceGross}
	</button>
);
mock.module("@/components/quick-add-button", () => ({ QuickAddButton }));

const variant = {
	available: true,
	sku: null,
	price: "1000",
	priceGross: "1230",
	originalPrice: "1000",
	originalPriceGross: "1230",
	omnibusPrice: null,
	omnibusPriceGross: null,
	images: [],
	media: [],
	combinations: [{ variantValue: { variantType: { label: "Size" }, value: "Extra Large" } }],
};
type Card = APIProductCardsResult["data"][number];
const card = (
	slug: string,
	canQuickAdd?: boolean,
	subscriptionMode: Card["subscriptionMode"] = "optional",
) => ({
	id: slug,
	name: slug,
	slug,
	subscriptionMode,
	badge: { content: null },
	reviewSummary: null,
	category: null,
	categoryIds: [],
	collections: [],
	images: [],
	media: [],
	variants: [{ ...variant, id: slug, canQuickAdd }],
});
const nextChangeAt = "2027-01-01T12:00:00.000Z";
const productRelatedCards = mock(async () => ({
	data: [
		card("tea", true),
		card("bundle", false),
		card("legacy"),
		card("subscription", true, "only"),
		card("rolling", true, "rolling"),
		{
			...card("choice"),
			variants: [
				{ ...variant, id: "red", canQuickAdd: true },
				{ ...variant, id: "blue", canQuickAdd: true },
			],
		},
	],
	meta: { nextChangeAt },
}));
mock.module("@/lib/commerce", () => ({ ...commerceModule, commerce: { productRelatedCards } }));

const { RelatedProducts } = await import("./related-products");
const { ProductCard } = await import("@/components/product-card");
const render = async () =>
	new Response(await renderToReadableStream(<RelatedProducts productId="mug" />)).text();

test("one related read keeps the sale boundary and links every card, including unsafe quick adds", async () => {
	const html = await render();
	expect(productRelatedCards).toHaveBeenCalledTimes(1);
	expect(productRelatedCards).toHaveBeenCalledWith({ idOrSlug: "mug", limit: 6 });
	expect(tagKinds).toHaveBeenCalledWith("product", "category", "collection", "brand", "review");
	expect(cacheUntil).toHaveBeenCalledWith(nextChangeAt);
	expect(html.match(/<button/g)).toHaveLength(1);
	expect(html).toContain('data-variant="tea">1230');
	expect(html).toContain("$12.30");
	for (const slug of ["tea", "bundle", "legacy", "subscription", "rolling"]) {
		expect(html).toContain(`href="/product/${slug}#Size=Extra+Large"`);
	}
	expect(html).toContain('href="/product/choice"');
});

test("stock still gates a flagged variant and empty results stay empty", async () => {
	const sold = card("sold", true);
	sold.variants = sold.variants.map((option) => ({ ...option, available: false }));
	productRelatedCards.mockResolvedValueOnce({ data: [sold], meta: { nextChangeAt } });
	expect(await render()).not.toContain("<button");
	productRelatedCards.mockResolvedValueOnce({ data: [], meta: { nextChangeAt } });
	expect(await render()).toBe("");
});

test("an older card still supports quick add on ordinary grids", async () => {
	const product = card("legacy");
	const html = await new Response(await renderToReadableStream(<ProductCard product={product} />)).text();
	expect(html).toContain('data-variant="legacy"');
});
