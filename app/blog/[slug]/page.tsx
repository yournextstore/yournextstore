import type { Metadata } from "next";
import Link from "next/link";
import { try_ } from "safe-try";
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
import { cacheFallback, cacheUntil } from "@/lib/cache-life";
import { tagKinds } from "@/lib/cache-tags";
import { getAllPosts, slugParams } from "@/lib/catalog-paths";
import { commerce, getCanonicalUrl } from "@/lib/commerce";
import { formatDate } from "@/lib/dates";
import { hiddenFromSearchMetadata } from "@/lib/hidden-from-search";
import { apiStructuredData, JsonLdScript } from "@/lib/json-ld";
import { markdownAlternate } from "@/lib/markdown";
import { postAuthorLine, postAuthorOf } from "@/lib/post-author";
import { metaDescription } from "@/lib/seo-text";
import { isStoreToolEnabled } from "@/lib/store-tools";
import { YNSMedia } from "@/lib/yns-media";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
	"use cache";
	tagKinds("post");
	cacheUntil();
	const { slug } = await params;
	const post = await getBlogPostData(slug);

	if (!post?.active) {
		return { title: "Post Not Found", robots: { index: false, follow: true } };
	}

	const seoTitle = post.seo?.title || post.title;
	const seoDescription = metaDescription(post.seo?.description);
	const canonical = post.seo?.canonical || `/blog/${post.slug}`;
	const author = postAuthorOf(post);

	return {
		title: seoTitle,
		description: seoDescription,
		alternates: { canonical, types: markdownAlternate(`/blog/${post.slug}`) },
		...hiddenFromSearchMetadata(post),
		// <meta name="author"> and article:author, when the store shows its authors.
		...(author ? { authors: [{ name: author.name }] } : {}),
		openGraph: {
			type: "article",
			title: seoTitle,
			description: seoDescription,
			url: canonical,
			publishedTime: post.publishedAt ?? post.createdAt,
			...(author ? { authors: [author.name] } : {}),
			images: post.image ? [{ url: post.image, alt: post.title }] : undefined,
		},
		twitter: {
			card: post.image ? "summary_large_image" : "summary",
			title: seoTitle,
			description: seoDescription,
			images: post.image ? [post.image] : undefined,
		},
	};
}

// Every known address prerenders in full; one added later renders on its first visit (lib/catalog-paths.ts).
export const generateStaticParams = () => slugParams(getAllPosts(), (post) => post.slug);

// The SDK throws on a 404 despite its `| null` type. Without the null, the `!post`
// branches never run and an unknown slug answers 200 with the error page.
const getBlogPostData = async (slug: string) => {
	"use cache";
	tagKinds("post");

	if (!(await isStoreToolEnabled("blog"))) {
		cacheUntil();
		return null;
	}
	const [error, post] = await try_(commerce.postGet({ idOrSlug: slug }));
	if (error) {
		cacheFallback();
		return null;
	}
	cacheUntil();
	return post;
};

// An address added after the build renders in full on its first request before anything is sent, so a missing one
// answers 404 with the not-found page inside the layout, not a 200 behind an already-sent shell (AGENTS.md).
export const ensureStatic = "navigation";

// The body renders straight into <main>; only the 404 check sits in a boundary (components/not-found-guard.tsx).
export default function BlogPostPage(props: Parameters<typeof BlogPostPageContent>[0]) {
	return (
		<>
			<NotFoundGuard
				missing={props.params.then(async ({ slug }) => !(await getBlogPostData(slug))?.active)}
			/>
			<BlogPostPageContent {...props} />
		</>
	);
}

async function BlogPostPageContent({ params }: { params: Promise<{ slug: string }> }) {
	const { slug } = await params;
	const post = await getBlogPostData(slug);

	// NotFoundGuard answers the 404; throwing here, above any boundary, would drop the header and footer.
	if (!post?.active) {
		return null;
	}

	const baseUrl = getCanonicalUrl();
	const publishedAt = post.publishedAt ?? post.createdAt;
	const articleJsonLd = apiStructuredData(post);
	const author = postAuthorOf(post);

	const breadcrumbJsonLd = {
		"@context": "https://schema.org",
		"@type": "BreadcrumbList",
		itemListElement: [
			{ "@type": "ListItem", position: 1, name: "Home", item: baseUrl || undefined },
			{ "@type": "ListItem", position: 2, name: "Blog", item: `${baseUrl}/blog` },
			{ "@type": "ListItem", position: 3, name: post.title },
		],
	};

	return (
		<article className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
			{articleJsonLd && <JsonLdScript data={articleJsonLd} />}
			<JsonLdScript data={breadcrumbJsonLd} />

			{/* Header */}
			<div className="mb-8">
				<Breadcrumb>
					<BreadcrumbList>
						<BreadcrumbItem>
							<BreadcrumbLink render={<Link href="/" />}>Home</BreadcrumbLink>
						</BreadcrumbItem>
						<BreadcrumbSeparator />
						<BreadcrumbItem>
							<BreadcrumbLink render={<Link href="/blog" />}>Blog</BreadcrumbLink>
						</BreadcrumbItem>
						<BreadcrumbSeparator />
						<BreadcrumbItem>
							<BreadcrumbPage className="line-clamp-1">{post.title}</BreadcrumbPage>
						</BreadcrumbItem>
					</BreadcrumbList>
				</Breadcrumb>
				<div className="mt-6 flex items-center gap-3 text-sm text-muted-foreground">
					{post.tag && (
						<span className="rounded-full bg-secondary px-3 py-1 font-medium text-foreground">
							{post.tag}
						</span>
					)}
					<time dateTime={publishedAt}>{formatDate(publishedAt)}</time>
					{/* The byline: only when the store shows its authors (lib/post-author.ts). */}
					{author && <span className="text-foreground">By {postAuthorLine(author)}</span>}
				</div>
				<h1 className="mt-4 text-4xl font-medium tracking-tight text-balance">{post.title}</h1>
			</div>

			{/* Cover image */}
			{post.image && (
				<div className="relative aspect-[3/2] bg-secondary rounded-2xl overflow-hidden mb-10">
					<YNSMedia
						src={post.image}
						alt={post.title}
						fill
						priority
						fetchPriority="high"
						sizes="(max-width: 768px) 100vw, 768px"
						className="object-cover"
					/>
				</div>
			)}

			{/* Content */}
			<div className="prose prose-sm dark:prose-invert max-w-none tiptap-content">
				<TiptapRenderer content={post.content} />
			</div>

			{/* About the author: what the structured data says about them is on the page too. */}
			{author?.bio && (
				<aside className="mt-12 border-t border-border pt-6 text-sm">
					<p className="font-medium text-foreground">{postAuthorLine(author)}</p>
					<p className="mt-1 text-muted-foreground">{author.bio}</p>
				</aside>
			)}

			{/* Footer nav */}
			<div className="mt-16 border-t border-border pt-8">
				<Link
					href="/blog"
					className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
				>
					← Back to blog
				</Link>
			</div>
		</article>
	);
}
