import type { APIProductGetByIdResult, APIProductReviewsBrowseResult, YNSProvider } from "commerce-kit";

const limit = 20;

// Older product responses and the pinned SDK can both lack the summary.
function hasNoReviews(product: APIProductGetByIdResult) {
	const summary = "reviewSummary" in product ? product.reviewSummary : null;
	return (
		typeof summary === "object" && summary !== null && "reviewCount" in summary && summary.reviewCount === 0
	);
}

export async function getProductReviews(
	commerce: Pick<YNSProvider, "productReviewsBrowse">,
	slug: string,
	product: APIProductGetByIdResult | null,
	enabled: boolean,
): Promise<APIProductReviewsBrowseResult | null> {
	if (!enabled || !product) return null;
	if (hasNoReviews(product)) {
		return {
			data: [],
			meta: { count: 0, offset: 0, limit },
			summary: { averageRating: 0, reviewCount: 0 },
		};
	}
	return commerce.productReviewsBrowse({ idOrSlug: slug }, { limit }).catch(() => null);
}
