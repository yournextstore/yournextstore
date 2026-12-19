import { afterAll, beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { config, proxy } from "./proxy";

process.env.NEXT_PUBLIC_YNS_API_TENANT = "https://acme.yns.cx";
process.env.YNS_API_KEY = "test-key";
const realFetch = globalThis.fetch;
const calls: URL[] = [];
const reports: unknown[] = [];
const pending: Promise<unknown>[] = [];
const event = {
	waitUntil: (p: Promise<unknown>) => {
		pending.push(p);
	},
};
const revision = "v2-exact-0123456789abcdef01234567";
const headers = { "x-yns-redirects": revision };
const stubFetch = async (input: string | URL | Request, init?: RequestInit) => {
	const url = new URL(input instanceof Request ? input.url : input);
	if (
		url.origin !== "https://yns.cx" ||
		new Headers(init?.headers).get("authorization") !== "Bearer test-key"
	)
		throw new Error("Wrong tenant");
	if (init?.method === "POST") {
		reports.push(JSON.parse(String(init.body)));
		return new Response(null, { status: 204 });
	}
	calls.push(url);
	const path = url.searchParams.get("path");
	if (path === "/unavailable") return new Response(null, { status: 503 });
	const target = path === "/loop" ? "/Loop/" : "/bed?Farbe=Beige&Size=200x200+cm";
	return Response.json({
		storeId: "acme-id",
		redirect:
			path === "/unknown"
				? null
				: {
						id: "rule-id",
						status: path === "/sale" ? 302 : path === "/sklep" ? 308 : 301,
						forwardQuery: path !== "/sale",
						target,
					},
	});
};
globalThis.fetch = Object.assign(stubFetch, { preconnect: realFetch.preconnect });
afterAll(() => {
	globalThis.fetch = realFetch;
});
beforeEach(() => {
	calls.length = 0;
	reports.length = 0;
	pending.length = 0;
});
const request = (path: string, marker = revision, method = "GET") =>
	proxy(
		new NextRequest(`https://shop.example${path}`, { method, headers: { "x-yns-redirects": marker } }),
		event,
	);

test("the project header wakes the proxy only for candidate pages", () => {
	const matches = (url: string, marked: boolean) =>
		unstable_doesMiddlewareMatch({ config, url, headers: marked ? headers : {} });
	expect(matches("/old.html", true)).toBe(true);
	expect(matches("/old.html", false)).toBe(false);
	expect(matches("/_next/static/file.js", true)).toBe(false);
	expect(matches("/.well-known/yns-redirects", true)).toBe(true);
});

test("shares the lookup but never the visitor's parameters and refreshes on publication", async () => {
	const [first, second] = await Promise.all([
		request("/Old.html?Farbe=Red&tag=one&tag=two"),
		request("/Old.html?utm_source=qa"),
	]);
	expect(first.status).toBe(301);
	expect(first.headers.get("location")).toBe(
		"https://shop.example/bed?Farbe=Beige&Size=200x200+cm&tag=one&tag=two",
	);
	expect(second.headers.get("location")).toBe(
		"https://shop.example/bed?Farbe=Beige&Size=200x200+cm&utm_source=qa",
	);
	await Promise.all(pending);
	expect(reports).toEqual([
		{ id: "rule-id", status: 301, cached: false, path: "/Old.html" },
		{ id: "rule-id", status: 301, cached: true, path: "/Old.html" },
	]);
	expect(calls.map(String)).toEqual(["https://yns.cx/api/internal/storefront/redirect?path=%2FOld.html"]);
	await request("/Old.html", "v2-patterns-1123456789abcdef01234567");
	expect(calls[1]?.searchParams.get("patterns")).toBe("1");
});

test("honors temporary moves and disabling query forwarding", async () => {
	const response = await request("/sale?campaign=x", revision, "HEAD");
	expect(response.status).toBe(302);
	expect(response.headers.get("location")).toBe("https://shop.example/bed?Farbe=Beige&Size=200x200+cm");
});

test("misses, loops and outages leave the storefront in control", async () => {
	const responses = await Promise.all(
		["/unknown", "/unknown", "/loop", "/unavailable"].map((path) => request(path)),
	);
	expect(responses.every((r) => r.headers.get("x-middleware-next") === "1")).toBe(true);
	await request("/unavailable");
	expect(calls).toHaveLength(4);
	expect(reports).toHaveLength(0);
});

test("unmarked traffic and checkout never depend on the redirect API", async () => {
	await request("/about", "");
	await request("/checkout", revision, "POST");
	await request("/product/new", "garbage");
	expect(calls).toHaveLength(0);
});

test("keeps a permanent 308, reports it, and leaves form submissions alone", async () => {
	const response = await request("/sklep?campaign=winter");
	expect(response.status).toBe(308);
	expect(response.headers.get("location")).toContain("campaign=winter");
	await request("/sklep", revision, "POST");
	await Promise.all(pending);
	expect(reports).toEqual([{ id: "rule-id", path: "/sklep", status: 308, cached: false }]);
});

test("proves the managed proxy reached its own store", async () => {
	const response = await request("/.well-known/yns-redirects", revision, "HEAD");
	expect(response.status).toBe(204);
	expect(response.headers.get("x-yns-redirect-store")).toBe("acme-id");
	expect(pending).toHaveLength(0);
	expect(response.headers.get("x-yns-redirects")).toBe(revision);
});

test("checks a real rule behind an old CDN redirect without recording traffic", async () => {
	const response = await request("/.well-known/yns-redirects?sample=%2Fsale", revision, "HEAD");
	expect(calls[0]?.searchParams.get("path")).toBe("/sale");
	expect(response.headers.get("x-yns-redirect-match")).toBe(
		createHash("sha256")
			.update(JSON.stringify(["rule-id", 302, "/bed?Farbe=Beige&Size=200x200+cm", false]))
			.digest("hex"),
	);
	expect(pending).toHaveLength(0);
});
