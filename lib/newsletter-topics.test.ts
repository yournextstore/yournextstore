import { expect, test } from "bun:test";
import { newsletterTopicsOf } from "@/lib/newsletter-topics";

test("newsletterTopicsOf reads the store's topics", () => {
	const topics = [{ id: "0191abc0-1234-7def-8000-0000000000a1", label: "Run better" }];
	expect(newsletterTopicsOf({ newsletter: { topics } })).toEqual(topics);
});

test("newsletterTopicsOf answers an empty list for a platform without topics", () => {
	expect(newsletterTopicsOf({})).toEqual([]);
});
