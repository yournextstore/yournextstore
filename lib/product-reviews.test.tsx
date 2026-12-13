import { expect, test } from "bun:test";
import { Commerce } from "commerce-kit";
import { renderToString } from "react-dom/server";
import { getProductReviews } from "@/lib/product-reviews";

const needsTestKey = process.env.YNS_API_KEY === undefined;
if (needsTestKey) process.env.YNS_API_KEY = "test-key";
const { ProductReviews } = await import("@/app/product/[slug]/product-reviews");
if (needsTestKey) delete process.env.YNS_API_KEY;

const detail = "/api/v1/products/mug?store=test-store";
const list = "/api/v1/products/mug/reviews?store=test-store&limit=20";

async function load(reviewSummary: unknown, count: number, enabled = true) {
	const requests: string[] = [];
	const data = Array.from({ length: Math.min(count, 20) }, (_, index) => ({
		id: String(count - index),
		author: "Ann",
		content: `Comment ${count - index}.`,
		rating: 5,
		verified: index === 0,
		createdAt: "2026-01-01T00:00:00Z",
	}));
	const sdk = Commerce({
		token: "test",
		store: "test-store",
		fetch: async (url, init) => {
			const { pathname, search } = new URL(url);
			requests.push(pathname + search);
			expect(init.method).toBe("GET");
			expect(new Headers(init.headers).has("authorization")).toBe(false);
			return pathname.endsWith("/reviews")
				? Response.json({
						data,
						meta: { count, limit: 20, offset: 0 },
						summary: { averageRating: count ? 5 : 0, reviewCount: count },
					})
				: Response.json({ id: "mug", reviewSummary });
		},
	});
	const product = await sdk.productGet({ idOrSlug: "mug" });
	const reviews = await getProductReviews(sdk, "mug", product, enabled);
	const html = reviews ? renderToString(<ProductReviews reviews={reviews} productId="mug" />) : "";
	return { requests, reviews, html };
}

test("a confirmed zero still shows the empty message and review form", async () => {
	const { requests, html } = await load({ averageRating: 0, reviewCount: 0 }, 0);
	expect(requests).toEqual([detail]);
	expect(html).toContain("No reviews yet.");
	expect(html).toContain("Write a Review");
	expect(html).not.toContain("Verified purchase</");
});

test.each([1, 21])(
	"%i approved reviews need one page, preserving totals, order and badges",
	async (count) => {
		const { requests, reviews, html } = await load({ averageRating: 5, reviewCount: count }, count);
		expect(requests).toEqual([detail, list]);
		expect(reviews?.summary).toEqual({ averageRating: 5, reviewCount: count });
		expect(reviews?.meta.count).toBe(count);
		expect(Array.from(html.matchAll(/Comment \d+\./g), ([comment]) => comment)).toEqual(
			Array.from({ length: Math.min(count, 20) }, (_, index) => `Comment ${count - index}.`),
		);
		expect(html.match(/Verified purchase<\/span>/g)).toHaveLength(1);
	},
);

test("disabled reviews stay hidden even with a positive summary", async () => {
	const { requests, html } = await load({ averageRating: 5, reviewCount: 1 }, 1, false);
	expect(requests).toEqual([detail]);
	expect(html).toBe("");
});

test("absent, unavailable and malformed counts fall back to the public list", async () => {
	const summaries = [undefined, null, {}, { reviewCount: "0" }, { reviewCount: null }];
	await Promise.all(
		summaries.map(async (summary) => {
			const { requests, html } = await load(summary, 1);
			expect(requests).toEqual([detail, list]);
			expect(html).toContain("Comment 1.");
		}),
	);
});
