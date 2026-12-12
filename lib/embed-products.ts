import type { JSONContent } from "@tiptap/core";

export function embedProductIds(nodes: JSONContent[]): string[] {
	const ids = new Set<string>();
	const collect = (node: JSONContent) => {
		const products: unknown = node.attrs?.productIds;
		if (node.type === "productEmbed" && Array.isArray(products)) {
			for (const id of products) {
				if (typeof id === "string" && id.length > 0) ids.add(id);
			}
		}
		for (const child of node.content ?? []) collect(child);
	};
	for (const node of nodes) collect(node);
	return [...ids].sort();
}

const MAX_IDS = 100;

export function embedQueries(ids: string[]) {
	return Array.from({ length: Math.ceil(ids.length / MAX_IDS) }, (_, index) => {
		const batch = ids.slice(index * MAX_IDS, (index + 1) * MAX_IDS);
		return { active: true, includeEvents: true, ids: batch.join(","), limit: batch.length };
	});
}
