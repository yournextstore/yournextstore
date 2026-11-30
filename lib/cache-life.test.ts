import { beforeEach, describe, expect, mock, test } from "bun:test";
import * as nextCache from "next/cache";

// `cacheLife` only works inside a "use cache" scope; here it records what it was asked for.
const lifetimes: unknown[] = [];
mock.module("next/cache", () => ({
	...nextCache,
	cacheLife: (profile: unknown) => {
		lifetimes.push(profile);
	},
}));

const { cacheFallback, cacheUntil, nextChangeAtOf, secondsUntil } = await import("./cache-life");

const NOW = Date.parse("2026-12-01T12:00:00.000Z");
const DAY = 86_400;
const inSeconds = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();

beforeEach(() => {
	lifetimes.length = 0;
});

describe("secondsUntil", () => {
	test("is a day when nothing is scheduled", () => {
		expect(secondsUntil(null, NOW)).toBe(DAY);
		expect(secondsUntil(undefined, NOW)).toBe(DAY);
	});

	test("is the time left until a change later today", () => {
		expect(secondsUntil(inSeconds(300), NOW)).toBe(300);
		expect(secondsUntil(inSeconds(3600), NOW)).toBe(3600);
	});

	test("is capped at a day for a change further away", () => {
		expect(secondsUntil(inSeconds(DAY), NOW)).toBe(DAY);
		expect(secondsUntil(inSeconds(7 * DAY), NOW)).toBe(DAY);
	});

	test("asks again in half a minute when the change is due or already past", () => {
		expect(secondsUntil(inSeconds(5), NOW)).toBe(30);
		expect(secondsUntil(inSeconds(0), NOW)).toBe(30);
		expect(secondsUntil(inSeconds(-3600), NOW)).toBe(30);
	});

	test("rounds up, so the read never goes stale before the change", () => {
		expect(secondsUntil(new Date(NOW + 300_400).toISOString(), NOW)).toBe(301);
	});

	test("is a day for text that is not a time", () => {
		expect(secondsUntil("soon", NOW)).toBe(DAY);
	});
});

describe("nextChangeAtOf", () => {
	test("reads a product's own time and a list's time from its meta", () => {
		expect(nextChangeAtOf({ id: "p1", nextChangeAt: inSeconds(600) })).toBe(inSeconds(600));
		expect(nextChangeAtOf({ data: [], meta: { count: 0, nextChangeAt: inSeconds(900) } })).toBe(
			inSeconds(900),
		);
	});

	test("picks the earliest of several answers", () => {
		expect(
			nextChangeAtOf(
				{ nextChangeAt: inSeconds(900) },
				{ nextChangeAt: null },
				{ nextChangeAt: inSeconds(600) },
			),
		).toBe(inSeconds(600));
	});

	test("is null when nothing is scheduled, the read failed or the API is older", () => {
		expect(nextChangeAtOf()).toBeNull();
		expect(nextChangeAtOf(null, undefined)).toBeNull();
		expect(nextChangeAtOf({ nextChangeAt: null })).toBeNull();
		expect(nextChangeAtOf({ id: "p1" }, { data: [], meta: { count: 0 } })).toBeNull();
		expect(nextChangeAtOf({ nextChangeAt: "soon" })).toBeNull();
	});
});

describe("cacheUntil", () => {
	test("keeps a read with nothing scheduled for a day", () => {
		cacheUntil();
		cacheUntil(null);

		expect(lifetimes).toEqual([
			{ stale: 300, revalidate: DAY, expire: 7 * DAY },
			{ stale: 300, revalidate: DAY, expire: 7 * DAY },
		]);
	});

	test("refreshes a read when its scheduled change is due", () => {
		cacheUntil(new Date(Date.now() + 600_000).toISOString());

		const [lifetime] = lifetimes;
		expect(lifetime).toMatchObject({ stale: 300, expire: 7 * DAY });
		const revalidate = (lifetime as { revalidate: number }).revalidate;
		expect(revalidate).toBeGreaterThan(590);
		expect(revalidate).toBeLessThanOrEqual(600);
	});

	test("never sets a lifetime that takes a page out of the prerender", () => {
		// Next renders a read per request when it expires in under five minutes, goes stale in
		// under thirty seconds or revalidates at zero (AGENTS.md, "Fully static routes").
		cacheUntil(new Date(Date.now() - 60_000).toISOString());

		const [lifetime] = lifetimes as Array<{ stale: number; revalidate: number; expire: number }>;
		expect(lifetime?.revalidate).toBeGreaterThan(0);
		expect(lifetime?.stale).toBeGreaterThanOrEqual(30);
		expect(lifetime?.expire).toBeGreaterThanOrEqual(300);
	});
});

describe("cacheFallback", () => {
	test("keeps what a failed read fell back to for an hour, not a day", () => {
		cacheFallback();

		expect(lifetimes).toEqual(["hours"]);
	});
});
