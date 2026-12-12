import { expect, test } from "bun:test";
import { Commerce } from "commerce-kit";

test("each compact SDK method sends one GET with its expected view and credentials", async () => {
	const requests: string[] = [];
	const sdk = Commerce({
		token: "test",
		store: "test-store",
		fetch: async (url, init) => {
			const { pathname, searchParams } = new URL(url);
			const keyed = new Headers(init.headers).has("authorization");
			expect(init.method).toBe("GET");
			expect(keyed).toBe(pathname === "/api/v1/posts");
			expect(searchParams.get("store")).toBe(keyed ? null : "test-store");
			searchParams.delete("store");
			searchParams.sort();
			requests.push(`${pathname}?${searchParams}`);
			return Response.json({ data: [], meta: { count: 0 } });
		},
	});

	await sdk.collectionPage({ idOrSlug: "spring", limit: 100 });
	await sdk.collectionCards({ idOrSlug: "spring", limit: 8 });
	await sdk.collectionLinks({ limit: 5 });
	await sdk.collectionTeasers({ limit: 15 });
	await sdk.postTeasers({ limit: 24 });
	await sdk.legalPageLinks();
	await sdk.productRelatedCards({ idOrSlug: "bed", limit: 6 });
	await sdk.productExcerpts({ limit: 30 });
	await sdk.productList({ limit: 10 });
	expect(requests).toEqual([
		"/api/v1/collections/spring?limit=100&view=page",
		"/api/v1/collections/spring?limit=8&view=card",
		"/api/v1/collections?active=true&limit=5&view=links",
		"/api/v1/collections?active=true&limit=15&view=teaser",
		"/api/v1/posts?active=true&limit=24&view=teaser",
		"/api/v1/legal-pages?view=links",
		"/api/v1/products/bed/related?limit=6&view=card",
		"/api/v1/products?active=true&limit=30&view=excerpt",
		"/api/v1/products?active=true&limit=10&view=summary",
	]);
});
