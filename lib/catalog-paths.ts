import { cacheUntil } from "@/lib/cache-life";
import { tagKinds } from "@/lib/cache-tags";
import { commerce } from "@/lib/commerce";
import { isHiddenFromSearch } from "@/lib/hidden-from-search";
import { isVideoUrl } from "@/lib/utils";

// Every catalog address, for the sitemaps (lib/sitemaps.ts) and for `generateStaticParams`: known pages prerender completely
// (no loading states), and an address added later renders on its first visit and is cached from then on.

/** The Store API's maximum page size; a larger `limit` fails validation (and a caught error reads as "no items"). */
const PAGE_SIZE = 100;

/** How many items of one kind are read; the rest would be missing from the sitemap. Products get their own files. */
const MAX_ITEMS = 5000;

/**
 * Products in one sitemap file. A file may hold 50,000 URLs and 50 MB, but one cache fill must finish within the
 * build's prerender limit: 5,000 is 50 pages, the same ones the build already reads to prerender product pages.
 */
export const PRODUCTS_PER_SITEMAP = 5000;

/** Addresses of one kind a build prerenders. The rest render on their first visit and are cached from then on. */
const MAX_PRERENDERED = 5000;

/**
 * Category pages a build prerenders. Each one reads its own listing, and a build that prerenders a thousand of them at
 * once can outlast the prerender limit. The rest render on their first visit and are cached from then on.
 */
const MAX_PRERENDERED_CATEGORIES = 500;

/**
 * A product's first photos are its main ones; its videos are not images and stay out of the sitemap. Listing every
 * image made a 1,000-product catalogue's sitemap 10 MB.
 */
export const MAX_IMAGES_PER_PRODUCT = 5;

/** Pages fetched at once after the first: big catalogue bodies can arrive corrupted under heavy parallel load (lib/commerce.ts). */
const CONCURRENCY = 4;

/**
 * Every page of a browse endpoint from `start`, up to `maxItems`: the first one gives `meta.count`, the rest follow a
 * few at a time.
 */
export async function browseAll<T>(
	browse: (page: { limit: number; offset: number }) => Promise<{ data: T[]; meta: { count: number } }>,
	maxItems = MAX_ITEMS,
	start = 0,
): Promise<T[]> {
	const first = await browse({ limit: PAGE_SIZE, offset: start });
	const pageCount = Math.ceil((Math.min(first.meta.count, start + maxItems) - start) / PAGE_SIZE);
	const offsets = Array.from({ length: Math.max(0, pageCount - 1) }, (_, i) => start + (i + 1) * PAGE_SIZE);
	const batches = Array.from({ length: Math.ceil(offsets.length / CONCURRENCY) }, (_, i) =>
		offsets.slice(i * CONCURRENCY, (i + 1) * CONCURRENCY),
	);
	const rest = await batches.reduce<Promise<T[][]>>(
		async (done, batch) => [
			...(await done),
			...(await Promise.all(batch.map(async (offset) => (await browse({ limit: PAGE_SIZE, offset })).data))),
		],
		Promise.resolve([]),
	);
	return [first.data, ...rest].flat();
}

const later = (date: string, other: string) => (Date.parse(other) > Date.parse(date) ? other : date);

async function getProductPathPage(page: { limit: number; offset: number }) {
	"use cache";
	tagKinds("product");
	cacheUntil();
	return commerce.productPaths(page);
}

export async function getPrerenderProducts() {
	return browseAll(getProductPathPage, MAX_PRERENDERED);
}

/** How many products the sitemap lists, from the first page every build reads anyway. */
export async function getProductCount() {
	return (await getProductPathPage({ limit: PAGE_SIZE, offset: 0 })).meta.count;
}

/** The products of sitemap file `file`, counted from 0; file 0 reads the same pages as `getPrerenderProducts`. */
export async function getSitemapProducts(file: number) {
	const products = await browseAll(getProductPathPage, PRODUCTS_PER_SITEMAP, file * PRODUCTS_PER_SITEMAP);
	return products.map((p) => ({
		slug: p.slug,
		updatedAt: p.updatedAt,
		images: p.images.filter((url) => !isVideoUrl(url)).slice(0, MAX_IMAGES_PER_PRODUCT),
		hidden: isHiddenFromSearch(p),
	}));
}

export async function getCollectionLinks() {
	"use cache";
	tagKinds("collection");
	cacheUntil();
	const { data } = await commerce.collectionLinks({ limit: 5 });
	return data.map(({ id, name, slug }) => ({ id, name, slug }));
}

export async function getAllCollections() {
	"use cache";
	tagKinds("collection");
	cacheUntil();
	const collections = await browseAll((page) => commerce.collectionLinks(page));
	return collections.map((c) => ({ slug: c.slug, lastModified: c.updatedAt, hidden: isHiddenFromSearch(c) }));
}

export async function getAllCategories() {
	"use cache";
	tagKinds("category");
	cacheUntil();
	const { data: categories } = await commerce.categoryTree();
	const byId = new Map(categories.map((c) => [c.id, c] as const));
	// Same path as the category canonical: ancestors from the root, at most 3 segments (app/category-default/[...slugs]).
	const pathOf = (id: string, depth = 0): string[] => {
		const category = byId.get(id);
		if (!category) return [];
		const parents = category.parentId && depth < 2 ? pathOf(category.parentId, depth + 1) : [];
		return [...parents, category.slug];
	};
	// In the store's order, which is the order a category page shows its subcategories in (lib/category-tree.ts).
	return categories.map((c) => ({
		id: c.id,
		name: c.name,
		path: pathOf(c.id).join("/"),
		slug: c.slug,
		parentId: c.parentId,
		image: c.image,
		lastModified: c.updatedAt,
		hidden: c.noindex,
	}));
}

/** The category paths a build prerenders: the shallowest first, the ones menus link to, in the store's order within a depth. */
export const prerenderedCategoryPaths = (paths: string[][]) =>
	paths.toSorted((a, b) => a.length - b.length).slice(0, MAX_PRERENDERED_CATEGORIES);

export async function getAllLegalPages() {
	"use cache";
	tagKinds("legal");
	cacheUntil();
	const result = await commerce.legalPageLinks();
	return result.data.map(({ id, label, href, updatedAt }) => ({ id, label, path: href, updatedAt }));
}

export async function getAllPosts() {
	"use cache";
	tagKinds("post");
	cacheUntil();
	const posts = await browseAll((page) => commerce.postTeasers(page));
	// A scheduled post is saved before it goes live, so its last change is the later of the two.
	return posts.map((p) => ({
		slug: p.slug,
		lastModified: later(p.publishedAt ?? p.createdAt, p.updatedAt),
		hidden: isHiddenFromSearch(p),
	}));
}

/**
 * With Cache Components, `generateStaticParams` must return at least one entry. On an empty catalog (or an API
 * error during the build) a route gets this placeholder, which the page answers with `notFound()`.
 */
export const PLACEHOLDER_SLUG = "__placeholder__";

/**
 * Only URL-safe slugs are prerendered: Next writes the page path into a header while prerendering, and a space or a
 * non-ASCII letter there fails the whole build ("Cannot convert argument to a ByteString"). Any other slug still
 * works; it renders on its first visit like a page added after the build.
 */
export const isStaticSlug = (slug: string) => /^[A-Za-z0-9._~-]+$/.test(slug);

/** The catalog values, or the single placeholder when there are none. */
export const withPlaceholder = <V>(values: V[], placeholder: V) =>
	values.length > 0 ? values : [placeholder];

/**
 * Static params for a `[slug]` route: the catalog's URL-safe slugs, or the placeholder when there are none or the
 * read fails. Only the first `MAX_PRERENDERED` are built ahead of time, so a huge catalog is not a huge build.
 */
export async function slugParams<T>(items: Promise<T[]>, slugOf: (item: T) => string) {
	const slugs = (await items.catch(() => [])).map(slugOf).filter(isStaticSlug).slice(0, MAX_PRERENDERED);
	return withPlaceholder(slugs, PLACEHOLDER_SLUG).map((slug) => ({ slug }));
}
