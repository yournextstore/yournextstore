import { expect, test } from "bun:test";
import { Commerce } from "commerce-kit";
import { embedProductIds, embedQueries } from "./embed-products";

test("nested blocks share a canonical ID set without changing the source order", () => {
	const a = "019e6ffb-eb22-76e8-bbd1-fb352898210a";
	const b = "019e6ffb-eb22-76e8-bbd1-fb352898210b";
	const c = "019e6ffb-eb22-76e8-bbd1-fb352898210c";
	const ids = [b, a, b];
	expect(
		embedProductIds([
			{ type: "productEmbed", attrs: { productIds: ids } },
			{
				type: "blockquote",
				content: [
					{ type: "productEmbed", attrs: { productIds: [c, a.toUpperCase(), null, "bad", a + "," + b] } },
				],
			},
			{ type: "paragraph", attrs: { productIds: [crypto.randomUUID()] } },
		]),
	).toEqual([a, b, c]);
	expect(ids).toEqual([b, a, b]);
});

const catalog = () => {
	const requests: URL[] = [];
	const sdk = Commerce({
		token: "test-only",
		store: "test-store",
		fetch: async (url, init) => {
			expect(new Headers(init.headers).has("authorization")).toBe(false);
			const request = new URL(url);
			expect(request.searchParams.get("store")).toBe("test-store");
			requests.push(request);
			return Response.json({ data: [], meta: { count: 0 } });
		},
	});
	return { sdk, requests };
};

test.each([0, 1, 100, 101, 201])("%i featured IDs use one keyless card request per 100", async (count) => {
	const { sdk, requests } = catalog();
	const ids = Array.from({ length: count }, () => crypto.randomUUID()).sort();
	await Promise.all(embedQueries(ids).map((query) => sdk.productCards(query)));
	expect(requests).toHaveLength(Math.ceil(count / 100));
	expect(requests.flatMap(({ searchParams }) => searchParams.get("ids")?.split(","))).toEqual(ids);
	for (const { searchParams } of requests) {
		expect(searchParams.get("view")).toBe("card");
		expect(searchParams.get("active")).toBe("true");
		expect(searchParams.get("includeEvents")).toBe("true");
		expect(Number(searchParams.get("limit"))).toBeLessThanOrEqual(100);
	}
});

test("ranked cards, navigation and paths each make one keyless request", async () => {
	const { sdk, requests } = catalog();
	await sdk.productCards({ active: true, query: "bett", limit: 12, exact: true });
	await sdk.categoryTree();
	await sdk.productPaths({ limit: 100 });
	expect(requests.map((request) => request.pathname + request.search)).toEqual([
		"/api/v1/products?store=test-store&active=true&exact=1&limit=12&query=bett&view=card",
		"/api/v1/category-tree?store=test-store",
		"/api/v1/products?store=test-store&active=true&limit=100&view=paths",
	]);
});
