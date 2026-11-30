import type { Metadata } from "next";
import Link from "next/link";
import { NotFoundGuard } from "@/components/not-found-guard";
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { cacheUntil } from "@/lib/cache-life";
import { tagKinds } from "@/lib/cache-tags";
import { commerce, getCanonicalUrl, getStoreSeo } from "@/lib/commerce";
import { formatDate } from "@/lib/dates";
import { JsonLdScript } from "@/lib/json-ld";
import { isStoreToolEnabled } from "@/lib/store-tools";
import { YNSMedia } from "@/lib/yns-media";

const POSTS_LIMIT = 24;

// `next dev` and `next build` fail if anything on this route renders per request (AGENTS.md).
export const ensureStatic = "navigation";

export async function generateMetadata(): Promise<Metadata> {
	const { storeName } = await getStoreSeo();
	const description = `News, guides, and stories from ${storeName}.`;

	return {
		title: "Blog",
		description,
		alternates: { canonical: "/blog" },
		openGraph: {
			type: "website",
			title: "Blog",
			description,
			url: "/blog",
		},
	};
}

// The body renders straight into <main>; only the 404 check (the tool is switched off) sits in a boundary
// (components/not-found-guard.tsx).
export default function BlogPage() {
	return (
		<>
			<NotFoundGuard missing={isStoreToolEnabled("blog").then((enabled) => !enabled)} />
			<BlogPageContent />
		</>
	);
}

async function BlogPageContent() {
	"use cache";
	tagKinds("post");
	cacheUntil();

	// NotFoundGuard answers the 404; throwing here, above any boundary, would drop the header and footer.
	if (!(await isStoreToolEnabled("blog"))) {
		return null;
	}

	const { data: posts } = await commerce.postBrowse({ active: true, limit: POSTS_LIMIT });
	const baseUrl = getCanonicalUrl();

	const blogJsonLd = {
		"@context": "https://schema.org",
		"@type": "Blog",
		name: "Blog",
		url: `${baseUrl}/blog`,
		blogPost: posts.map((post) => ({
			"@type": "BlogPosting",
			headline: post.title,
			url: `${baseUrl}/blog/${post.slug}`,
			datePublished: post.publishedAt ?? post.createdAt,
			...(post.image ? { image: post.image } : {}),
		})),
	};

	return (
		<div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
			<JsonLdScript data={blogJsonLd} />

			{/* Header */}
			<div className="mb-10">
				<Breadcrumb>
					<BreadcrumbList>
						<BreadcrumbItem>
							<BreadcrumbLink render={<Link href="/" />}>Home</BreadcrumbLink>
						</BreadcrumbItem>
						<BreadcrumbSeparator />
						<BreadcrumbItem>
							<BreadcrumbPage>Blog</BreadcrumbPage>
						</BreadcrumbItem>
					</BreadcrumbList>
				</Breadcrumb>
				<h1 className="mt-4 text-4xl font-medium tracking-tight">Blog</h1>
				<p className="mt-3 text-lg text-muted-foreground">News, guides, and stories from our team.</p>
			</div>

			{/* Posts */}
			{posts.length === 0 ? (
				<div className="rounded-lg border border-border bg-secondary/30 p-12 text-center">
					<h2 className="text-xl font-medium tracking-tight">No posts yet</h2>
					<p className="mt-2 text-muted-foreground">Check back soon for new articles.</p>
				</div>
			) : (
				<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
					{posts.map((post) => (
						<Link key={post.id} href={`/blog/${post.slug}`} className="group">
							<div className="relative aspect-[3/2] bg-secondary rounded-2xl overflow-hidden mb-4">
								{post.image && (
									<YNSMedia
										src={post.image}
										alt={post.title}
										fill
										sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
										className="object-cover transition-transform duration-500 group-hover:scale-105"
									/>
								)}
							</div>
							<div className="space-y-2">
								<div className="flex items-center gap-3 text-xs text-muted-foreground">
									{post.tag && (
										<span className="rounded-full bg-secondary px-3 py-1 font-medium text-foreground">
											{post.tag}
										</span>
									)}
									<time dateTime={post.publishedAt ?? post.createdAt}>
										{formatDate(post.publishedAt ?? post.createdAt)}
									</time>
								</div>
								<h2 className="text-lg font-medium tracking-tight text-foreground group-hover:text-foreground/70 transition-colors">
									{post.title}
								</h2>
							</div>
						</Link>
					))}
				</div>
			)}
		</div>
	);
}
