import { IntentLink } from "@/components/intent-link";
import type { CategoryNode, Subcategories } from "@/lib/category-tree";
import { YNSMedia } from "@/lib/yns-media";

const hrefOf = (category: CategoryNode) => `/category/${category.path}`;

/** Text links, for subcategories without pictures and for the categories under a heading. */
function CategoryLinks({ categories }: { categories: CategoryNode[] }) {
	return (
		<ul className="flex flex-wrap gap-2">
			{categories.map((category) => (
				<li key={category.id}>
					<IntentLink
						href={hrefOf(category)}
						className="inline-flex min-h-9 items-center rounded-full border border-border px-4 text-sm transition-colors hover:bg-secondary"
					>
						{category.name}
					</IntentLink>
				</li>
			))}
		</ul>
	);
}

function CategoryTiles({ categories }: { categories: CategoryNode[] }) {
	return (
		<ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
			{categories.map((category) => (
				<li key={category.id}>
					<IntentLink href={hrefOf(category)} className="group block">
						<span className="relative block aspect-square overflow-hidden rounded-lg bg-secondary">
							{category.image && (
								<YNSMedia
									src={category.image}
									alt=""
									fill
									sizes="(min-width: 1024px) 16vw, (min-width: 640px) 25vw, 50vw"
									className="object-cover transition-transform duration-300 group-hover:scale-105"
								/>
							)}
						</span>
						<span className="mt-2 block text-sm font-medium group-hover:underline">{category.name}</span>
					</IntentLink>
				</li>
			))}
		</ul>
	);
}

/**
 * The categories below the one on the page, above its products: picture tiles when the merchant gave them
 * pictures, text links otherwise, and the categories under each heading (Size, Colour) as their own row.
 */
export function CategorySubcategories({
	name,
	subcategories,
}: {
	name: string;
	subcategories: Subcategories;
}) {
	const { categories, groups } = subcategories;
	if (categories.length === 0 && groups.length === 0) return null;
	const Listing = categories.some((category) => category.image) ? CategoryTiles : CategoryLinks;

	return (
		<nav aria-label={name} className="mb-10 space-y-6">
			{categories.length > 0 && <Listing categories={categories} />}
			{groups.map(({ heading, categories: grouped }) => (
				<div key={heading.id}>
					<h2 className="mb-3 text-sm font-medium text-muted-foreground">{heading.name}</h2>
					<CategoryLinks categories={grouped} />
				</div>
			))}
		</nav>
	);
}
