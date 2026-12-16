import {
	CategoryView,
	categoryMetadata,
	categoryMissing,
} from "@/app/category-default/[...slugs]/category-view";
import { NotFoundGuard } from "@/components/not-found-guard";
import {
	getAllCategories,
	isStaticSlug,
	PLACEHOLDER_SLUG,
	prerenderedCategoryPaths,
	withPlaceholder,
} from "@/lib/catalog-paths";

// Known categories prerender in full, up to a limit (lib/catalog-paths.ts). This route never reads the query: filters and pages go
// through `/category-filtered/…` (lib/listing-routes.ts), so the default view stays static.
export async function generateStaticParams() {
	const categories = await getAllCategories().catch(() => []);
	const paths = categories
		.map((category) => category.path.split("/").filter(Boolean))
		.filter((path) => path.length > 0 && path.every(isStaticSlug));
	return withPlaceholder(prerenderedCategoryPaths(paths), [PLACEHOLDER_SLUG]).map((slugs) => ({ slugs }));
}

export async function generateMetadata(props: PageProps<"/category-default/[...slugs]">) {
	const { slugs } = await props.params;
	return categoryMetadata(slugs);
}

// An address added after the build renders in full on its first request before anything is sent, so a missing one
// answers 404 with the not-found page inside the layout, not a 200 behind an already-sent shell (AGENTS.md). It also
// rules out reading the query here; a client-side visit to a filtered or paged URL still reaches the server.
export const ensureStatic = "navigation";

// The body renders straight into <main>; only the 404 check sits in a boundary (components/not-found-guard.tsx).
export default function CategoryPage(props: Parameters<typeof CategoryPageContent>[0]) {
	return (
		<>
			<NotFoundGuard missing={props.params.then(({ slugs }) => categoryMissing(slugs))} />
			<CategoryPageContent {...props} />
		</>
	);
}

async function CategoryPageContent(props: PageProps<"/category-default/[...slugs]">) {
	const { slugs } = await props.params;
	return <CategoryView slugs={slugs} filters={{}} />;
}
