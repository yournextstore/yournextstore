import { expect, mock, test } from "bun:test";

// lib/commerce asserts YNS_API_KEY at import time — stub it before the dynamic import.
process.env.YNS_API_KEY ??= "test-key";

// The sitemaps are cached functions; outside Next there is no cache scope for these two to act on.
const nextCache = await import("next/cache");
mock.module("next/cache", () => ({ ...nextCache, cacheLife: () => {} }));
const cacheTags = await import("@/lib/cache-tags");
mock.module("@/lib/cache-tags", () => ({ ...cacheTags, tagKinds: () => {} }));

const date = "2026-11-01T10:00:00.000Z";
const latest = "2026-12-14T08:30:00.000Z";
const cdn = "https://cdn.example/";

const commerceModule = await import("@/lib/commerce");
const requested: unknown[] = [];
mock.module("@/lib/commerce", () => ({
	...commerceModule,
	meGetCached: async () => ({ store: { settings: { enabledTools: { blog: true, contactForm: false } } } }),
	commerce: {
		...commerceModule.commerce,
		request: async (path: string, options: unknown) => {
			requested.push({ path, options });
			return {
				data: [{ slug: "candle", updatedAt: latest, images: [], seo: { noindex: false } }],
				meta: { count: 1 },
			};
		},
		// 12,001 products, of which the first page lists one shown and one hidden; the rest come back empty.
		productPaths: async ({ offset }: { offset?: number }) => ({
			data: offset
				? []
				: [
						{
							slug: "candle",
							updatedAt: date,
							images: [
								"a.mp4",
								"1.jpg?w=1&h=2",
								"b.webm",
								"2.jpg",
								"3.jpg",
								"4.jpg",
								"c.mov",
								"5.jpg",
								"6.jpg",
							].map((name) => `${cdn}${name}`),
							seo: { noindex: false },
						},
						{ slug: "outlet-candle", updatedAt: date, images: [], seo: { noindex: true } },
					],
			meta: { count: 12_001 },
		}),
	},
}));

// What the Store API lists, as lib/catalog-paths.ts hands it on: one hidden entry of each kind.
const catalogPaths = await import("@/lib/catalog-paths");
mock.module("@/lib/catalog-paths", () => ({
	...catalogPaths,
	getAllCollections: async () => [
		{ slug: "gifts", lastModified: date, hidden: false },
		{ slug: "press-samples", lastModified: date, hidden: true },
	],
	getAllCategories: async () => [
		{ path: "home/candles", lastModified: date, hidden: false },
		{ path: "home/archive", lastModified: date, hidden: true },
	],
	getAllLegalPages: async () => [],
	getAllPosts: async () => [
		{ slug: "gift-guide", lastModified: date, hidden: false },
		{ slug: "internal-note", lastModified: date, hidden: true },
	],
}));

const { getPagesSitemap, getProductSitemap, getSitemapIndex } = await import("@/lib/sitemaps");

// Paths only: the host comes from the environment, which lib/commerce.test.ts varies.
const paths = (xml: string) =>
	[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url ?? "").pathname);

const pages = await getPagesSitemap();
const products = (await getProductSitemap(0)) ?? "";

test("the index lists the pages file and one products file per 5,000 products", async () => {
	expect(paths(await getSitemapIndex())).toEqual([
		"/sitemaps/pages.xml",
		"/sitemaps/products/0.xml",
		"/sitemaps/products/1.xml",
		"/sitemaps/products/2.xml",
	]);
});

test("a products file past the last product does not exist", async () => {
	expect(await getProductSitemap(3)).toBeNull();
});

test("pages the merchant hid from search engines are left out", () => {
	expect(paths(products)).not.toContain("/product/outlet-candle");
	expect(paths(pages)).not.toContain("/collection/press-samples");
	expect(paths(pages)).not.toContain("/category/home/archive");
	expect(paths(pages)).not.toContain("/blog/internal-note");
});

test("every other page is listed in its file", () => {
	expect(paths(products)).toEqual(["/product/candle"]);
	expect(paths(pages)).toContain("/collection/gifts");
	expect(paths(pages)).toContain("/category/home/candles");
	expect(paths(pages)).toContain("/blog");
	expect(paths(pages)).toContain("/blog/gift-guide");
});

test("the home page is dated by the last changed product, read as one row", () => {
	expect(pages).toContain(`<lastmod>${latest}</lastmod>`);
	expect(requested).toEqual([
		{
			path: "/products",
			options: { query: { view: "paths", active: true, orderBy: "updatedAt", limit: 1 } },
		},
	]);
});

test("a product lists its first five photos as images, escaped, and never its videos", () => {
	const images = [...products.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)].map(([, url]) => url);
	expect(images).toEqual(
		["1.jpg?w=1&amp;h=2", "2.jpg", "3.jpg", "4.jpg", "5.jpg"].map((name) => `${cdn}${name}`),
	);
});
