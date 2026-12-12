import { Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AddToCartButton } from "@/app/product/[slug]/add-to-cart-button";
import { browserVariants } from "@/app/product/[slug]/browser-variants";
import { BundleBuilder } from "@/app/product/[slug]/bundle-builder";
import { MediaGallery } from "@/app/product/[slug]/media-gallery";
import { ProductFeatures } from "@/app/product/[slug]/product-features";
import { ProductReviews } from "@/app/product/[slug]/product-reviews";
import { RelatedProducts } from "@/app/product/[slug]/related-products";
import { sortVariantsByOptions } from "@/app/product/[slug]/variant-order";
import { NotFoundGuard } from "@/components/not-found-guard";
import { TiptapRenderer } from "@/components/tiptap-renderer";
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { cacheUntil, nextChangeAtOf } from "@/lib/cache-life";
import { tagKinds } from "@/lib/cache-tags";
import { getPrerenderProducts, slugParams } from "@/lib/catalog-paths";
import { commerce, meGetCached, productGetCached } from "@/lib/commerce";
import { hiddenFromSearchMetadata } from "@/lib/hidden-from-search";
import { apiStructuredData, buildProductBreadcrumbJsonLd, JsonLdScript } from "@/lib/json-ld";
import { markdownAlternate } from "@/lib/markdown";
import { productSeoFromPatterns } from "@/lib/seo-patterns";
import { metaDescription } from "@/lib/seo-text";
import { cn } from "@/lib/utils";

function StarRow({ rating }: { rating: number }) {
	const rounded = Math.round(rating);
	return (
		<span className="flex gap-0.5" aria-hidden>
			{Array.from({ length: 5 }, (_, i) => (
				<Star
					key={i}
					className={cn("h-4 w-4", i < rounded ? "fill-yellow-400 text-yellow-400" : "fill-muted text-muted")}
				/>
			))}
		</span>
	);
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
	"use cache";
	tagKinds("store", "product");
	cacheUntil();
	const { slug } = await params;
	const product = await productGetCached(slug);

	if (!product) {
		return { title: "Product Not Found", robots: { index: false, follow: true } };
	}

	// A store-wide pattern (Settings → SEO) stands in where the product has no SEO title or description of its own.
	const me = await meGetCached().catch(() => null);
	const fromPattern = productSeoFromPatterns(me?.store.settings, {
		product_name: product.name,
		category: product.category?.name ?? "",
		store_name: me?.store.name ?? "",
		year: String(new Date().getFullYear()),
	});
	const patternTitle = product.seo?.title ? undefined : fromPattern.title;
	const seoTitle = product.seo?.title || patternTitle || product.name;
	const seoDescription = metaDescription(
		product.seo?.description || fromPattern.description || product.summary,
	);
	const canonical = product.seo?.canonical || `/product/${product.slug}`;
	const image = product.images[0];

	return {
		// A pattern is the whole title: the merchant writes the store name into it where they want it, so the
		// layout's "— store name" ending is left off.
		title: patternTitle ? { absolute: patternTitle } : seoTitle,
		description: seoDescription,
		alternates: { canonical, types: markdownAlternate(`/product/${product.slug}`) },
		...hiddenFromSearchMetadata(product),
		openGraph: {
			type: "website",
			title: seoTitle,
			description: seoDescription,
			url: canonical,
			images: image ? [{ url: image, alt: product.name }] : undefined,
		},
		twitter: {
			card: image ? "summary_large_image" : "summary",
			title: seoTitle,
			description: seoDescription,
			images: image ? [image] : undefined,
		},
	};
}

// Every known address prerenders in full; one added later renders on its first visit (lib/catalog-paths.ts).
export const generateStaticParams = () => slugParams(getPrerenderProducts(), (product) => product.slug);

async function getBrandLabel(idOrSlug: string) {
	"use cache";
	tagKinds("brand");
	cacheUntil();
	const brand = await commerce.brandGet({ idOrSlug });
	return brand?.active ? { name: brand.name, slug: brand.slug } : null;
}

const getProductPageData = async (slug: string) => {
	"use cache";
	tagKinds("store", "product", "review", "brand");

	const me = await meGetCached().catch(() => null);
	const reviewsEnabled = me?.store.settings?.enabledTools?.reviews ?? false;
	const restockNotificationsEnabled = me?.store.settings?.enabledTools?.restockNotifications ?? false;
	const [product, reviews] = await Promise.all([
		productGetCached(slug),
		reviewsEnabled
			? commerce.productReviewsBrowse({ idOrSlug: slug }, { limit: 20 }).catch(() => null)
			: Promise.resolve(null),
	]);
	// The SDK gives the product a brand id only; an inactive brand isn't shown.
	const brand = product?.brandId ? await getBrandLabel(product.brandId).catch(() => null) : null;

	// The page shows prices: it lives until the product's next scheduled change (a sale starting or ending).
	cacheUntil(nextChangeAtOf(product));
	return {
		product,
		reviews,
		restockNotificationsEnabled,
		brand,
	};
};

// An address added after the build renders in full on its first request before anything is sent, so a missing one
// answers 404 with the not-found page inside the layout, not a 200 behind an already-sent shell (AGENTS.md).
export const ensureStatic = "navigation";

// The body renders straight into <main>; only the 404 check sits in a boundary (components/not-found-guard.tsx).
export default function ProductPage(props: Parameters<typeof ProductPageContent>[0]) {
	return (
		<>
			<NotFoundGuard
				missing={props.params.then(async ({ slug }) => !(await getProductPageData(slug)).product)}
			/>
			<ProductPageContent {...props} />
		</>
	);
}

async function ProductPageContent({ params }: { params: Promise<{ slug: string }> }) {
	const { slug } = await params;
	const { product, reviews, restockNotificationsEnabled, brand } = await getProductPageData(slug);

	// NotFoundGuard answers the 404; throwing here, above any boundary, would drop the header and footer.
	if (!product) {
		return null;
	}

	const reviewSummary = reviews?.summary ?? null;
	const variants = sortVariantsByOptions(product.variants);
	const shownVariants = browserVariants(variants);

	// The plans a shopper can pick, in the merchant's order. productGet lists inactive plans too, and
	// the cart refuses those.
	const plans = product.subscriptionPlanProducts
		.map(({ subscriptionPlan }) => subscriptionPlan)
		.filter((plan) => plan.active)
		.sort((a, b) => a.position - b.position)
		.map(({ id, name, discountPercent, benefits }) => ({ id, name, discountPercent, benefits }));

	const allImages = [
		...product.images,
		...variants.flatMap((v) => v.images).filter((img) => !product.images.includes(img)),
	];

	const productJsonLd = apiStructuredData(product);

	return (
		<div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
			{productJsonLd && <JsonLdScript data={productJsonLd} />}
			<JsonLdScript data={buildProductBreadcrumbJsonLd(product)} />
			<Breadcrumb className="mb-6">
				<BreadcrumbList>
					<BreadcrumbItem>
						<BreadcrumbLink render={<Link href="/" />}>Home</BreadcrumbLink>
					</BreadcrumbItem>
					<BreadcrumbSeparator />
					<BreadcrumbItem>
						<BreadcrumbLink render={<Link href="/products" />}>Products</BreadcrumbLink>
					</BreadcrumbItem>
					{product.category && (
						<>
							<BreadcrumbSeparator />
							<BreadcrumbItem>
								<BreadcrumbLink render={<Link href={`/category/${product.category.slug}`} />}>
									{product.category.name}
								</BreadcrumbLink>
							</BreadcrumbItem>
						</>
					)}
					<BreadcrumbSeparator />
					<BreadcrumbItem>
						<BreadcrumbPage>{product.name}</BreadcrumbPage>
					</BreadcrumbItem>
				</BreadcrumbList>
			</Breadcrumb>
			<div className="lg:grid lg:grid-cols-2 lg:gap-16">
				{/* Left: Image Gallery (sticky on desktop) */}
				<MediaGallery images={allImages} productName={product.name} variants={shownVariants} />

				{/* Right: Product Details */}
				<div className="mt-8 lg:mt-0 space-y-8">
					{/* Title & reviews summary */}
					<div className="space-y-3">
						{brand && (
							<Link
								href={`/products?brand=${encodeURIComponent(brand.slug)}`}
								className="inline-flex min-h-6 items-center text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground transition-colors hover:text-foreground"
							>
								{brand.name}
							</Link>
						)}
						<h1 className="text-4xl font-medium tracking-tight text-foreground lg:text-5xl text-balance">
							{product.name}
						</h1>
						{reviewSummary && reviewSummary.reviewCount > 0 && (
							<a
								href="#reviews"
								className="inline-flex items-center gap-2 text-sm transition-opacity hover:opacity-80"
							>
								<StarRow rating={reviewSummary.averageRating} />
								<span className="font-medium">{reviewSummary.averageRating.toFixed(1)}</span>
								<span className="text-muted-foreground underline-offset-4 hover:underline">
									({reviewSummary.reviewCount} {reviewSummary.reviewCount === 1 ? "review" : "reviews"})
								</span>
							</a>
						)}
					</div>

					{/* Configurable bundle → group builder; otherwise the standard variant add-to-cart.
					    Renders only for bundle products, so it stays dormant for regular stores. */}
					{product.type === "bundle" && product.bundle?.groups?.length ? (
						<BundleBuilder
							bundleId={product.id}
							bundle={product.bundle}
							pricing={{
								mode: product.bundlePriceMode,
								fixedPriceAmount: product.bundleFixedPriceAmount,
								fixedPriceAmountGross: product.bundleFixedPriceAmountGross,
								amountOffAmount: product.bundleAmountOffAmount,
								amountOffAmountGross: product.bundleAmountOffAmountGross,
							}}
						/>
					) : (
						<AddToCartButton
							variants={shownVariants}
							product={{
								id: product.id,
								name: product.name,
								slug: product.slug,
								images: product.images.slice(0, 1),
							}}
							summary={product.summary}
							volumePricingTiers={product.volumePricingTiers}
							restockNotificationsEnabled={restockNotificationsEnabled}
							subscriptionMode={product.subscriptionMode}
							plans={plans}
							// Not in the pinned commerce-kit types yet; older platform answers leave it out.
							isGiftCard={"isGiftCard" in product && product.isGiftCard === true}
						/>
					)}
				</div>
			</div>

			{/* Full description (below the fold, full width) */}
			{product.content && (
				<section className="mt-16 border-t border-border pt-12">
					<h2 className="mb-6 text-2xl font-medium tracking-tight">Product details</h2>
					<div className="prose prose-sm dark:prose-invert max-w-none text-muted-foreground tiptap-content">
						<TiptapRenderer content={product.content} />
					</div>
				</section>
			)}

			{/* Reviews Section */}
			{reviews && <ProductReviews reviews={reviews} productId={product.id} />}

			{/* Features Section (full width below) */}
			<ProductFeatures />

			{/* Related Products */}
			<RelatedProducts productId={product.id} />
		</div>
	);
}
