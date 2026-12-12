import type {
	APICollectionGetByIdResult,
	APILegalPagesBrowseResult,
	APIPostsBrowseResult,
	APIProductCardsResult,
	APIProductsBrowseResult,
	Commerce,
} from "commerce-kit";

type Page = { limit: number; offset?: number };
type Listing<T> = { data: T[]; meta: { count: number } };
type Link = Pick<APICollectionGetByIdResult, "id" | "slug" | "name" | "updatedAt" | "seo">;
type Teaser = Pick<
	APIPostsBrowseResult["data"][number],
	"id" | "title" | "slug" | "tag" | "image" | "createdAt" | "publishedAt" | "updatedAt" | "seo"
>;
type Cards = Pick<APIProductCardsResult, "data"> & { meta: { nextChangeAt: string | null } };
export type CollectionHeader = Pick<
	APICollectionGetByIdResult,
	"id" | "name" | "slug" | "description" | "image" | "seo" | "structuredData"
>;

// Generated stores install the latest SDK. An earlier pinned kit must still build during rollout.
export interface CompactReads {
	collectionCards(params: {
		idOrSlug: string;
		limit: number;
	}): Promise<Cards & { collection: Pick<CollectionHeader, "id" | "name" | "slug"> }>;
	collectionLinks(page: Page): Promise<Listing<Link>>;
	collectionTeasers(page: Page): Promise<Listing<Pick<CollectionHeader, "name" | "slug" | "description">>>;
	collectionPage(params: {
		idOrSlug: string;
		limit: number;
	}): Promise<Cards & { collection: CollectionHeader }>;
	productRelatedCards(params: { idOrSlug: string; limit: number }): Promise<Cards>;
	productExcerpts(
		page: Page,
	): Promise<{ data: Pick<APIProductsBrowseResult["data"][number], "name" | "slug" | "summary">[] }>;
	postTeasers(page: Page): Promise<Listing<Teaser>>;
	legalPageLinks(): Promise<{
		data: Pick<APILegalPagesBrowseResult["data"][number], "id" | "label" | "href" | "updatedAt">[];
	}>;
}

export function compactCatalog(sdk: ReturnType<typeof Commerce> & Partial<CompactReads>) {
	return {
		collectionLinks: (page: Page) =>
			sdk.collectionLinks?.(page) ?? sdk.collectionBrowse({ ...page, active: true }),
		collectionTeasers: (page: Page) =>
			sdk.collectionTeasers?.(page) ?? sdk.collectionBrowse({ ...page, active: true }),
		postTeasers: (page: Page) => sdk.postTeasers?.(page) ?? sdk.postBrowse({ ...page, active: true }),
		legalPageLinks: () => sdk.legalPageLinks?.() ?? sdk.legalPageBrowse(),
		productExcerpts: (page: Page) =>
			sdk.productExcerpts?.(page) ??
			sdk.productBrowse({
				...page,
				active: true,
				orderBy: "createdAt",
				orderDirection: "desc",
				variants: "none",
			}),
		productRelatedCards: (idOrSlug: string, limit: number) =>
			sdk.productRelatedCards?.({ idOrSlug, limit }) ?? sdk.productRelated({ idOrSlug, limit }),
		async collectionPage(idOrSlug: string, limit: number) {
			if (sdk.collectionPage) {
				const result = await sdk.collectionPage({ idOrSlug, limit });
				if (result.collection && Array.isArray(result.data)) return result;
			}
			// Only the collection route resolves automatic rules and manual positions.
			const collection = await sdk.collectionGet({ idOrSlug });
			if (!collection?.active) return null;
			const page = await sdk.request<APIProductsBrowseResult>(
				`/collections/${encodeURIComponent(collection.slug)}/products`,
				{ query: { limit } },
			);
			const { id, name, slug, description, image, seo, structuredData } = collection;
			return { collection: { id, name, slug, description, image, seo, structuredData }, ...page };
		},
	};
}
