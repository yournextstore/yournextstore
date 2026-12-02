import { expect, test } from "bun:test";
import { richTextLink } from "@/lib/rich-text-link";

const EDITOR_DEFAULTS = { target: "_blank", rel: "noopener noreferrer nofollow" };

test("a link to one of the store's own pages opens in place and is followed", () => {
	expect(richTextLink({ href: "/category/beds", ...EDITOR_DEFAULTS })).toEqual({ href: "/category/beds" });
	expect(richTextLink({ href: "#sizes", target: null, rel: null })).toEqual({ href: "#sizes" });
});

test("a link to another site opens in a new tab and is not followed, unless the text says otherwise", () => {
	expect(richTextLink({ href: "https://example.com/guide", target: null, rel: null })).toEqual({
		href: "https://example.com/guide",
		...EDITOR_DEFAULTS,
	});
	expect(richTextLink({ href: "https://partner.example", target: "_self", rel: "noopener" })).toEqual({
		href: "https://partner.example",
		target: "_self",
		rel: "noopener",
	});
	expect(richTextLink({ href: "//cdn.example/file" })).toBeNull();
});

test("mail and phone links are kept as they are", () => {
	expect(richTextLink({ href: "mailto:hello@example.com", ...EDITOR_DEFAULTS })).toEqual({
		href: "mailto:hello@example.com",
	});
	expect(richTextLink({ href: "tel:+43123456" })).toEqual({ href: "tel:+43123456" });
});

test("an address that is no page is not a link", () => {
	expect(richTextLink({ href: "javascript:alert(1)" })).toBeNull();
	expect(richTextLink({ href: "data:text/html,x" })).toBeNull();
	expect(richTextLink({ href: " " })).toBeNull();
	expect(richTextLink(null)).toBeNull();
});
