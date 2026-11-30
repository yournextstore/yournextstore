import { expect, test } from "bun:test";
import { searchRedirectHref } from "@/lib/search-redirect";

test("sends each kind of store page to its address here", () => {
	expect(searchRedirectHref({ type: "product", id: "p", slug: "narex-chisel" })).toBe(
		"/product/narex-chisel",
	);
	expect(searchRedirectHref({ type: "category", id: "c", slug: "dluta" })).toBe("/category/dluta");
	expect(searchRedirectHref({ type: "collection", id: "c", slug: "lato" })).toBe("/collection/lato");
	expect(searchRedirectHref({ type: "brand", id: "b", slug: "narex" })).toBe("/products?brand=narex");
	expect(searchRedirectHref({ type: "post", id: "p", slug: "jak-ostrzyc" })).toBe("/blog/jak-ostrzyc");
	expect(searchRedirectHref({ type: "path", path: "/contact?topic=returns" })).toBe("/contact?topic=returns");
});

test("never leaves the store", () => {
	expect(searchRedirectHref({ type: "path", path: "https://example.com" })).toBeNull();
	expect(searchRedirectHref({ type: "path", path: "//example.com" })).toBeNull();
	expect(searchRedirectHref({ type: "path", path: "/\\example.com" })).toBeNull();
});
