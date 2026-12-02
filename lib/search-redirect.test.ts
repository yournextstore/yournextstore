import { expect, test } from "bun:test";
import { searchRedirectHref } from "@/lib/search-redirect";

// Built outside the calls: the API sends `name` with every redirect, and a literal passed straight
// in would fail to type-check against a commerce-kit from before `name` was typed.
const redirects = {
	product: { type: "product", id: "p", slug: "narex-chisel", name: "Narex chisel" },
	category: { type: "category", id: "c", slug: "dluta", name: "Dłuta" },
	collection: { type: "collection", id: "c", slug: "lato", name: "Lato" },
	brand: { type: "brand", id: "b", slug: "narex", name: "Narex" },
	post: { type: "post", id: "p", slug: "jak-ostrzyc", name: "Jak ostrzyć" },
	path: { type: "path", path: "/contact?topic=returns", name: "Returns" },
	absolute: { type: "path", path: "https://example.com", name: "Example" },
	protocolRelative: { type: "path", path: "//example.com", name: "Example" },
	backslash: { type: "path", path: "/\\example.com", name: "Example" },
} as const;

test("sends each kind of store page to its address here", () => {
	expect(searchRedirectHref(redirects.product)).toBe("/product/narex-chisel");
	expect(searchRedirectHref(redirects.category)).toBe("/category/dluta");
	expect(searchRedirectHref(redirects.collection)).toBe("/collection/lato");
	expect(searchRedirectHref(redirects.brand)).toBe("/products?brand=narex");
	expect(searchRedirectHref(redirects.post)).toBe("/blog/jak-ostrzyc");
	expect(searchRedirectHref(redirects.path)).toBe("/contact?topic=returns");
});

test("never leaves the store", () => {
	expect(searchRedirectHref(redirects.absolute)).toBeNull();
	expect(searchRedirectHref(redirects.protocolRelative)).toBeNull();
	expect(searchRedirectHref(redirects.backslash)).toBeNull();
});
