import { expect, test } from "bun:test";
import {
	CATEGORY_LISTING_PARAMS,
	firstPageAddress,
	listingPageAddress,
	listingPageNumber,
	listingRewrites,
	PRODUCT_LISTING_PARAMS,
} from "@/lib/listing-routes";

test("a page parameter names a page only as a whole number from 1 up", () => {
	expect(listingPageNumber("2")).toBe(2);
	expect(listingPageNumber("17")).toBe(17);
	expect(listingPageNumber(undefined)).toBe(1);
	for (const notAPage of ["1", "0", "-2", "2.5", "1e3", "abc", "", " 2", "02"]) {
		expect(listingPageNumber(notAPage)).toBe(1);
	}
});

test("the first page has the listing's own address, a later page adds its number", () => {
	expect(listingPageAddress("/category/candles", 1)).toBe("/category/candles");
	expect(listingPageAddress("/category/candles", 2)).toBe("/category/candles?page=2");
});

test("an address whose page names the first page belongs at the address without it", () => {
	expect(firstPageAddress("/category/candles", { page: "1" })).toBe("/category/candles");
	expect(firstPageAddress("/category/candles", { page: "0" })).toBe("/category/candles");
	expect(firstPageAddress("/category/candles", { page: "abc", brand: "acme" })).toBe(
		"/category/candles?brand=acme",
	);
});

test("an address with a later page, or with no page, stays where it is", () => {
	expect(firstPageAddress("/category/candles", { page: "2" })).toBeNull();
	expect(firstPageAddress("/category/candles", { brand: "acme" })).toBeNull();
	expect(firstPageAddress("/products", {})).toBeNull();
});

test("a listing address always goes to an internal route: filtered with any listing parameter, default without", () => {
	const listings = [
		{
			source: "/products",
			filtered: "/products-filtered",
			default: "/products-default",
			params: PRODUCT_LISTING_PARAMS,
		},
		{
			source: "/category/:path*",
			filtered: "/category-filtered/:path*",
			default: "/category-default/:path*",
			params: CATEGORY_LISTING_PARAMS,
		},
	];
	for (const listing of listings) {
		const query = listing.params.map((key) => ({ type: "query" as const, key }));
		expect(listingRewrites().filter((rewrite) => rewrite.source === listing.source)).toEqual([
			...query.map((param) => ({ source: listing.source, destination: listing.filtered, has: [param] })),
			{ source: listing.source, destination: listing.default, missing: query },
		]);
	}
});
