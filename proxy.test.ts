import { expect, test } from "bun:test";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";

// `getSubdomainPublicUrl` reads this at call time, so setting it here is enough to keep
// the proxy off the network. The other branch, asking the API, is in proxy-address.test.ts.
process.env.NEXT_PUBLIC_YNS_API_TENANT = "https://acme.yns.cx";
// `lib/commerce` asserts this at import time, and bun skips `.env.local` under NODE_ENV=test.
process.env.YNS_API_KEY ||= "test-key";

const { config, proxy } = await import("./proxy");

const checkoutRequest = (headers: Record<string, string>) =>
	proxy(new NextRequest("https://acme.example/checkout/payment", { method: "POST", headers }));

/** `NextResponse.rewrite` carries the mutated request headers in this internal header. */
const forwardedHeaders = (response: Response) => {
	const middlewareHeaders = response.headers.get("x-middleware-override-headers");
	return new Set(middlewareHeaders?.split(",").map((name) => name.trim()) ?? []);
};

const forwardedValue = (response: Response, name: string) =>
	response.headers.get(`x-middleware-request-${name}`);

test("forwards the browser's Origin untouched", async () => {
	const response = await checkoutRequest({ origin: "https://acme.example" });

	expect(forwardedValue(response, "origin")).toBe("https://acme.example");
	expect(forwardedValue(response, "x-yns-forwarded-origin")).toBe("1");
});

test("a request without an Origin gets none", async () => {
	const response = await checkoutRequest({});

	expect(forwardedHeaders(response).has("origin")).toBe(false);
	expect(forwardedValue(response, "origin")).toBeNull();
});

test("still rewrites to the subdomain path with auth=0", async () => {
	const response = await checkoutRequest({ origin: "https://acme.example" });

	expect(response.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/checkout/payment?auth=0");
});

const get = (path: string) => proxy(new NextRequest(`https://acme.example${path}`));

test("sends old unsubscribe and confirmation links to the platform pages", async () => {
	const unsubscribe = await get("/unsubscribe?token=abc");
	expect(unsubscribe.status).toBe(308);
	expect(unsubscribe.headers.get("location")).toBe("https://yns.cx/n/unsubscribe?token=abc");

	const confirm = await get("/confirm-subscription?token=abc");
	expect(confirm.headers.get("location")).toBe("https://yns.cx/n/confirm?token=abc");
});

test("serves the one-click unsubscribe in place — mailbox providers do not follow redirects", async () => {
	const response = await proxy(
		new NextRequest("https://acme.example/unsubscribe/post?token=abc", { method: "POST" }),
	);

	expect(response.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/n/unsubscribe/post?token=abc");
});

test("redirects an old download link without touching the case-sensitive id", async () => {
	const response = await get("/digital-assets/AbC-dEf_123");

	expect(response.headers.get("location")).toBe("https://yns.cx/api/digital-assets/AbC-dEf_123");
});

test("forwards webhooks registered on this domain to the platform", async () => {
	const frame = await proxy(new NextRequest("https://acme.example/api/frame-webhook", { method: "POST" }));
	expect(frame.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/api/frame-webhook?auth=0");

	const inpost = await proxy(new NextRequest("https://acme.example/api/inpost-webhook", { method: "POST" }));
	expect(inpost.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/api/inpost-webhook");

	// PayNow insists on the shop's own domain, so this address is registered here and
	// forwarded store-less: the store id is in the path.
	const paynow = await proxy(
		new NextRequest("https://acme.example/api/paynow/0199-store/webhooks", { method: "POST" }),
	);
	expect(paynow.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/api/paynow/0199-store/webhooks");
});

test("serves the IndexNow key from the platform, which holds it", async () => {
	const response = await get("/api/indexnow");

	expect(response.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/api/indexnow");
});

const withAccept = (path: string, accept: string) =>
	proxy(new NextRequest(`https://acme.example${path}`, { headers: { accept } }));

test("sends an agent asking a page for Markdown to the platform's Markdown version", async () => {
	const product = await withAccept("/product/blue-mug", "text/markdown");
	expect(product.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/md/product/blue-mug");

	const home = await withAccept("/", "text/plain");
	expect(home.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/md");

	const search = await withAccept("/search?q=mug", "text/markdown, text/html;q=0.9");
	expect(search.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/md/search?q=mug");
});

test("answers `.md` addresses in Markdown whatever the Accept header says", async () => {
	const product = await withAccept("/product/blue-mug.md", "text/html");
	expect(product.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/md/product/blue-mug");

	const collection = await get("/collection/summer.md");
	expect(collection.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/md/collection/summer");

	const home = await get("/index.md");
	expect(home.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/md");
});

test("keeps serving HTML to browsers", async () => {
	const browser = await withAccept(
		"/product/blue-mug",
		"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
	);
	expect(browser.headers.get("x-middleware-rewrite")).toBeNull();

	const anything = await withAccept("/collection/summer", "*/*");
	expect(anything.headers.get("x-middleware-rewrite")).toBeNull();
});

test("leaves pages without a Markdown version alone", async () => {
	const cart = await withAccept("/cart", "text/markdown");
	expect(cart.headers.get("x-middleware-rewrite")).toBeNull();
});

test("answers blog posts and pages in other languages in Markdown", async () => {
	const post = await withAccept("/blog/brewing", "text/markdown");
	expect(post.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/md/blog/brewing");

	const german = await withAccept("/de/product/blaue-tasse?variant=v1", "text/plain");
	expect(german.headers.get("x-middleware-rewrite")).toBe(
		"https://yns.cx/acme/md/product/blaue-tasse?variant=v1&lang=de",
	);

	const frenchPost = await get("/fr/blog/infusion.md");
	expect(frenchPost.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/md/blog/infusion?lang=fr");

	const germanHome = await get("/de/index.md");
	expect(germanHome.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/md?lang=de");
});

const BROWSER = "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,*/*;q=0.8";

test("runs only for agents on page addresses, so browsers' page views skip the proxy", () => {
	const runs = (url: string, accept: string) =>
		unstable_doesMiddlewareMatch({ config, url, headers: { accept } });

	expect(runs("/product/blue-mug", BROWSER)).toBe(false);
	expect(runs("/", BROWSER)).toBe(false);
	expect(runs("/de/blog/x", "*/*")).toBe(false);

	expect(runs("/product/blue-mug", "text/markdown")).toBe(true);
	expect(runs("/", "text/plain")).toBe(true);
	expect(runs("/de", "text/markdown")).toBe(true);
	expect(runs("/de/blog/x", "text/markdown, text/html")).toBe(true);
	expect(runs("/fr/search", "text/markdown")).toBe(true);

	expect(runs("/product/blue-mug.md", BROWSER)).toBe(true);
	expect(runs("/de/collection/sommer.md", BROWSER)).toBe(true);
	expect(runs("/index.md", BROWSER)).toBe(true);
	expect(runs("/it/index.md", BROWSER)).toBe(true);
	expect(runs("/search.md", BROWSER)).toBe(true);

	expect(runs("/about-us", "text/markdown")).toBe(false);
	expect(runs("/logo.svg", "text/plain")).toBe(false);
	expect(runs("/checkout", BROWSER)).toBe(true);
});

test("tells the platform's scripts the shopper's country, so the cookie banner can follow it", async () => {
	const response = await proxy(
		new NextRequest("https://acme.example/_public/tracking/v1/runtime.js", {
			headers: { "x-vercel-ip-country": "DE" },
		}),
	);

	const rewrite = new URL(response.headers.get("x-middleware-rewrite") ?? "");
	expect(rewrite.searchParams.get("store")).toBe("acme");
	expect(rewrite.searchParams.get("country")).toBe("DE");
});

test("names no country for a script request whose country the edge did not see", async () => {
	const response = await proxy(new NextRequest("https://acme.example/_public/kit.js"));

	expect(new URL(response.headers.get("x-middleware-rewrite") ?? "").searchParams.has("country")).toBe(false);
});

test("tells checkout and account pages the shopper's country from the edge, never from the browser", async () => {
	const located = await checkoutRequest({ "x-vercel-ip-country": "PL" });
	expect(forwardedValue(located, "x-yns-shopper-country")).toBe("PL");

	const forged = await checkoutRequest({ "x-yns-shopper-country": "US" });
	expect(forwardedValue(forged, "x-yns-shopper-country")).toBeNull();
});

test("hands the cookies page to the platform, which renders it for this store", async () => {
	expect(unstable_doesMiddlewareMatch({ config, url: "/cookies" })).toBe(true);

	const response = await get("/cookies?lang=de");
	expect(response.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/cookies?lang=de&auth=0");
});

test("hands the UCP profile to the platform, so shopping agents can discover the store", async () => {
	expect(unstable_doesMiddlewareMatch({ config, url: "/.well-known/ucp" })).toBe(true);

	const response = await get("/.well-known/ucp");
	expect(response.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/.well-known/ucp?auth=0");
});

const PREVIEW = "sb-4f2kq9xz.vercel.run";

test("runs on every page of the Design preview, and on no store host", () => {
	const runs = (url: string, host: string) =>
		unstable_doesMiddlewareMatch({ config, url, headers: { host, accept: BROWSER } });

	expect(runs("/", PREVIEW)).toBe(true);
	expect(runs("/collection/body-soaps", PREVIEW)).toBe(true);
	expect(runs("/_next/static/chunks/main.js", PREVIEW)).toBe(false);
	expect(runs("/collection/body-soaps", "localhost:3000")).toBe(true);

	expect(runs("/collection/body-soaps", "acme.example")).toBe(false);
	expect(runs("/collection/body-soaps", "acme.vercel.app")).toBe(false);
});

test("has the Design preview read store data fresh, and leaves the published store cached", async () => {
	const preview = await proxy(
		new NextRequest(`https://${PREVIEW}/collection/body-soaps`, { headers: { host: PREVIEW } }),
	);
	expect(forwardedValue(preview, "cache-control")).toBe("no-cache");

	const screenshot = await proxy(
		new NextRequest("http://localhost:3000/collection/body-soaps", { headers: { host: "localhost:3000" } }),
	);
	expect(forwardedValue(screenshot, "cache-control")).toBe("no-cache");

	const store = await get("/collection/body-soaps");
	expect(forwardedValue(store, "cache-control")).toBeNull();
});

test("still forwards checkout from the Design preview to the platform", async () => {
	const response = await proxy(
		new NextRequest(`https://${PREVIEW}/checkout/payment`, { headers: { host: PREVIEW } }),
	);

	expect(response.headers.get("x-middleware-rewrite")).toBe("https://yns.cx/acme/checkout/payment?auth=0");
});
