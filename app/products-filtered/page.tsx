import { permanentRedirect } from "next/navigation";
import { ProductsView, productsMetadata } from "@/app/products-default/products-view";
import { activeParams, firstPageAddress, PRODUCT_LISTING_PARAMS } from "@/lib/listing-routes";

// `/products?…` with a filter, sort or page is rewritten here (lib/listing-routes.ts). The query is only known per
// request, so the page renders in full then: a navigation keeps the current view until it is ready, with no skeleton.
export const instant = false;

export async function generateMetadata(props: PageProps<"/products-filtered">) {
	const { page } = await props.searchParams;
	return productsMetadata(typeof page === "string" ? page : undefined);
}

export default async function ProductsFilteredPage(props: PageProps<"/products-filtered">) {
	const filters = activeParams(PRODUCT_LISTING_PARAMS, await props.searchParams);
	const firstPage = firstPageAddress("/products", filters);
	if (firstPage) {
		permanentRedirect(firstPage);
	}
	return <ProductsView filters={filters} />;
}
