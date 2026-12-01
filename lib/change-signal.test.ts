import { describe, expect, test } from "bun:test";
import { createHmac } from "node:crypto";
import { CACHE_KINDS, cacheKindTag, readChangeSignal, staleTags } from "./change-signal";

const secret = "store-secret";
const PRODUCT_A = "01920000-0000-7000-8000-00000000000a";
const PRODUCT_B = "01920000-0000-7000-8000-00000000000b";
const now = 1_700_000_000_000;
const sign = (timestamp: number, body: string, key = secret) =>
	createHmac("sha256", key).update(`${timestamp}.${body}`).digest("hex");

const signal = (body: string, overrides: Partial<Parameters<typeof readChangeSignal>[0]> = {}) =>
	readChangeSignal({
		secret,
		timestampHeader: String(now),
		signatureHeader: sign(now, body),
		body,
		now,
		...overrides,
	});

describe("readChangeSignal", () => {
	test("accepts a signed signal and returns the kinds it names", () => {
		expect(signal('{"kinds":["product","collection"]}')).toEqual({
			ok: true,
			kinds: ["product", "collection"],
			products: [],
		});
	});

	test("skips kinds this template does not know and repeats", () => {
		expect(signal('{"kinds":["product","product","warehouse"]}')).toEqual({
			ok: true,
			kinds: ["product"],
			products: [],
		});
	});

	test("returns the products a signal names, once each", () => {
		const body = `{"kinds":["product"],"products":["${PRODUCT_A}","${PRODUCT_B}","${PRODUCT_A}"]}`;
		expect(signal(body)).toEqual({ ok: true, kinds: ["product"], products: [PRODUCT_A, PRODUCT_B] });
	});

	test("names no product when the list is not one of product ids, so every product is refreshed", () => {
		expect(signal('{"kinds":["product"],"products":["../x", 7]}')).toMatchObject({ products: [] });
		expect(signal('{"kinds":["product"],"products":"all"}')).toMatchObject({ products: [] });
	});

	test("refuses every call when the storefront has no secret", () => {
		const result = signal('{"kinds":["product"]}', { secret: undefined });
		expect(result).toMatchObject({ ok: false, status: 401 });
	});

	test("refuses a wrong or missing signature", () => {
		const body = '{"kinds":["product"]}';
		expect(signal(body, { signatureHeader: sign(now, body, "another-secret") })).toMatchObject({
			ok: false,
			status: 401,
		});
		expect(signal(body, { signatureHeader: null })).toMatchObject({ ok: false, status: 401 });
		expect(signal(body, { signatureHeader: "short" })).toMatchObject({ ok: false, status: 401 });
	});

	test("refuses a body that was changed after signing", () => {
		const result = signal('{"kinds":["post"]}', { signatureHeader: sign(now, '{"kinds":["product"]}') });
		expect(result).toMatchObject({ ok: false, status: 401 });
	});

	test("refuses a signal older than five minutes, or without a timestamp", () => {
		const body = '{"kinds":["product"]}';
		const old = now - 6 * 60 * 1000;
		expect(signal(body, { timestampHeader: String(old), signatureHeader: sign(old, body) })).toMatchObject({
			ok: false,
			status: 401,
		});
		expect(signal(body, { timestampHeader: null })).toMatchObject({ ok: false, status: 401 });
		expect(signal(body, { timestampHeader: "soon" })).toMatchObject({ ok: false, status: 401 });
	});

	test("answers 400 for a signed body that is not a list of kinds", () => {
		expect(signal("not json")).toMatchObject({ ok: false, status: 400 });
		expect(signal('{"kinds":"product"}')).toMatchObject({ ok: false, status: 400 });
	});
});

describe("staleTags", () => {
	test("marks the kinds a signal names", () => {
		expect(staleTags({ kinds: ["product", "collection"], products: [] })).toEqual([
			"yns-product",
			"yns-collection",
		]);
	});

	test("marks only the named products, not every product, and keeps the other kinds", () => {
		expect(staleTags({ kinds: ["product", "review"], products: [PRODUCT_A, PRODUCT_B] })).toEqual([
			"yns-review",
			`yns-product-${PRODUCT_A}`,
			`yns-product-${PRODUCT_B}`,
		]);
	});
});

describe("cacheKindTag", () => {
	test("gives every kind its own tag", () => {
		const tags = CACHE_KINDS.map(cacheKindTag);
		expect(new Set(tags).size).toBe(CACHE_KINDS.length);
		expect(cacheKindTag("product")).toBe("yns-product");
	});
});
