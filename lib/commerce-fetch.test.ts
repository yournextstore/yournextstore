import { expect, mock, test } from "bun:test";
import { BUILD_HEADER, createRetryingFetch, withBuildMarker } from "@/lib/commerce-fetch";

const URL_ = "https://yns.cx/api/v1/products/cheese";

const respond = (status: number, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify({ status }), { status, headers });

const setup = (...answers: Array<Response | Error>) => {
	const fetchImpl = mock(async (_url: string, _init: RequestInit) => {
		const answer = answers.shift();
		if (!answer) throw new Error("no answer left");
		if (answer instanceof Error) throw answer;
		return answer;
	});
	const sleep = mock(async (_ms: number) => {});
	return { fetchImpl, sleep, fetch: createRetryingFetch(fetchImpl, { sleep }) };
};

test("retries a GET that answers 500, with backoff", async () => {
	const { fetchImpl, sleep, fetch } = setup(respond(500), respond(502), respond(200));

	const response = await fetch(URL_, { method: "GET" });

	expect(response.status).toBe(200);
	expect(fetchImpl).toHaveBeenCalledTimes(3);
	expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([500, 1000]);
});

test("retries a GET on a dropped connection", async () => {
	const { fetchImpl, fetch } = setup(new TypeError("fetch failed"), respond(200));

	expect((await fetch(URL_, {})).status).toBe(200);
	expect(fetchImpl).toHaveBeenCalledTimes(2);
});

test("returns the last answer after 3 retries", async () => {
	const { fetchImpl, fetch } = setup(respond(500), respond(500), respond(500), respond(503));

	expect((await fetch(URL_, { method: "GET" })).status).toBe(503);
	expect(fetchImpl).toHaveBeenCalledTimes(4);
});

test("leaves a 429 to the Commerce SDK", async () => {
	const { fetchImpl, fetch } = setup(respond(429, { "Retry-After": "3" }));

	expect((await fetch(URL_, { method: "GET" })).status).toBe(429);
	expect(fetchImpl).toHaveBeenCalledTimes(1);
});

test("never retries a write", async () => {
	const { fetchImpl, fetch } = setup(respond(500));

	expect((await fetch(URL_, { method: "POST", body: "{}" })).status).toBe(500);
	expect(fetchImpl).toHaveBeenCalledTimes(1);
});

test("does not retry an answer that won't change", async () => {
	const { fetchImpl, fetch } = setup(respond(404));

	expect((await fetch(URL_, { method: "GET" })).status).toBe(404);
	expect(fetchImpl).toHaveBeenCalledTimes(1);
});

test("does not retry an error that isn't a network failure", async () => {
	const { fetchImpl, fetch } = setup(new Error("boom"));

	await expect(fetch(URL_, { method: "GET" })).rejects.toThrow("boom");
	expect(fetchImpl).toHaveBeenCalledTimes(1);
});

/** A fetch whose answer, or whose body after the headers, never arrives until its signal gives up. */
const stalls =
	(part: "headers" | "body") =>
	(_url: string, init: RequestInit): Promise<Response> => {
		const { signal } = init;
		if (!signal) throw new Error("no signal");
		if (part === "headers") {
			return new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
		}
		const body = new ReadableStream({
			start: (controller) => signal.addEventListener("abort", () => controller.error(signal.reason)),
		});
		return Promise.resolve(new Response(body, { status: 200 }));
	};

const answersAfter = (first: (url: string, init: RequestInit) => Promise<Response>) => {
	const fetchImpl = mock(async (url: string, init: RequestInit) =>
		fetchImpl.mock.calls.length === 1 ? first(url, init) : respond(200),
	);
	const sleep = mock(async (_ms: number) => {});
	return { fetchImpl, fetch: createRetryingFetch(fetchImpl, { sleep, timeoutMs: 10 }) };
};

test("retries a GET whose answer does not arrive in time", async () => {
	const { fetchImpl, fetch } = answersAfter(stalls("headers"));

	expect(await (await fetch(URL_, {})).json()).toEqual({ status: 200 });
	expect(fetchImpl).toHaveBeenCalledTimes(2);
});

test("retries a GET whose body stops arriving after the headers", async () => {
	const { fetchImpl, fetch } = answersAfter(stalls("body"));

	expect(await (await fetch(URL_, {})).json()).toEqual({ status: 200 });
	expect(fetchImpl).toHaveBeenCalledTimes(2);
});

test("hands on the answer's status and headers with its body", async () => {
	const { fetch } = setup(respond(404, { "Content-Type": "application/json" }));

	const response = await fetch(URL_, {});
	expect(response.status).toBe(404);
	expect(response.headers.get("Content-Type")).toBe("application/json");
	expect(await response.json()).toEqual({ status: 404 });
});

test("hands on an answer without a body", async () => {
	const { fetch } = setup(new Response(null, { status: 204 }));

	expect((await fetch(URL_, {})).status).toBe(204);
});

const BUILD_ID = "019a8f3e-5c2d-7b41-9e0a-3d6f2b8c1a47";

test("marks every call with the build that sent it", async () => {
	const { fetchImpl } = setup(respond(200), respond(200));
	const fetch = withBuildMarker(fetchImpl, BUILD_ID);
	const callerHeaders = { "Content-Type": "application/json" };

	await fetch(URL_, { method: "GET", headers: callerHeaders });
	await fetch(URL_, { method: "POST", body: "{}" });

	const sent = fetchImpl.mock.calls.map(([, init]) => new Headers(init.headers));
	expect(sent.map((headers) => headers.get(BUILD_HEADER))).toEqual([BUILD_ID, BUILD_ID]);
	expect(sent[0]?.get("Content-Type")).toBe("application/json");
	// The caller's headers object is left as it was.
	expect(callerHeaders).toEqual({ "Content-Type": "application/json" });
});

test("sends calls unchanged outside a build", async () => {
	const { fetchImpl } = setup(respond(200));

	await withBuildMarker(fetchImpl, undefined)(URL_, { method: "GET" });

	expect(new Headers(fetchImpl.mock.calls[0]?.[1].headers).has(BUILD_HEADER)).toBe(false);
});

test("a marked read still retries, with the header on every attempt", async () => {
	const { fetchImpl, sleep } = setup(respond(503), respond(200));
	const fetch = createRetryingFetch(withBuildMarker(fetchImpl, BUILD_ID), { sleep });

	expect((await fetch(URL_, { method: "GET" })).status).toBe(200);
	expect(fetchImpl.mock.calls.map(([, init]) => new Headers(init.headers).get(BUILD_HEADER))).toEqual([
		BUILD_ID,
		BUILD_ID,
	]);
});
