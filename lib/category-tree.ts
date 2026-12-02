// A category's place in the store's category tree: what is above it (the breadcrumb) and what is below it (the
// subcategories a category page links to). Pure functions over the category list of lib/catalog-paths.ts.

export type CategoryNode = {
	id: string;
	name: string;
	/** Its address after `/category/`. */
	path: string;
	parentId: string | null;
	image: string | null;
	/** Hidden from search engines by the merchant. */
	hidden: boolean;
};

/** Deeper trees than this are a loop in the data, not a shop. */
const MAX_DEPTH = 20;

/** The category and everything above it, from the top of the tree down to the category itself. */
export function categoryTrail(categories: readonly CategoryNode[], id: string): CategoryNode[] {
	const byId = new Map(categories.map((category) => [category.id, category] as const));
	const climb = (current: string | null, depth: number): CategoryNode[] => {
		const category = current ? byId.get(current) : undefined;
		if (!category || depth >= MAX_DEPTH) return [];
		return [...climb(category.parentId, depth + 1), category];
	};
	return climb(id, 0);
}

export type Subcategories = {
	/** Subcategories that list products, in the store's order. */
	categories: CategoryNode[];
	/** Subcategories that only group others (Size > 160x200, 180x200), each with the categories it holds. */
	groups: { heading: CategoryNode; categories: CategoryNode[] }[];
};

/**
 * What a category page links to below itself. A subcategory the merchant hid from search engines that has
 * subcategories of its own is a heading: it shows as a label over them instead of as a tile.
 */
export function subcategoriesOf(categories: readonly CategoryNode[], id: string): Subcategories {
	const childrenOf = Map.groupBy(
		categories.filter((category) => category.parentId !== null),
		(category) => category.parentId,
	);
	const children = childrenOf.get(id) ?? [];
	const isHeading = (category: CategoryNode) => category.hidden && childrenOf.has(category.id);
	return {
		categories: children.filter((category) => !isHeading(category)),
		groups: children
			.filter(isHeading)
			.map((heading) => ({ heading, categories: childrenOf.get(heading.id) ?? [] })),
	};
}
