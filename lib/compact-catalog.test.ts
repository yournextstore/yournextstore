import { expect, test } from "bun:test";
import { Commerce } from "commerce-kit";
import { compactCatalog } from "./compact-catalog";

test("the pinned SDK fallback drops the collection membership graph before caching", async () => {
	const requests: string[] = [];
	const sdk = Commerce({
		token: "test",
		store: "test-store",
		fetch: async (url) => {
			const { pathname } = new URL(url);
			requests.push(pathname);
			return Response.json(
				pathname.endsWith("/products")
					? { data: [], meta: { count: 0, nextChangeAt: null } }
					: { id: "c", name: "Spring", slug: "spring", active: true, productCollections: [{ id: "p" }] },
			);
		},
	});
	Object.defineProperty(sdk, "collectionPage", { value: undefined });
	const api = compactCatalog(sdk);
	const result = await api.collectionPage("spring", 12);
	expect(requests).toEqual(["/api/v1/collections/spring", "/api/v1/collections/spring/products"]);
	expect(result?.collection).toMatchObject({ name: "Spring" });
	expect(result?.collection).not.toHaveProperty("productCollections");
});

test("the new SDK uses one call for each section, with no legacy downloads", async () => {
	const requests: string[] = [];
	const sdk = Commerce({
		token: "test",
		store: "test-store",
		fetch: async (url) => {
			throw new Error(`Unexpected legacy read ${url}`);
		},
	});
	const listing = (view: string) => {
		requests.push(view);
		return { data: [], meta: { count: 0, nextChangeAt: null, limit: 6, offset: 0 } };
	};
	const api = compactCatalog(
		Object.assign(sdk, {
			collectionPage: async () => ({
				...listing("page"),
				collection: {
					id: "c",
					slug: "c",
					name: "Spring",
					description: null,
					image: null,
					seo: {},
					structuredData: null,
				},
			}),
			collectionLinks: async () => listing("links"),
			collectionTeasers: async () => listing("collections"),
			postTeasers: async () => listing("posts"),
			legalPageLinks: async () => listing("legal"),
			productRelatedCards: async () => listing("related"),
			productExcerpts: async () => listing("excerpts"),
		}),
	);
	await api.collectionPage("c", 100);
	await api.collectionLinks({ limit: 5 });
	await api.collectionTeasers({ limit: 15 });
	await api.postTeasers({ limit: 24 });
	await api.legalPageLinks();
	await api.productRelatedCards("p", 6);
	await api.productExcerpts({ limit: 30 });
	expect(requests).toEqual(["page", "links", "collections", "posts", "legal", "related", "excerpts"]);
});
