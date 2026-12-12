import { strict as assert } from "node:assert";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { Commerce } from "commerce-kit";
import type { CompactReads } from "../lib/compact-catalog";

const fixture = process.argv[2];
assert(fixture === "small" || fixture === "graingold", "Choose small or graingold");
const release = process.argv.includes("--release");
assert(!release || fixture === "graingold", "The release budgets use the GrainGold fixture");
const { store } = await Commerce().meGet();
const calls: string[] = [];
const sdk: ReturnType<typeof Commerce> & Partial<CompactReads> = Commerce({
	store: store.id,
	fetch: async (url, init) => {
		const address = new URL(url);
		const post = address.pathname === "/api/v1/posts";
		assert.equal(new Headers(init.headers).has("authorization"), post);
		if (!post) assert.equal(address.searchParams.get("store"), store.id);
		if (address.pathname === "/api/v1/products") {
			assert.equal(address.searchParams.get("active"), "true");
			assert.ok(["card", "paths", "excerpt"].includes(address.searchParams.get("view") ?? ""));
		}
		calls.push(address.pathname);
		return fetch(url, init);
	},
});

async function check<T>(name: string, read: () => Promise<T>, maxRaw: number, maxGzip: number) {
	const start = calls.length;
	const answer = await read();
	const body = Buffer.from(JSON.stringify(answer));
	const gzip = gzipSync(body, { level: 6 }).length;
	const brotli = brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }).length;
	const requests = calls.length - start;
	console.log({ name, requests, bytes: body.length, gzip, brotli });
	assert.equal(requests, 1, name);
	assert.ok(body.length <= maxRaw && gzip <= maxGzip, `${name} exceeded its byte budget`);
	return answer;
}

const small = fixture === "small";
const grid = await check(
	"grid",
	() => sdk.productCards({ active: true, limit: 12 }),
	small ? 13_000 : 45_000,
	small ? 3000 : 10_000,
);
assert.equal(grid.data.length, 12);
assert.equal(
	grid.meta.count,
	small ? 14 : 988,
	"Catalog changed. Review the fixture before changing budgets.",
);
for (const product of grid.data) {
	assert.ok(!("content" in product));
	for (const variant of product.variants) {
		assert.equal(typeof variant.available, "boolean");
		assert.ok(!("stock" in variant));
	}
}
const tree = await check(
	"navigation",
	() => sdk.categoryTree(),
	small ? 1000 : 260_000,
	small ? 500 : 45_000,
);
const root = tree.data[0];
assert.ok(root);
const category = await check("category", () => sdk.categoryGet({ idOrSlug: root.id }), 16_000, 5000);
assert.ok(category && category.slug === root.slug && !("products" in category));
await check("paths", () => sdk.productPaths({ limit: 100 }), 110_000, 24_000);
if (!small) {
	assert.equal(tree.data.length, 939);
	const search = await check(
		"ranked search",
		() => sdk.productCards({ active: true, limit: 12, query: "bett" }),
		400_000,
		40_000,
	);
	assert.equal(search.data.length, 12);
	assert.equal(search.data.flatMap((product) => product.variants).length, 406);
}

function requireCompactViews(client: Partial<CompactReads>): asserts client is CompactReads {
	const methods: (keyof CompactReads)[] = [
		"collectionCards",
		"collectionPage",
		"collectionLinks",
		"collectionTeasers",
		"productRelatedCards",
		"productExcerpts",
		"postTeasers",
		"legalPageLinks",
	];
	for (const name of methods) assert.equal(typeof client[name], "function", `Install a kit with ${name}`);
}

if (release) {
	requireCompactViews(sdk);
	const compact: CompactReads = sdk;
	const shelves = [
		{ idOrSlug: "startseite-ecksofas", limit: 4 },
		{ idOrSlug: "startseite-betten", limit: 8 },
		{ idOrSlug: "bestseller", limit: 4 },
	];
	const totals = { raw: 0, gzip: 0 };
	for (const shelf of shelves) {
		const row = await check(shelf.idOrSlug, () => compact.collectionCards(shelf), 200_000, 25_000);
		assert.equal(row.collection.slug, shelf.idOrSlug);
		assert.equal(row.data.length, shelf.limit);
		assert.ok(!("productCollections" in row.collection));
		const body = Buffer.from(JSON.stringify(row));
		totals.raw += body.length;
		totals.gzip += gzipSync(body, { level: 6 }).length;
	}
	assert.ok(totals.raw <= 200_000 && totals.gzip <= 25_000, "Three shelves exceeded their combined budget");
	const first = grid.data[0];
	assert.ok(first);
	const related = await check(
		"related",
		() => compact.productRelatedCards({ idOrSlug: first.id, limit: 6 }),
		35_000,
		8000,
	);
	assert.equal(related.data.length, 6);
	assert.ok(related.data.every((p) => p.id !== first.id && !("content" in p)));
	const links = await check("collection links", () => compact.collectionLinks({ limit: 5 }), 1000, 500);
	assert.equal(links.data.length, 5);
	const policies = await check("policy links", () => compact.legalPageLinks(), 1000, 500);
	assert.equal(policies.data.length, 3);
	const posts = await check("teasers", () => compact.postTeasers({ limit: 24 }), 16_000, 5000);
	assert.equal(posts.data.length, 24);
	const excerpts = await check("excerpts", () => compact.productExcerpts({ limit: 30 }), 15_000, 5000);
	assert.equal(excerpts.data.length, 30);
}
