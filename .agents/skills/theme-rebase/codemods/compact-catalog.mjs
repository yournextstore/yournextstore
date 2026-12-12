import { readFileSync, writeFileSync } from "node:fs";

const menu = /const collections = await commerce\.collectionBrowse\(\{ active: true, limit: 5 \}\);/g;
const policies = /const pages = await commerce\.legalPageBrowse\(\);/g;
const cards = /\bcommerce\.productBrowse\(\{ active: true, limit(?:: (?:\d+|[A-Z_]+))? \}\)/g;

export function compactTheme(source) {
	if (!source.includes('from "@/lib/commerce"') || source.includes("bun:test")) return source;
	const links = source.includes("collections.data") && !/\bcollection\.(?!name\b|slug\b|id\b)/.test(source)
		? source.replace(menu, "const collections = await getCollectionLinks();")
		: source;
	const navigation = links !== source ? links.replaceAll("collections.data", "collections") : links;
	const legal = navigation.includes("pages.data") && !/\bpage\.(?!label\b|href\b|id\b)/.test(navigation)
		? navigation.replace(policies, "const pages = await getAllLegalPages();")
		: navigation;
	const footer = legal !== navigation ? legal.replaceAll("pages.data", "pages").replaceAll("page.href", "page.path") : legal;
	const imports = [
		...(links !== source && !source.includes("getCollectionLinks") ? ["getCollectionLinks"] : []),
		...(legal !== navigation && !source.includes("getAllLegalPages") ? ["getAllLegalPages"] : []),
	];
	const withImports = imports.length
		? footer.replace(/^import /m, `import { ${imports.join(", ")} } from "@/lib/catalog-paths";\nimport `)
		: footer;
	// A theme reading stock or detail fields needs its own variant and pricing review.
	if (/\.(stock|content|summary|attributes|prices|bundleProducts)\b/.test(withImports)) return withImports;
	return withImports.replace(cards, (call) => call.replace("productBrowse", "productCards"));
}

if (import.meta.main) {
	for (const file of process.argv.slice(2)) {
		const source = readFileSync(file, "utf8");
		const next = compactTheme(source);
		if (next !== source) writeFileSync(file, next);
	}
}
