import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { ProductCard, type ProductCardProduct } from "@/components/product-card";
import { cacheUntil, nextChangeAtOf } from "@/lib/cache-life";
import { tagKinds } from "@/lib/cache-tags";
import { commerce } from "@/lib/commerce";

type ProductGridProps = {
	title?: string;
	description?: string;
	products?: ProductCardProduct[];
	requireQuickAddFlag?: boolean;
	limit?: number;
	showViewAll?: boolean;
	viewAllHref?: string;
	/** Load the first card's image eagerly. Off for grids below the fold (related products). */
	eagerFirstImage?: boolean;
};

async function getGridCards(limit: number) {
	"use cache";
	tagKinds("product");
	const result = await commerce.productCards({ active: true, limit });
	cacheUntil(nextChangeAtOf(result));
	return result.data;
}

export async function ProductGrid({
	title = "Featured Products",
	description = "Handpicked favorites from our collection",
	products,
	requireQuickAddFlag,
	limit = 6,
	showViewAll = true,
	viewAllHref = "/products",
	eagerFirstImage = true,
}: ProductGridProps) {
	const displayProducts = products ?? (await getGridCards(limit));

	return (
		<section id="products" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
			<div className="flex items-end justify-between mb-12">
				<div>
					<h2 className="text-2xl sm:text-3xl font-medium text-foreground">{title}</h2>
					<p className="mt-2 text-muted-foreground">{description}</p>
				</div>
				{showViewAll && (
					<Link
						href={viewAllHref}
						className="hidden sm:inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
					>
						View all
						<ArrowRight className="h-4 w-4" />
					</Link>
				)}
			</div>

			<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
				{displayProducts.map((product, index) => (
					<ProductCard
						key={product.id}
						product={product}
						priority={eagerFirstImage && index === 0}
						requireQuickAddFlag={requireQuickAddFlag}
					/>
				))}
			</div>

			{showViewAll && (
				<div className="mt-12 text-center sm:hidden">
					<Link
						href={viewAllHref}
						className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
					>
						View all products
						<ArrowRight className="h-4 w-4" />
					</Link>
				</div>
			)}
		</section>
	);
}
