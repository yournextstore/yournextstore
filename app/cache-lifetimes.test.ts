import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

// Every cached read is labelled with the kinds of data it shows (`tagKinds`), so the platform's change
// signal refreshes it, and gets its lifetime from lib/cache-life.ts (`cacheUntil`): a day, or less when
// the answer says it changes sooner. A read that sets its own lifetime is refreshed on the wrong
// schedule: every hour for nothing, or a day after a sale started.

const ROOT = join(import.meta.dir, "..");
const SOURCE_DIRS = ["app", "components", "lib"];

/** Reads that keep a lifetime of their own, and why. */
const OWN_LIFETIME: Record<string, string> = {
	// The year in the footer: no store data, nothing to label.
	"app/footer.tsx:getCopyrightYear": 'cacheLife("days")',
};

/** Reads that carry no store data, so there is no kind to label them with. */
const NO_STORE_DATA = new Set(["app/footer.tsx:getCopyrightYear"]);

/** Reads that fetch products but show no price, so nothing in them changes on a schedule. */
const PRICE_FREE = new Set([
	// Names and links only.
	"app/llms.txt/route.ts:getLlmsTxt",
	// The product's title and description for the page's metadata.
	"app/product/[slug]/page.tsx:generateMetadata",
]);

/**
 * Files that call `fetch` on the server, and why. Store API reads go through the Commerce SDK, and a store photo is
 * read only by the image optimizer: a server fetch of one repeats on every instance and revalidation and downloads
 * the full original each time. Files that start with "use client" run in the browser and are not checked.
 */
const SERVER_FETCH: Record<string, string> = {
	"lib/commerce.ts": "The fetch the Commerce SDK itself uses, for Store API calls only.",
	"app/api/auth/[...all]/route.ts":
		"Forwards the platform account area's /api/auth calls to the apex backend.",
	"app/cart/cart-api.ts":
		"Runs in the browser: client components send cart writes to the app's /api/cart routes.",
	"lib/search-suggest.ts":
		"Runs in the browser: the search box asks the platform's keyless, CDN-cached suggest.",
};

const PRODUCT_READ =
	/commerce\s*\.(collectionCards|collectionPage|productGet|productList|productCards|productRelatedCards|productSearch|variantCards)\s*\(|productGetCached\(/;

const sourceFiles = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory()
			? sourceFiles(join(dir, entry.name))
			: /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
				? [join(dir, entry.name)]
				: [],
	);

type CachedRead = { id: string; body: string };
type SourceFile = { path: string; text: string };

/** Each function with a `"use cache"` directive: its name and its body, up to the end of the function. */
const cachedReads = (file: string, source: string): CachedRead[] => {
	const lines = source.split("\n");
	return lines.flatMap((line, index) => {
		if (!/^"use cache(?:: remote)?";$/.test(line.trim())) return [];
		const header = lines
			.slice(0, index)
			.findLast((candidate) => /^(export )?(default )?(async function|const) /.test(candidate));
		const name = /(?:function|const) (\w+)/.exec(header ?? "")?.[1] ?? `line ${index + 1}`;
		const rest = lines.slice(index + 1);
		const end = rest.findIndex((candidate) => /^(\}|\};|\);)$/.test(candidate));
		return [{ id: `${file}:${name}`, body: rest.slice(0, end === -1 ? rest.length : end).join("\n") }];
	});
};

const isUnlabelled = (read: CachedRead) => !NO_STORE_DATA.has(read.id) && !read.body.includes("tagKinds(");

const setsOwnLifetime = (read: CachedRead) =>
	!(read.id in OWN_LIFETIME) && (!read.body.includes("cacheUntil(") || read.body.includes("cacheLife("));

const showsPricesLate = (read: CachedRead) =>
	PRODUCT_READ.test(read.body) &&
	!(read.id in OWN_LIFETIME) &&
	!PRICE_FREE.has(read.id) &&
	!read.body.includes("cacheUntil(nextChangeAtOf(");

/** The argument text of each call `callee` matches in `body`, up to its closing parenthesis. */
const callArguments = (body: string, callee: RegExp) =>
	body
		.split(callee)
		.slice(1)
		.map((rest) => {
			const depths = [...rest].reduce<number[]>((acc, char) => {
				acc.push((acc.at(-1) ?? 1) + (char === "(" ? 1 : char === ")" ? -1 : 0));
				return acc;
			}, []);
			const end = depths.indexOf(0);
			return end === -1 ? rest : rest.slice(0, end);
		});

// A raw request is compact only when its query names a compact view, such as `view: "paths"`.
const COMPACT_VIEW_QUERY =
	/^[^;]*?query:\s*\{[^}]*\bview:\s*["'](?:paths|card|links|teaser|excerpt|summary)["']/;

const usesLegacyCatalogRead = (source: string) =>
	/\.(productBrowse|productRelated|collectionBrowse|collectionGet|postBrowse|legalPageBrowse|categoriesBrowse)\s*(?:\?\.)?\s*\(/.test(
		source,
	) ||
	/\.request<APIProductsBrowseResult>/.test(source) ||
	[
		...source.matchAll(
			/\.request(?:<[^>]*>)?\s*\(\s*["'`]\/(?:products|collections(?:\/[^"'`]+\/products)?)(?:\?|["'`])/g,
		),
	].some((match) => !COMPACT_VIEW_QUERY.test(source.slice((match.index ?? 0) + match[0].length)));

const isClientFile = (text: string) => /^\s*["']use client["'];/.test(text);

const fetchesOnServer = (file: SourceFile) =>
	!(file.path in SERVER_FETCH) && !isClientFile(file.text) && /\bfetch\(/.test(file.text);

const IMAGE_PROCESSING_IMPORT =
	/\b(?:from|import|require)\s*\(?\s*["'](?:sharp|plaiceholder|@plaiceholder\/[^"']+)["']/;

const importsImageProcessing = (file: SourceFile) => IMAGE_PROCESSING_IMPORT.test(file.text);

const sources: SourceFile[] = SOURCE_DIRS.flatMap((dir) => sourceFiles(join(ROOT, dir))).map((path) => ({
	path: relative(ROOT, path),
	text: readFileSync(path, "utf8"),
}));
const reads = sources.flatMap((file) => cachedReads(file.path, file.text));
const idsOf = (found: CachedRead[]) => found.map((read) => read.id);

describe("cached reads", () => {
	test("the scan finds the cached reads", () => {
		expect(reads.length).toBeGreaterThan(30);
		expect(idsOf(reads)).toContain("lib/commerce.ts:productGetCached");
		expect(idsOf(reads)).toContain("components/listing-products.tsx:getListingPage");
		expect(idsOf(reads)).toContain("app/product/[slug]/page.tsx:getProductPageData");
	});

	test("every cached read is labelled with the kinds of data it shows", () => {
		expect(idsOf(reads.filter(isUnlabelled))).toEqual([]);
	});

	test("review changes refresh both the product summary and the page that uses it", () => {
		const detail = reads.find((read) => read.id === "lib/commerce.ts:productGetCached");
		const page = reads.find((read) => read.id === "app/product/[slug]/page.tsx:getProductPageData");
		const tags = [detail, page].map((read) => callArguments(read?.body ?? "", /tagKinds\(/).join());
		expect(tags.every((kinds) => kinds.includes('"review"') && kinds.includes('"product"'))).toBe(true);
		expect(detail?.body).toContain("tagProduct(product.id)");
	});

	test("every cached read takes its lifetime from cacheUntil", () => {
		expect(idsOf(reads.filter(setsOwnLifetime))).toEqual([]);
	});

	test("a read with a lifetime of its own is on the list, with that lifetime", () => {
		const drifted = Object.entries(OWN_LIFETIME)
			.filter(([id, lifetime]) => !reads.find((read) => read.id === id)?.body.includes(lifetime))
			.map(([id]) => id);
		expect(drifted).toEqual([]);
	});

	test("a read that shows product prices lives until their next scheduled change", () => {
		expect(idsOf(reads.filter(showsPricesLate))).toEqual([]);
	});
});

describe("server-side downloads", () => {
	test("cached and uncached reads use compact SDK methods", () => {
		const offenders = sources.filter(({ text }) => usesLegacyCatalogRead(text));
		expect(offenders.map(({ path }) => path)).toEqual([]);
	});

	test("the static shell never passes offer codes or all popup settings to a client", () => {
		const layout = sources.find((file) => file.path === "app/layout.tsx")?.text;
		expect(layout).toBeDefined();
		expect(layout).not.toMatch(/discountCode|sharedCouponCode|settings=\{(?:popup\}|me\.store\.settings)/);
	});

	test("ranked search has one published card read and no per-item requests", () => {
		const source = sources.find((file) => file.path === "app/search/page.tsx")?.text ?? "";
		const calls = callArguments(source, /commerce\.productCards\(/);
		expect(calls).toHaveLength(1);
		expect(calls[0]).toContain("active: true");
		expect(source).not.toMatch(/\.product(?:ReviewsBrowse|Get)\(/);
	});

	test("the product page uses one detail read and leaves list requests to the review helper", () => {
		const page = reads.find((read) => read.id === "app/product/[slug]/page.tsx:getProductPageData");
		const body = page?.body ?? "";
		expect(callArguments(body, /productGetCached\(/)).toHaveLength(1);
		expect(callArguments(body, /getProductReviews\(/)).toHaveLength(1);
		expect(body).not.toMatch(/\.product(?:ReviewsBrowse|Get)\(/);
	});

	test("the scan finds the source files", () => {
		expect(sources.map((file) => file.path)).toContain("lib/commerce.ts");
	});

	test("only the listed files call fetch on the server", () => {
		expect(sources.filter(fetchesOnServer).map((file) => file.path)).toEqual([]);
	});

	test("a file allowed to call fetch is on the list because it still does", () => {
		const stale = Object.keys(SERVER_FETCH).filter((path) => {
			const file = sources.find((candidate) => candidate.path === path);
			return !file || !/\bfetch\(/.test(file.text);
		});
		expect(stale).toEqual([]);
	});

	test("no file imports sharp or plaiceholder", () => {
		expect(sources.filter(importsImageProcessing).map((file) => file.path)).toEqual([]);
	});
});

describe("the checks themselves", () => {
	const read = (body: string) =>
		cachedReads("app/sample.tsx", `async function getSample() {\n\t"use cache";\n${body}\n}\n`);

	test("a read is named after its function and ends with it", () => {
		const [first, second] = cachedReads(
			"lib/sample.ts",
			[
				"export const first = async () => {",
				'\t"use cache";',
				'\ttagKinds("store");',
				"};",
				"",
				"export async function second() {",
				'\t"use cache";',
				"\tcacheUntil();",
				"}",
			].join("\n"),
		);
		expect(first).toEqual({ id: "lib/sample.ts:first", body: '\ttagKinds("store");' });
		expect(second).toEqual({ id: "lib/sample.ts:second", body: "\tcacheUntil();" });
	});

	test("a labelled read on the day lifetime passes", () => {
		const [sample] = read('\ttagKinds("legal");\n\tcacheUntil();\n\treturn commerce.legalPageBrowse();');
		expect(sample && isUnlabelled(sample)).toBe(false);
		expect(sample && setsOwnLifetime(sample)).toBe(false);
		expect(sample && showsPricesLate(sample)).toBe(false);
	});

	test("a read without a label is caught", () => {
		const [sample] = read("\tcacheUntil();\n\treturn commerce.legalPageBrowse();");
		expect(sample && isUnlabelled(sample)).toBe(true);
	});

	test("a read that brings the hourly lifetime back, or sets none, is caught", () => {
		const [hourly] = read(
			'\ttagKinds("legal");\n\tcacheLife("hours");\n\treturn commerce.legalPageBrowse();',
		);
		const [none] = read('\ttagKinds("legal");\n\treturn commerce.legalPageBrowse();');
		expect(hourly && setsOwnLifetime(hourly)).toBe(true);
		expect(none && setsOwnLifetime(none)).toBe(true);
	});

	test.each(["productCards", "collectionPage", "collectionCards", "productRelatedCards"])(
		"%s must follow scheduled price changes",
		(method) => {
			const call = `const result = await commerce.${method}({ limit: 6 });`;
			const [late] = read(`\ttagKinds("product");\n\t${call}\n\tcacheUntil();`);
			const [onTime] = read(`\ttagKinds("product");\n\t${call}\n\tcacheUntil(nextChangeAtOf(result));`);
			expect(late && showsPricesLate(late)).toBe(true);
			expect(onTime && showsPricesLate(onTime)).toBe(false);
		},
	);

	test("full catalog reads and legacy fallbacks are caught even outside cached functions", () => {
		for (const source of [
			"commerce.productBrowse({ active: true })",
			'commerce\n  .productBrowse({ variants: "none" })',
			"commerce.productRelated({ idOrSlug })",
			"commerce.collectionGet({ idOrSlug })",
			"sdk.collectionLinks?.(page) ?? sdk.collectionBrowse(page)",
			'commerce.request("/products?limit=20")',
			"commerce.request<APIProductsBrowseResult>(path)",
			"sdk.request(`/collections/spring/products`)",
		]) {
			expect(usesLegacyCatalogRead(source)).toBe(true);
		}
		expect(usesLegacyCatalogRead("commerce.collectionPage({ idOrSlug })")).toBe(false);
		expect(usesLegacyCatalogRead("commerce.productRelatedCards({ idOrSlug })")).toBe(false);
	});

	test("a server-side fetch is caught; the browser's and the listed ones pass", () => {
		const file = (path: string, text: string) => ({ path, text });
		expect(fetchesOnServer(file("lib/blur.ts", "const response = await fetch(photo);"))).toBe(true);
		expect(fetchesOnServer(file("app/page.tsx", "await globalThis.fetch(url, init);"))).toBe(true);
		expect(fetchesOnServer(file("lib/client.ts", '"use client";\n\nawait fetch("/api/cart");'))).toBe(false);
		expect(fetchesOnServer(file("lib/commerce.ts", "fetch(url, init)"))).toBe(false);
		expect(fetchesOnServer(file("lib/links.tsx", "router.prefetch(href);"))).toBe(false);
	});

	test("an import of sharp or plaiceholder is caught", () => {
		const file = (text: string) => ({ path: "lib/blur.ts", text });
		expect(importsImageProcessing(file('import sharp from "sharp";'))).toBe(true);
		expect(importsImageProcessing(file('import { getPlaiceholder } from "plaiceholder";'))).toBe(true);
		expect(importsImageProcessing(file("const sharp = await import('sharp');"))).toBe(true);
		expect(importsImageProcessing(file('const sharp = require("sharp");'))).toBe(true);
		expect(importsImageProcessing(file('import { withPlaiceholder } from "@plaiceholder/next";'))).toBe(true);
		expect(importsImageProcessing(file('import { sharpen } from "@/lib/sharpen";'))).toBe(false);
	});
});
