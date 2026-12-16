import { try_ } from "safe-try";

export type CommerceFetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Answers that say "try again later", not "this request is wrong". A 429 is not here: the Commerce SDK retries it
 * itself, honouring `Retry-After`, for reads and writes alike.
 */
const RETRYABLE_STATUSES = new Set([500, 502, 503, 504]);

/** Waits before the 1st, 2nd and 3rd retry. */
const RETRY_DELAYS_MS = [500, 1000, 2000];

/**
 * How long one read may take, body included, before it is abandoned and retried. A cached read that takes 54 s fails
 * the build, so one stalled connection used to fail it; a healthy read, even a large page, takes a few seconds.
 */
const READ_TIMEOUT_MS = 15_000;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A dropped connection (undici's TypeError "fetch failed") or a read that ran out of time, never a code bug. */
const isNetworkError = (error: Error) =>
	(error instanceof TypeError && /fetch failed|terminated|network/i.test(error.message)) ||
	(error instanceof DOMException && error.name === "TimeoutError");

/**
 * Wraps the fetch the Commerce SDK uses so a read survives a short Store API failure. A build
 * prerenders many pages at once, and one 500 used to fail the whole build. A GET is retried on
 * 500, 502, 503, 504, on network errors and when it has not fully arrived in 15 s, up to 3 times.
 * Writes are never retried: they may have taken effect before the error.
 */
export const createRetryingFetch = (
	fetchImpl: CommerceFetch,
	{ delaysMs = RETRY_DELAYS_MS, sleep = defaultSleep, timeoutMs = READ_TIMEOUT_MS } = {},
): CommerceFetch => {
	const retry = async (url: string, init: RequestInit, attempt: number, delayMs: number) => {
		await sleep(delayMs);
		return attemptFetch(url, init, attempt + 1);
	};
	const attemptFetch = async (url: string, init: RequestInit, attempt: number): Promise<Response> => {
		const delayMs = delaysMs[attempt];
		if ((init.method ?? "GET").toUpperCase() !== "GET" || delayMs === undefined) {
			return fetchImpl(url, init);
		}
		const timeout = AbortSignal.timeout(timeoutMs);
		const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
		const [error, response] = await try_(fetchImpl(url, { ...init, signal }));
		if (error) {
			if (!isNetworkError(error)) throw error;
			return retry(url, init, attempt, delayMs);
		}
		if (RETRYABLE_STATUSES.has(response.status)) {
			// Free the connection: this answer is never read.
			await response.body?.cancel();
			return retry(url, init, attempt, delayMs);
		}
		// The body is read here, under the same time limit: the SDK reads it only after this returns, where a body
		// that stalls or times out could no longer be retried.
		const [bodyError, body] = await try_(response.arrayBuffer());
		if (bodyError) {
			if (!isNetworkError(bodyError)) throw bodyError;
			return retry(url, init, attempt, delayMs);
		}
		// An empty body is handed on as none: a 204 may not carry even an empty one.
		return new Response(body.byteLength > 0 ? body : null, {
			status: response.status,
			statusText: response.statusText,
			headers: response.headers,
		});
	};
	return (url, init) => attemptFetch(url, init, 0);
};

/** The header that tells the platform a Store API call came from a storefront build, not a shopper. */
export const BUILD_HEADER = "x-yns-build";

/**
 * Marks every Store API call with the build that sent it, so the platform can see how much of its traffic
 * comes from builds. `buildId` is our build machines' `BUILD_ID` (the build job's id). It is unset on Vercel's
 * runtime and on Vercel-built deploys, and then calls go out unchanged. The platform only logs the header.
 */
export const withBuildMarker = (fetchImpl: CommerceFetch, buildId: string | undefined): CommerceFetch =>
	buildId
		? (url, init) => {
				const headers = new Headers(init.headers);
				headers.set(BUILD_HEADER, buildId);
				return fetchImpl(url, { ...init, headers });
			}
		: fetchImpl;
