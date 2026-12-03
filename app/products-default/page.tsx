import { ProductsView, productsMetadata } from "@/app/products-default/products-view";

// `/products` without a listing parameter is rewritten here (lib/listing-routes.ts). This route never reads the
// query, so it prerenders in full; filters, sort and pages go through `/products-filtered`.
export const generateMetadata = () => productsMetadata(undefined);

export default function ProductsPage() {
	return <ProductsView filters={{}} />;
}
