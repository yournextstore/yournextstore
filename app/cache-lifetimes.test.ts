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
	// Search answers are not refreshed by a signal per query; they stay short-lived.
	"app/search/page.tsx:getSearchFacets": 'cacheLife("minutes")',
	"app/search/page.tsx:searchProducts": "Math.min(60, secondsUntil(nextChangeAtOf(result)))",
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
 * Reads that list full products, and why neither cards (`commerce.productCards`, about a quarter of the bytes) nor a
 * list without variants (`variants: "none"`) will do. A page of full products runs to megabytes.
 */
const FULL_PRODUCT_LISTS: Record<string, string> = {
	"app/collection/[slug]/page.tsx:getCollectionProducts":
		"Only the collection's own endpoint resolves automatic collections and their sort order; it has no card view.",
	"app/product/[slug]/related-products.tsx:getRelatedProducts":
		"The related products endpoint has no card view.",
};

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
	/commerce\.(productGet|productBrowse|productCards|productRelated)\(|commerce\.request<APIProductsBrowseResult>|productGetCached\(/;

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
		if (line.trim() !== '"use cache";') return [];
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

const readsFullProductList = (read: CachedRead) =>
	!(read.id in FULL_PRODUCT_LISTS) &&
	(/commerce\s*\.(productRelated\(|request<APIProductsBrowseResult>)/.test(read.body) ||
		callArguments(read.body, /commerce\s*\.productBrowse\(/).some(
			(args) => !args.includes('variants: "none"'),
		));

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

	test("a read that lists products reads cards or leaves the variants out", () => {
		expect(idsOf(reads.filter(readsFullProductList))).toEqual([]);
	});

	test("a read allowed to list full products is on the list because it still does", () => {
		const stale = Object.keys(FULL_PRODUCT_LISTS).filter((id) => {
			const read = reads.find((candidate) => candidate.id === id);
			return !read || !readsFullProductList({ id: "app/unlisted.tsx:read", body: read.body });
		});
		expect(stale).toEqual([]);
	});
});

describe("server-side downloads", () => {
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

	test("a read that shows prices without following their schedule is caught", () => {
		const [late] = read(
			'\ttagKinds("product");\n\tcacheUntil();\n\treturn commerce.productBrowse({ active: true });',
		);
		const [onTime] = read(
			'\ttagKinds("product");\n\tconst result = await commerce.productBrowse({ active: true });\n\tcacheUntil(nextChangeAtOf(result));\n\treturn result;',
		);
		expect(late && showsPricesLate(late)).toBe(true);
		expect(onTime && showsPricesLate(onTime)).toBe(false);
	});

	test("a read that lists full products is caught, cards and lists without variants pass", () => {
		const [full] = read(
			'\ttagKinds("product");\n\tconst result = await commerce.productBrowse({\n\t\tactive: true,\n\t\t...toFilters(query),\n\t});',
		);
		const [related] = read('\ttagKinds("product");\n\treturn commerce.productRelated({ idOrSlug });');
		const [chained] = read(
			'\ttagKinds("product");\n\treturn commerce\n\t\t.productBrowse({ active: true })\n\t\t.catch(() => null);',
		);
		const [chainedWithoutVariants] = read(
			'\ttagKinds("product");\n\treturn commerce\n\t\t.productBrowse({ active: true, variants: "none" })\n\t\t.catch(() => null);',
		);
		const [request] = read(
			'\ttagKinds("product");\n\treturn commerce.request<APIProductsBrowseResult>("/collections/x/products");',
		);
		const [cards] = read('\ttagKinds("product");\n\treturn commerce.productCards({ active: true });');
		const [withoutVariants] = read(
			'\ttagKinds("product");\n\treturn commerce.productBrowse({\n\t\tactive: true,\n\t\tvariants: "none",\n\t});',
		);
		const [nextCallFull] = read(
			'\ttagKinds("product");\n\tconst names = await commerce.productBrowse({ active: true, variants: "none" });\n\tconst full = await commerce.productBrowse({ active: true });',
		);
		expect(full && readsFullProductList(full)).toBe(true);
		expect(related && readsFullProductList(related)).toBe(true);
		expect(chained && readsFullProductList(chained)).toBe(true);
		expect(chainedWithoutVariants && readsFullProductList(chainedWithoutVariants)).toBe(false);
		expect(request && readsFullProductList(request)).toBe(true);
		expect(cards && readsFullProductList(cards)).toBe(false);
		expect(withoutVariants && readsFullProductList(withoutVariants)).toBe(false);
		expect(nextCallFull && readsFullProductList(nextCallFull)).toBe(true);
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
