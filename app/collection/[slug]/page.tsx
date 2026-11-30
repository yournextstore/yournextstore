import type { APICollectionGetByIdResult, APIProductsBrowseResult } from "commerce-kit";
import type { Metadata } from "next";
import Link from "next/link";
import { try_ } from "safe-try";
import { NotFoundGuard } from "@/components/not-found-guard";
import { ProductGrid } from "@/components/sections/product-grid";
import { TiptapRenderer } from "@/components/tiptap-renderer";
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { cacheFallback, cacheUntil, nextChangeAtOf } from "@/lib/cache-life";
import { tagKinds } from "@/lib/cache-tags";
import { getAllCollections, slugParams } from "@/lib/catalog-paths";
import { commerce, getStoreSeo } from "@/lib/commerce";
import { hiddenFromSearchMetadata } from "@/lib/hidden-from-search";
import { apiStructuredData, buildCollectionBreadcrumbJsonLd, JsonLdScript } from "@/lib/json-ld";
import { markdownAlternate } from "@/lib/markdown";
import { metaDescription, richTextPlain } from "@/lib/seo-text";
import { YNSMedia } from "@/lib/yns-media";

const COLLECTION_PRODUCTS_LIMIT = 100;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
	"use cache";
	tagKinds("store", "collection");
	cacheUntil();
	const { slug } = await params;
	const collection = await getCollectionData(slug);

	if (!collection) {
		return { title: "Collection Not Found", robots: { index: false, follow: true } };
	}

	const { storeName } = await getStoreSeo();
	const description =
		metaDescription(richTextPlain(collection.description)) ??
		`Shop the ${collection.name} collection at ${storeName}.`;
	const canonical = `/collection/${collection.slug}`;

	return {
		title: collection.name,
		description,
		alternates: { canonical, types: markdownAlternate(`/collection/${collection.slug}`) },
		...hiddenFromSearchMetadata(collection),
		openGraph: {
			type: "website",
			title: collection.name,
			description,
			url: canonical,
			images: collection.image ? [{ url: collection.image, alt: collection.name }] : undefined,
		},
		twitter: {
			card: collection.image ? "summary_large_image" : "summary",
			title: collection.name,
			description,
			images: collection.image ? [collection.image] : undefined,
		},
	};
}

function CollectionHeader({ collection }: { collection: APICollectionGetByIdResult }) {
	return (
		<section className="relative overflow-hidden bg-secondary/30">
			<div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
				<div className="py-12 sm:py-16 lg:py-20">
					<div className="max-w-2xl">
						<h1 className="text-3xl sm:text-4xl lg:text-5xl font-medium tracking-tight text-foreground">
							{collection.name}
						</h1>
						{/* The API sends rich text (TipTap); older payloads sent a plain string. */}
						{typeof collection.description === "string" ? (
							<p className="mt-4 text-lg text-muted-foreground leading-relaxed">{collection.description}</p>
						) : collection.description ? (
							<div className="prose mt-4 max-w-none text-lg text-muted-foreground leading-relaxed tiptap-content">
								<TiptapRenderer content={collection.description} />
							</div>
						) : null}
					</div>
				</div>
			</div>
			{collection.image && (
				<div className="absolute top-0 right-0 w-1/2 h-full hidden lg:block">
					<YNSMedia
						src={collection.image}
						alt={collection.name}
						fill
						sizes="50vw"
						className="object-cover opacity-30"
						priority
						fetchPriority="high"
					/>
					<div className="absolute inset-0 bg-linear-to-r from-secondary/30 to-transparent" />
				</div>
			)}
		</section>
	);
}

// The platform resolves the collection: a hand-picked one from its members, an automatic one from its rule, both in
// the sort order the merchant set on it. The page has no pagination, so it renders one page; 100 is the API's max.
async function getCollectionProducts(collection: APICollectionGetByIdResult) {
	"use cache";
	tagKinds("collection", "product");
	const products = await commerce.request<APIProductsBrowseResult>(
		`/collections/${encodeURIComponent(collection.slug)}/products`,
		{ query: { limit: COLLECTION_PRODUCTS_LIMIT } },
	);
	cacheUntil(nextChangeAtOf(products));
	return products.data;
}

async function CollectionProducts({ collection }: { collection: APICollectionGetByIdResult }) {
	const products = await getCollectionProducts(collection);

	return (
		<ProductGrid
			title={`${collection.name} Collection`}
			description={`${products.length} products`}
			products={products}
			showViewAll={false}
		/>
	);
}

// Every known address prerenders in full; one added later renders on its first visit (lib/catalog-paths.ts).
export const generateStaticParams = () => slugParams(getAllCollections(), (collection) => collection.slug);

// The SDK throws on a 404 despite its `| null` type. Without the null, the `!collection`
// branches never run and an unknown slug answers 200 with the error page.
const getCollectionData = async (slug: string) => {
	"use cache";
	tagKinds("collection");
	const [error, collection] = await try_(commerce.collectionGet({ idOrSlug: slug }));
	if (error) {
		cacheFallback();
		return null;
	}
	cacheUntil();
	return collection;
};

// An address added after the build renders in full on its first request before anything is sent, so a missing one
// answers 404 with the not-found page inside the layout, not a 200 behind an already-sent shell (AGENTS.md).
export const ensureStatic = "navigation";

// The body renders straight into <main>; only the 404 check sits in a boundary (components/not-found-guard.tsx).
export default function CollectionPage(props: Parameters<typeof CollectionPageContent>[0]) {
	return (
		<>
			<NotFoundGuard missing={props.params.then(async ({ slug }) => !(await getCollectionData(slug)))} />
			<CollectionPageContent {...props} />
		</>
	);
}

async function CollectionPageContent({ params }: { params: PageProps<"/collection/[slug]">["params"] }) {
	const { slug } = await params;
	const collection = await getCollectionData(slug);

	// NotFoundGuard answers the 404; throwing here, above any boundary, would drop the header and footer.
	if (!collection) {
		return null;
	}

	const collectionJsonLd = apiStructuredData(collection);

	return (
		<>
			{collectionJsonLd && <JsonLdScript data={collectionJsonLd} />}
			<JsonLdScript data={buildCollectionBreadcrumbJsonLd(collection)} />
			<div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
				<Breadcrumb>
					<BreadcrumbList>
						<BreadcrumbItem>
							<BreadcrumbLink render={<Link href="/" />}>Home</BreadcrumbLink>
						</BreadcrumbItem>
						<BreadcrumbSeparator />
						<BreadcrumbItem>
							<BreadcrumbPage>{collection.name}</BreadcrumbPage>
						</BreadcrumbItem>
					</BreadcrumbList>
				</Breadcrumb>
			</div>
			<CollectionHeader collection={collection} />
			<CollectionProducts collection={collection} />
		</>
	);
}
