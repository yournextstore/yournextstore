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
	"app/search/page.tsx:searchProducts": 'cacheLife("minutes")',
	"app/search/page.tsx:SearchResults": 'cacheLife("minutes")',
	// The year in the footer: no store data, nothing to label.
	"app/footer.tsx:getCopyrightYear": 'cacheLife("days")',
};

/** Reads that carry no store data, so there is no kind to label them with. */
const NO_STORE_DATA = new Set(["app/footer.tsx:getCopyrightYear"]);

/** Reads that fetch products but show no price, so nothing in them changes on a schedule. */
const PRICE_FREE = new Set([
	// Addresses, dates and images for the sitemap and for prerendering.
	"lib/catalog-paths.ts:getAllProducts",
	// Names and links only.
	"app/llms.txt/route.ts:getLlmsTxt",
	// The product's title and description for the page's metadata.
	"app/product/[slug]/page.tsx:generateMetadata",
]);

const PRODUCT_READ =
	/commerce\.(productGet|productBrowse|productRelated)\(|commerce\.request<APIProductsBrowseResult>|productGetCached\(/;

const sourceFiles = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory()
			? sourceFiles(join(dir, entry.name))
			: /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
				? [join(dir, entry.name)]
				: [],
	);

type CachedRead = { id: string; body: string };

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

const reads = SOURCE_DIRS.flatMap((dir) => sourceFiles(join(ROOT, dir))).flatMap((path) =>
	cachedReads(relative(ROOT, path), readFileSync(path, "utf8")),
);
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
});
