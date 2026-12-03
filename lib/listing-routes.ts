/**
 * Listings with a filter, sort or page number render per request on internal `…-filtered` routes; the default views
 * (`/products-default`, `/category-default/…`) never read the query, so they prerender in full. The public URL
 * doesn't change: `next.config.ts` rewrites it (`beforeFiles`) to the filtered route when one of the listing's
 * parameters is present, and to the default route when none is. `proxy.ts` is platform-managed, which is why this
 * lives in the config. These lists are the single source for the rewrites, the filter types and the controls: a
 * parameter missing here would silently get the unfiltered static view.
 *
 * Both sides are rewrites so that no route sits at the public path. The client router predicts the page for an
 * address it hasn't fetched from a route it has seen at the same path, and would reuse a static route there for
 * every query string without asking the server. A rewritten address is never predicted, so each new query reaches
 * the server and its rewrite.
 */
export const FILTER_KEYS = ["category", "collection", "brand", "priceMin", "priceMax", "vts"] as const;

export const PRODUCT_LISTING_PARAMS = ["page", "sort", ...FILTER_KEYS] as const;
/** A category page is the category filter, so it isn't a parameter there. */
export const CATEGORY_LISTING_PARAMS = [
	"page",
	"collection",
	"brand",
	"priceMin",
	"priceMax",
	"vts",
] as const;

export type ListingParams<K extends string> = Partial<Record<K, string>>;
export type ProductListingParams = ListingParams<(typeof PRODUCT_LISTING_PARAMS)[number]>;
export type CategoryListingParams = ListingParams<(typeof CATEGORY_LISTING_PARAMS)[number]>;

const LISTINGS = [
	{
		source: "/products",
		filtered: "/products-filtered",
		default: "/products-default",
		params: PRODUCT_LISTING_PARAMS,
	},
	{
		source: "/category/:path*",
		filtered: "/category-filtered/:path*",
		default: "/category-default/:path*",
		params: CATEGORY_LISTING_PARAMS,
	},
];

/**
 * One filtered rewrite per parameter (a rewrite's `has` conditions all have to match, and any one parameter is
 * enough), then the default rewrite for an address with none of them.
 */
export const listingRewrites = () =>
	LISTINGS.flatMap((listing) => {
		const query = listing.params.map((key) => ({ type: "query" as const, key }));
		return [
			...query.map((param) => ({ source: listing.source, destination: listing.filtered, has: [param] })),
			{ source: listing.source, destination: listing.default, missing: query },
		];
	});

/** The listing's parameters from a query, nothing else: tracking parameters (utm_*, gclid) stay out of links and cache keys. */
export const activeParams = (
	keys: readonly string[],
	query: Record<string, string | string[] | undefined>,
): Record<string, string> =>
	Object.fromEntries(keys.flatMap((key) => (typeof query[key] === "string" ? [[key, query[key]]] : [])));

/** The active selection as `URLSearchParams`, for the filter and sort controls (empty fields dropped). */
export const toSearchParams = (active: Record<string, string | undefined>) =>
	new URLSearchParams(Object.entries(active).flatMap(([key, value]) => (value ? [[key, value]] : [])));

/** The page a `page` parameter names: a whole number from 1 up. Anything else (absent, 0, text) is the first page. */
export const listingPageNumber = (page: string | undefined) =>
	page !== undefined && /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1;

/**
 * The address of one page of a listing: `path` for the first page, `path?page=N` after it. It is the page's
 * canonical, so filters and sort stay out: each page of the plain listing is an address of its own for a search
 * engine, and the products only a later page links to are found through it.
 */
export const listingPageAddress = (path: string, page: number) => (page > 1 ? `${path}?page=${page}` : path);

/**
 * Where a listing address belongs when its `page` names the first page (`?page=1`, `?page=0`, `?page=abc`): the
 * same address without `page`, so the first page has one address. Null when the address is fine as it is.
 */
export const firstPageAddress = (path: string, active: Record<string, string>) => {
	if (active.page === undefined || listingPageNumber(active.page) > 1) {
		return null;
	}
	const query = toSearchParams({ ...active, page: undefined }).toString();
	return query ? `${path}?${query}` : path;
};
