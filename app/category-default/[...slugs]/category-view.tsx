import type { Metadata } from "next";
import Link from "next/link";
import { permanentRedirect } from "next/navigation";
import { Fragment } from "react";
import { try_ } from "safe-try";
import { CategorySubcategories } from "@/components/category-subcategories";
import { getListingPage, ListingProducts } from "@/components/listing-products";
import { NotFoundGuard } from "@/components/not-found-guard";
import { ProductFilters, ProductFiltersMobile } from "@/components/sections/product-filters";
import { TiptapRenderer } from "@/components/tiptap-renderer";
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { cacheFallback, cacheUntil } from "@/lib/cache-life";
import { tagKinds } from "@/lib/cache-tags";
import { getAllCategories } from "@/lib/catalog-paths";
import { categoryTrail, subcategoriesOf } from "@/lib/category-tree";
import { commerce } from "@/lib/commerce";
import { getFilterFacets, hasFacets } from "@/lib/facets";
import { buildFaqJsonLd, faqEntries } from "@/lib/faq";
import { hiddenFromSearchMetadata } from "@/lib/hidden-from-search";
import { buildCategoryBreadcrumbJsonLd, JsonLdScript } from "@/lib/json-ld";
import { type CategoryListingParams, listingPageAddress, listingPageNumber } from "@/lib/listing-routes";

// The SDK loads the parent chain up to 2 levels deep (self -> parent -> grandparent),
// so the canonical path is capped at 3 segments (e.g. fashion/tops/t-shirts).
type CategoryLike = { name: string; slug: string; parent?: CategoryLike | null };

const flattenParents = (category: CategoryLike): Array<{ name: string; slug: string }> => {
	const parent = category.parent;
	return [...(parent ? flattenParents(parent) : []), { name: category.name, slug: category.slug }];
};

/** `page` is the listing's `page` parameter: from the second page on, the page has its own canonical and title. */
export async function categoryMetadata(slugs: string[], page?: string): Promise<Metadata> {
	const slug = slugs.at(-1);
	if (!slug) {
		return { title: "Category Not Found", robots: { index: false, follow: true } };
	}

	const category = await getCategoryData(slug);
	if (!category?.active) {
		return { title: "Category Not Found", robots: { index: false, follow: true } };
	}

	const canonicalPath = flattenParents(category as CategoryLike)
		.map((c) => c.slug)
		.join("/");
	const pageNum = listingPageNumber(page);
	const later = pageNum > 1;
	// A canonical the merchant set names the first page; a later page is its own address.
	const canonical = later
		? listingPageAddress(`/category/${canonicalPath}`, pageNum)
		: category.seo?.canonical || `/category/${canonicalPath}`;
	const firstTitle = category.seo?.title || category.name;
	const firstDescription = category.seo?.description || `Shop the ${category.name} category.`;
	const title = later ? `${firstTitle} — Page ${pageNum}` : firstTitle;
	const description = later ? `${firstDescription} Page ${pageNum}.` : firstDescription;

	return {
		title,
		description,
		alternates: { canonical },
		...hiddenFromSearchMetadata(category),
		openGraph: {
			type: "website",
			title,
			description,
			url: canonical,
			images: category.image ? [{ url: category.image, alt: category.name }] : undefined,
		},
		twitter: {
			card: category.image ? "summary_large_image" : "summary",
			title,
			description,
			images: category.image ? [category.image] : undefined,
		},
	};
}

// The SDK throws on a 404 despite its `| null` type. Without the null, the `!category`
// branches never run and an unknown slug answers 200 with the error page.
const getCategoryData = async (slug: string) => {
	"use cache";
	tagKinds("category", "product");
	const [error, category] = await try_(commerce.categoryGet({ idOrSlug: slug }));
	if (error) {
		cacheFallback();
		return null;
	}
	cacheUntil();
	return category;
};

/** Whether a category address leads nowhere: the check NotFoundGuard runs, while the view below renders nothing. */
export async function categoryMissing(slugs: string[]) {
	const slug = slugs.at(-1);
	return !slug || !(await getCategoryData(slug))?.active;
}

/**
 * A category with or without filters. The default view (`/category/…` without a query) prerenders in full; a filter
 * or page number is rewritten to `/category-filtered/…`, which renders per request (lib/listing-routes.ts).
 */
export async function CategoryView({ slugs, filters }: { slugs: string[]; filters: CategoryListingParams }) {
	const slug = slugs.at(-1);
	// NotFoundGuard answers the 404 (categoryMissing); throwing here, above any boundary, would drop the header and footer.
	if (!slug) {
		return null;
	}

	// All cached and independent: the category, its facets, the listing page and the category tree start together.
	const [category, facets, listingPage, categories] = await Promise.all([
		getCategoryData(slug),
		getFilterFacets(),
		getListingPage({ filters, category: slug }),
		getAllCategories().catch(() => []),
	]);
	if (!category?.active) {
		return null;
	}
	// notFound() thrown here, above any boundary, would drop the header and footer; the guard throws inside its own.
	if (listingPage.outOfRange) {
		return <NotFoundGuard missing={Promise.resolve(true)} />;
	}
	// Category facet is hidden here (it's the page context), so don't count it.
	const filtersAvailable = hasFacets(facets, { categories: false });

	const hierarchy = flattenParents(category as CategoryLike);
	const canonicalPath = hierarchy.map((c) => c.slug).join("/");
	const currentPath = slugs.join("/");
	if (currentPath !== canonicalPath) {
		permanentRedirect(`/category/${canonicalPath}`);
	}

	// The category list knows the whole tree; the category itself carries only its two nearest parents.
	const fromTree = categoryTrail(categories, category.id);
	const trail =
		fromTree.length > 0
			? fromTree
			: hierarchy.map((crumb, index) => ({
					name: crumb.name,
					path: hierarchy
						.slice(0, index + 1)
						.map((c) => c.slug)
						.join("/"),
				}));
	// The texts and the subcategories belong to the category, not to each of its pages: a filtered view or page 2
	// would repeat them under another address.
	const firstPage = Object.entries(filters).every(([key, value]) => key === "page" && value === "1");
	const faqJsonLd = firstPage ? buildFaqJsonLd(faqEntries(category.longDescription)) : null;

	return (
		<div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
			<JsonLdScript data={buildCategoryBreadcrumbJsonLd(trail)} />
			{faqJsonLd && <JsonLdScript data={faqJsonLd} />}
			<Breadcrumb className="mb-6">
				<BreadcrumbList>
					<BreadcrumbItem>
						<BreadcrumbLink render={<Link href="/" />}>Home</BreadcrumbLink>
					</BreadcrumbItem>
					{trail.map((crumb, index) => (
						<Fragment key={crumb.path}>
							<BreadcrumbSeparator />
							<BreadcrumbItem>
								{index === trail.length - 1 ? (
									<BreadcrumbPage>{crumb.name}</BreadcrumbPage>
								) : (
									<BreadcrumbLink render={<Link href={`/category/${crumb.path}`} />}>
										{crumb.name}
									</BreadcrumbLink>
								)}
							</BreadcrumbItem>
						</Fragment>
					))}
				</BreadcrumbList>
			</Breadcrumb>

			<div className="mb-10">
				<h1 className="text-3xl sm:text-4xl font-medium tracking-tight">{category.name}</h1>
				{firstPage && category.description && (
					<div className="prose mt-4 max-w-3xl tiptap-content">
						<TiptapRenderer content={category.description} />
					</div>
				)}
			</div>

			{firstPage && (
				<CategorySubcategories
					name={category.name}
					subcategories={subcategoriesOf(categories, category.id)}
				/>
			)}

			<div className={filtersAvailable ? "lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10" : ""}>
				{filtersAvailable && <ProductFilters facets={facets} showCategories={false} active={filters} />}

				<div>
					{filtersAvailable && (
						<div className="mb-8 flex justify-end lg:hidden">
							<ProductFiltersMobile facets={facets} showCategories={false} active={filters} />
						</div>
					)}

					<ListingProducts
						basePath={`/category/${canonicalPath}`}
						filters={filters}
						category={slug}
						trackedCategoryId={category.id}
					/>
				</div>
			</div>

			{firstPage && category.longDescription && (
				<section className="prose mt-16 max-w-3xl tiptap-content">
					<TiptapRenderer content={category.longDescription} />
				</section>
			)}
		</div>
	);
}
