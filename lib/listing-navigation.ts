import type { useRouter } from "next/navigation";

/**
 * A category's default view never reads the query (it is `ensureStatic`), so the client router reuses it for any
 * query string: a sort, filter or page change there would update the address but not the list. Those changes load
 * the document instead, which reaches the `next.config.ts` rewrite to `/category-filtered/…`. `/products` keeps a
 * `SearchParamsProbe`, so the router asks the server there.
 */
export const loadsDocument = (pathname: string) => pathname.startsWith("/category/");

export const navigateListing = (router: ReturnType<typeof useRouter>, pathname: string, href: string) => {
	if (loadsDocument(pathname)) {
		window.location.assign(href);
		return;
	}
	router.push(href, { scroll: false });
};
