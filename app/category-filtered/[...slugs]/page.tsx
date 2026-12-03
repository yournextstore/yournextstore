import { permanentRedirect } from "next/navigation";
import {
	CategoryView,
	categoryMetadata,
	categoryMissing,
} from "@/app/category-default/[...slugs]/category-view";
import { NotFoundGuard } from "@/components/not-found-guard";
import { activeParams, CATEGORY_LISTING_PARAMS, firstPageAddress } from "@/lib/listing-routes";

// `/category/…?…` with a filter or page number is rewritten here (lib/listing-routes.ts). The query is only known per
// request, so the page renders in full then: a navigation keeps the current view until it is ready, with no skeleton.
export const instant = false;

export async function generateMetadata(props: PageProps<"/category-filtered/[...slugs]">) {
	const [{ slugs }, { page }] = await Promise.all([props.params, props.searchParams]);
	return categoryMetadata(slugs, typeof page === "string" ? page : undefined);
}

export default async function CategoryFilteredPage(props: PageProps<"/category-filtered/[...slugs]">) {
	const [{ slugs }, query] = await Promise.all([props.params, props.searchParams]);
	const filters = activeParams(CATEGORY_LISTING_PARAMS, query);
	const firstPage = firstPageAddress(`/category/${slugs.join("/")}`, filters);
	if (firstPage) {
		permanentRedirect(firstPage);
	}
	return (
		<>
			<NotFoundGuard missing={categoryMissing(slugs)} />
			<CategoryView slugs={slugs} filters={filters} />
		</>
	);
}
