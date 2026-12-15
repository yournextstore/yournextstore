import type { APIProductPathsResult } from "commerce-kit";
import { cacheUntil } from "@/lib/cache-life";
import { tagKinds } from "@/lib/cache-tags";
import {
	getAllCategories,
	getAllCollections,
	getAllLegalPages,
	getAllPosts,
	getProductCount,
	getSitemapProducts,
	PRODUCTS_PER_SITEMAP,
} from "@/lib/catalog-paths";
import { commerce, getCanonicalUrl, meGetCached } from "@/lib/commerce";
import { type SitemapEntry, sitemapIndexXml, urlsetXml } from "@/lib/sitemap-xml";

// /sitemap.xml is an index of /sitemaps/pages.xml and one /sitemaps/products/N.xml per 5,000 products. One file of
// every product took a single cache fill longer than the build's prerender limit on a large catalog, and listed only
// the first 25,000. Each file is cached, so it is prerendered or rendered once and refreshed every minute or so
// (the lists come from lib/catalog-paths.ts and keep the same lifetime: a renamed product must not keep its old
// address here for an hour).
//
// Every <lastmod> is a real date: a listing takes its newest entry's, and a page with no date of its own (about,
// FAQ, contact) has none. Google trusts lastmod only on a site where it's consistently accurate, so a page that
// claims to change on every regeneration costs the real dates too.

export const productSitemapPath = (file: number) => `/sitemaps/products/${file}.xml`;

export async function getSitemapIndex() {
	"use cache";
	tagKinds("product");
	cacheUntil();

	const baseUrl = getCanonicalUrl();
	const count = await getProductCount().catch(() => 0);
	const files = Math.max(1, Math.ceil(count / PRODUCTS_PER_SITEMAP));
	return sitemapIndexXml([
		`${baseUrl}/sitemaps/pages.xml`,
		...Array.from({ length: files }, (_, file) => `${baseUrl}${productSitemapPath(file)}`),
	]);
}

/** The XML of products file `file`, or null past the last product (file 0 always exists, empty or not). */
export async function getProductSitemap(file: number) {
	"use cache";
	tagKinds("product");
	cacheUntil();

	const baseUrl = getCanonicalUrl();
	const products = await getSitemapProducts(file).catch(() => []);
	if (file > 0 && products.length === 0) {
		return null;
	}
	return urlsetXml(
		listed(products).map((p) => ({
			url: `${baseUrl}/product/${p.slug}`,
			lastModified: new Date(p.updatedAt),
			changeFrequency: "weekly",
			priority: 0.8,
			images: p.images,
		})),
	);
}

export async function getPagesSitemap() {
	"use cache";
	tagKinds("product", "collection", "category", "legal", "post");
	cacheUntil();

	const baseUrl = getCanonicalUrl();

	const [catalogModified, collections, categories, legalPages, blog, contactFormEnabled] = await Promise.all([
		getCatalogModified(),
		getAllCollections().catch(() => []),
		getAllCategories().catch(() => []),
		getAllLegalPages().catch(() => []),
		getBlogState().catch(() => ({ enabled: false, posts: [] })),
		getContactFormEnabled().catch(() => false),
	]);

	const staticRoutes: SitemapEntry[] = [
		{ url: `${baseUrl}/`, lastModified: catalogModified, changeFrequency: "daily", priority: 1.0 },
		{ url: `${baseUrl}/products`, lastModified: catalogModified, changeFrequency: "daily", priority: 0.9 },
		{ url: `${baseUrl}/about`, changeFrequency: "monthly", priority: 0.5 },
		{ url: `${baseUrl}/faq`, changeFrequency: "monthly", priority: 0.5 },
		...(contactFormEnabled
			? [{ url: `${baseUrl}/contact`, changeFrequency: "monthly" as const, priority: 0.5 }]
			: []),
	];

	const collectionRoutes: SitemapEntry[] = listed(collections).map((c) => ({
		url: `${baseUrl}/collection/${c.slug}`,
		lastModified: new Date(c.lastModified),
		changeFrequency: "weekly",
		priority: 0.7,
	}));

	const categoryRoutes: SitemapEntry[] = listed(categories).map((c) => ({
		url: `${baseUrl}/category/${c.path}`,
		lastModified: new Date(c.lastModified),
		changeFrequency: "weekly",
		priority: 0.7,
	}));

	const legalRoutes: SitemapEntry[] = legalPages.map((p) => ({
		url: `${baseUrl}/legal${p.path}`,
		lastModified: new Date(p.updatedAt),
		changeFrequency: "yearly",
		priority: 0.3,
	}));

	const blogRoutes: SitemapEntry[] = blog.enabled
		? [
				{
					url: `${baseUrl}/blog`,
					lastModified: newest(blog.posts.map((p) => p.lastModified)),
					changeFrequency: "weekly",
					priority: 0.6,
				},
				...listed(blog.posts).map((p) => ({
					url: `${baseUrl}/blog/${p.slug}`,
					lastModified: new Date(p.lastModified),
					changeFrequency: "monthly" as const,
					priority: 0.5,
				})),
			]
		: [];

	return urlsetXml([...staticRoutes, ...collectionRoutes, ...categoryRoutes, ...legalRoutes, ...blogRoutes]);
}

// The last changed product dates the home page and the product listing, read as one row instead of the catalog.
// A platform that cannot sort paths by `updatedAt` refuses the request; the two entries then have no <lastmod>.
async function getCatalogModified() {
	const latest = await commerce
		.request<APIProductPathsResult>("/products", {
			query: { view: "paths", active: true, orderBy: "updatedAt", limit: 1 },
		})
		.catch(() => null);
	const updatedAt = latest?.data[0]?.updatedAt;
	return updatedAt ? new Date(updatedAt) : undefined;
}

async function getContactFormEnabled() {
	const me = await meGetCached().catch(() => null);
	return me?.store.settings?.enabledTools?.contactForm ?? false;
}

async function getBlogState() {
	const me = await meGetCached().catch(() => null);
	if (!me?.store.settings?.enabledTools?.blog) {
		return { enabled: false, posts: [] as { slug: string; lastModified: string; hidden: boolean }[] };
	}
	return { enabled: true, posts: await getAllPosts().catch(() => []) };
}

// A page the merchant hid from search engines (the switch in its SEO tab) is left out of the sitemap. It still
// prerenders and opens by its link; the page itself carries `noindex` (lib/hidden-from-search.ts).
const listed = <T extends { hidden: boolean }>(items: T[]) => items.filter((item) => !item.hidden);

// The newest of a list's dates, or undefined for an empty list (the entry then has no <lastmod>).
function newest(dates: string[]) {
	const times = dates.map((date) => new Date(date).getTime()).filter((time) => !Number.isNaN(time));
	return times.length > 0 ? new Date(Math.max(...times)) : undefined;
}
