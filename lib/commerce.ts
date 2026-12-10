import { type APIProductCardsQueryParams, type APIProductCardsResult, Commerce } from "commerce-kit";
import { try_ } from "safe-try";
import { cacheFallback, cacheUntil, nextChangeAtOf } from "@/lib/cache-life";
import { tagKinds, tagProduct } from "@/lib/cache-tags";
import { createRetryingFetch, withBuildMarker } from "@/lib/commerce-fetch";
import { invariant } from "@/lib/invariant";

// Override the API host (defaults to yns.store / yns.cx by key prefix). Useful for
// pointing at a dev deployment, e.g. YNS_API_URL=https://dev.axelgrubba.com
const endpoint = process.env.YNS_API_URL || undefined;

// Fail loudly at boot — without the key every SDK call surfaces as an opaque API error.
invariant(
	process.env.YNS_API_KEY,
	"Missing YNS_API_KEY environment variable. Add it to .env.local (see .env.example).",
);

// DEBUG_COMMERCE=1 logs every Store API call on the server: method, path, status and the time until the response
// headers arrived (a retry is its own line). Unset, the SDK uses the global fetch and nothing is logged.
// `performance.now()` is telemetry to Next, so timing inside a "use cache" scope or a prerender is allowed.
const fetchWithTimings = process.env.DEBUG_COMMERCE
	? async (url: string, init: RequestInit) => {
			const start = performance.now();
			const { pathname, search } = new URL(url);
			const call = `[commerce] ${init.method ?? "GET"} ${pathname}${search}`;
			const elapsed = () => `${Math.round(performance.now() - start)}ms`;
			try {
				const response = await fetch(url, init);
				console.log(`${call} ${response.status} ${elapsed()}`);
				return response;
			} catch (error) {
				console.log(`${call} failed ${elapsed()}`);
				throw error;
			}
		}
	: undefined;

// Every read retries a short Store API failure (5xx, a dropped connection) before the SDK sees it; the SDK itself
// retries a 429. During a build on our build machines, every call also names the build that sent it
// (`withBuildMarker`).
const commerceFetch = createRetryingFetch(
	withBuildMarker(fetchWithTimings ?? ((url, init) => fetch(url, init)), process.env.BUILD_ID),
);

const client = Commerce({
	token: process.env.YNS_API_KEY,
	endpoint,
	fetch: commerceFetch,
});

/**
 * A full catalogue page (100 products) is a multi-megabyte response, and during a build hundreds of prerenders fetch
 * at once; a body can arrive corrupted (`SyntaxError: Bad control character` while the API's own response is clean).
 * Callers turn an error into an empty list, which "use cache" then keeps in a static page for a day, so a browse
 * read retries twice on a parse or network error first. `commerceFetch` retries a failed request; this also covers a
 * body that breaks off while the SDK reads it.
 */
const RETRIES = 2;

async function withRetry<T>(request: () => Promise<T>, attempt = 0): Promise<T> {
	try {
		return await request();
	} catch (error) {
		// A corrupted body (SyntaxError) or a dropped connection (undici's TypeError "fetch failed"), never a code bug.
		const transient =
			error instanceof SyntaxError ||
			(error instanceof TypeError && /fetch failed|terminated|network/i.test(error.message));
		if (!transient || attempt >= RETRIES) throw error;
		await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
		return withRetry(request, attempt + 1);
	}
}

const browse = client.productBrowse.bind(client);

export const commerce = Object.assign(client, {
	productBrowse: (...args: Parameters<typeof browse>) => withRetry(() => browse(...args)),
	/**
	 * A page of product cards (`view=card`): what a product card shows, about a quarter of the bytes of full products.
	 * Card variants say whether they can be bought (`available`), not how many are left. The SDK has no method for
	 * this view.
	 */
	productCards: (query: Omit<APIProductCardsQueryParams, "view">) =>
		withRetry(() =>
			client.request<APIProductCardsResult>("/products", { query: { ...query, view: "card" } }),
		),
});

// Plain "use cache" (not "remote") so store settings can be part of the static
// shell — remote-cached entries defer to request time and block prerendering
// for everything that depends on them (metadata, <html lang>, nav links).
export const meGetCached = async (token?: string) => {
	"use cache";
	tagKinds("store");
	cacheUntil();

	const commerce = Commerce({ token, endpoint, fetch: commerceFetch });
	return commerce.meGet();
};

// `productGet` throws the API error rather than resolving null for a missing product; null here
// lets a page answer 404. Cached on its own, so a page's metadata and body share one read.
export const productGetCached = async (idOrSlug: string) => {
	"use cache";
	tagKinds("product");
	const [error, product] = await try_(commerce.productGet({ idOrSlug }));
	if (error || !product) {
		cacheFallback();
		return null;
	}
	tagProduct(product.id);
	cacheUntil(nextChangeAtOf(product));
	return product;
};

// Store name + description for page-level metadata. Same cache posture as the
// root layout's getStoreMetadata so it stays in the static shell.
export async function getStoreSeo() {
	"use cache";
	tagKinds("store");

	const [error, me] = await try_(meGetCached());
	if (error) {
		cacheFallback();
		return { storeName: "Your Next Store", storeDescription: null };
	}
	cacheUntil();
	return {
		storeName: me.store.name || "Your Next Store",
		storeDescription: me.store.settings?.storeDescription || null,
	};
}

export function getStoreFaviconUrl(
	settings: Awaited<ReturnType<typeof commerce.meGet>>["store"]["settings"],
) {
	const faviconUrl =
		settings?.favicon?.imageUrl ??
		(typeof settings?.logo === "string" ? settings.logo : settings?.logo?.imageUrl) ??
		null;

	return faviconUrl;
}

export function getCanonicalUrl(): string {
	if (process.env.NEXT_PUBLIC_URL) {
		return process.env.NEXT_PUBLIC_URL.replace(/\/$/, "");
	}
	if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
		return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
	}
	if (process.env.VERCEL_URL) {
		return `https://${process.env.VERCEL_URL}`;
	}
	return "http://localhost:3000";
}

// Memoized per isolate: the proxy calls this on every proxied request, and the
// fallback branch is a network round trip that "use cache" does not shield in
// the middleware runtime. The result is deployment-constant, so caching the
// promise is safe; a rejection clears it so a transient failure can retry.
let subdomainPublicUrlPromise: ReturnType<typeof resolveSubdomainPublicUrl> | null = null;
export const getSubdomainPublicUrl = () => {
	subdomainPublicUrlPromise ??= resolveSubdomainPublicUrl().catch((error) => {
		subdomainPublicUrlPromise = null;
		throw error;
	});
	return subdomainPublicUrlPromise;
};

const resolveSubdomainPublicUrl = async () => {
	const tenant = process.env.NEXT_PUBLIC_YNS_API_TENANT;
	if (tenant) {
		const tenantUrl = new URL(tenant);
		const [subdomain, ...base] = tenantUrl.host.split(".");
		const apiHost = base.join(".");
		if (subdomain && apiHost) {
			return {
				subdomain,
				// Preserve the tenant's scheme/port so local http backends work (not just https).
				publicUrl: `${tenantUrl.protocol}//${apiHost}`,
			};
		}
	}

	// fallback to fetching from the API if env variable is not set or invalid
	const {
		store: { subdomain },
		publicUrl,
	} = await meGetCached(process.env.YNS_API_KEY);
	return { subdomain, publicUrl };
};
