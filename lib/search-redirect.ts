import type { APISearchResult } from "commerce-kit";

type SearchRedirect = NonNullable<APISearchResult["redirect"]>;

/**
 * Where a store's redirect rule sends a search: one of this storefront's pages, or the merchant's own path.
 * `null` for anything that is not a path on this site, so a search never leaves the store.
 */
export function searchRedirectHref(redirect: SearchRedirect): string | null {
	switch (redirect.type) {
		case "product":
			return `/product/${encodeURIComponent(redirect.slug)}`;
		case "category":
			return `/category/${encodeURIComponent(redirect.slug)}`;
		case "collection":
			return `/collection/${encodeURIComponent(redirect.slug)}`;
		case "brand":
			return `/products?brand=${encodeURIComponent(redirect.slug)}`;
		case "post":
			return `/blog/${encodeURIComponent(redirect.slug)}`;
		case "path":
			return redirect.path.startsWith("/") && !redirect.path.startsWith("//") && !redirect.path.includes("\\")
				? redirect.path
				: null;
	}
}
