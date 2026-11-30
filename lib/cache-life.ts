import { cacheLife } from "next/cache";

// How long a cached read lives. The platform tells this storefront when store data changes
// (app/api/revalidate/route.ts), so the lifetime is only the safety net for a lost signal: a day.
// What changes at a set time with no edit (a sale starting or ending) sends no signal. The Store
// API says when that happens next (`nextChangeAt`), and the read lives until then.

const DAY_SECONDS = 24 * 60 * 60;
const WEEK_SECONDS = 7 * DAY_SECONDS;

/**
 * The shortest lifetime of a read whose change is due or already past: the answer came from a
 * cache upstream that had not caught up yet, so the read asks again shortly.
 */
const SOONEST_SECONDS = 30;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null;

const changeTimeOf = (answer: unknown): number[] => {
	if (!isRecord(answer)) return [];
	const own = isRecord(answer.meta) ? answer.meta.nextChangeAt : answer.nextChangeAt;
	const time = typeof own === "string" ? Date.parse(own) : Number.NaN;
	return Number.isFinite(time) ? [time] : [];
};

/**
 * When the given Store API answers change next with no edit: `nextChangeAt` of a product,
 * `meta.nextChangeAt` of a product list, the earliest of several. Null when nothing is scheduled.
 */
export const nextChangeAtOf = (...answers: unknown[]): string | null => {
	const times = answers.flatMap(changeTimeOf);
	return times.length > 0 ? new Date(Math.min(...times)).toISOString() : null;
};

/** Seconds until `nextChangeAt`: a day at the longest, also when nothing is scheduled. */
export const secondsUntil = (nextChangeAt: string | null | undefined, now = Date.now()) => {
	const time = nextChangeAt ? Date.parse(nextChangeAt) : Number.NaN;
	if (!Number.isFinite(time)) return DAY_SECONDS;
	return Math.min(DAY_SECONDS, Math.max(SOONEST_SECONDS, Math.ceil((time - now) / 1000)));
};

/**
 * Sets the lifetime of the cached read it is called in: until `nextChangeAt`, a day at the
 * longest. Call it once per cached function, after `tagKinds()`: with no argument where the read
 * shows nothing that changes on a schedule, and with `nextChangeAtOf(answer)` once the answer is
 * in where it shows prices.
 */
export const cacheUntil = (nextChangeAt?: string | null) =>
	cacheLife({ stale: 300, revalidate: secondsUntil(nextChangeAt), expire: WEEK_SECONDS });

/**
 * The lifetime of a cached read that failed or found nothing, called in place of `cacheUntil`:
 * an hour, so a page built while the Store API was down is not kept for a day.
 */
export const cacheFallback = () => cacheLife("hours");
