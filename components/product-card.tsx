import type {
	APICollectionGetByIdResult,
	APIProductCardsResult,
	APIProductGetByIdResult,
	APIProductsBrowseResult,
} from "commerce-kit";
import { IntentLink } from "@/components/intent-link";
import { formatMoney } from "@/lib/money";
import { listingPrice } from "@/lib/pricing";
import { getStoreConfig } from "@/lib/store-config";
import { isVideoUrl } from "@/lib/utils";
import { YNSMedia } from "@/lib/yns-media";
import { QuickAddButton } from "./quick-add-button";

type BrowseProduct = APIProductsBrowseResult["data"][number];
type CollectionProduct = APICollectionGetByIdResult["productCollections"][number]["product"];
type FullProduct = NonNullable<APIProductGetByIdResult>;
type CardProduct = APIProductCardsResult["data"][number];
export type ProductCardProduct = BrowseProduct | CollectionProduct | FullProduct | CardProduct;

function canQuickAdd(variant: { available: boolean } | { stock: number | null }, requireFlag: boolean) {
	if (requireFlag) {
		return (
			"available" in variant &&
			variant.available === true &&
			"canQuickAdd" in variant &&
			variant.canQuickAdd === true
		);
	}
	return "available" in variant ? variant.available : variant.stock !== 0;
}

export async function ProductCard({
	product,
	requireQuickAddFlag = false,
	priority = false,
	listPosition,
}: {
	product: ProductCardProduct;
	/** Related rows must also work against older platforms that cannot signal bundle eligibility. */
	requireQuickAddFlag?: boolean;
	priority?: boolean;
	/**
	 * The card's 1-based place in a tracked list (`data-yns-list`: search results, a category page). The platform
	 * kit reads it with the product id to record impressions and clicks; cards outside such a list leave it out.
	 */
	listPosition?: number;
}) {
	const variants = "variants" in product ? product.variants : null;
	const allImages = [
		...(product.images ?? []),
		...(variants?.flatMap((v) => v.images ?? []).filter((img) => !(product.images ?? []).includes(img)) ??
			[]),
	];
	// A card shows photos. A video on a card was downloaded in full by every browser that rendered the listing,
	// watched or not (YNS-5823), so it is left for the product page. A product with only videos shows a still frame.
	const photos = allImages.filter((media) => !isVideoUrl(media));
	const primaryImage = photos[0] ?? allImages[0];
	const secondaryImage = photos[1];
	const { currency, locale, taxBehavior } = await getStoreConfig();
	const listing = variants ? listingPrice(variants, taxBehavior) : null;
	const priceDisplay = listing
		? `${listing.from ? "From " : ""}${formatMoney({ amount: listing.amount, currency, locale })}`
		: null;
	const compareAtDisplay = listing?.compareAt
		? formatMoney({ amount: listing.compareAt, currency, locale })
		: null;

	// Quick-add buys once, so it's only offered where a one-time purchase is allowed.
	const oneTimeAllowed = !("subscriptionMode" in product) || product.subscriptionMode === "optional";
	const onlyVariant = variants?.length === 1 ? variants[0] : null;
	const singleVariant =
		oneTimeAllowed && onlyVariant && canQuickAdd(onlyVariant, requireQuickAddFlag) ? onlyVariant : null;

	// A single-variant card deep-links to that variant; a bare link would show the product's default.
	const variantSearch = (() => {
		if (!onlyVariant || !("combinations" in onlyVariant) || onlyVariant.combinations.length === 0) {
			return "";
		}
		const params = new URLSearchParams();
		for (const combination of onlyVariant.combinations) {
			params.set(combination.variantValue.variantType.label, combination.variantValue.value);
		}
		// After `#`, the way the product page writes a chosen variant (lib/url-query.ts): a `?…` link on every
		// listing would hand crawlers a second address for the same product.
		return `#${params.toString()}`;
	})();

	return (
		<IntentLink
			href={`/product/${product.slug}${variantSearch}`}
			className="group"
			{...(listPosition ? { "data-yns-item": product.id, "data-yns-position": listPosition } : {})}
		>
			<div className="relative aspect-square bg-secondary rounded-2xl overflow-hidden mb-4">
				{singleVariant && (
					<QuickAddButton
						variantId={singleVariant.id}
						variantPrice={singleVariant.price}
						variantPriceGross={"priceGross" in singleVariant ? singleVariant.priceGross : null}
						variantImages={singleVariant.images}
						product={{
							id: product.id,
							name: product.name,
							slug: product.slug,
							images: product.images ?? [],
						}}
					/>
				)}
				{primaryImage &&
					(isVideoUrl(primaryImage) ? (
						<video
							className="absolute inset-0 w-full h-full object-cover"
							src={primaryImage}
							// The first frame only: `metadata` stops the browser from fetching the whole clip.
							preload="metadata"
							muted
							playsInline
						/>
					) : (
						<YNSMedia
							src={primaryImage}
							alt={product.name}
							fill
							sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
							className={`object-cover transition-opacity duration-500 ${secondaryImage ? "group-hover:opacity-0" : ""}`}
							priority={priority}
							fetchPriority={priority ? "high" : undefined}
						/>
					))}
				{secondaryImage && (
					<YNSMedia
						src={secondaryImage}
						alt={`${product.name} - alternate view`}
						fill
						sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
						className="object-cover opacity-0 transition-opacity duration-500 group-hover:opacity-100"
					/>
				)}
			</div>
			<div className="space-y-1">
				<h2 className="text-base font-medium text-foreground">{product.name}</h2>
				<p className="flex flex-wrap items-baseline gap-2">
					<span className="text-base font-semibold text-foreground">{priceDisplay}</span>
					{compareAtDisplay && (
						<span className="text-sm text-muted-foreground line-through">{compareAtDisplay}</span>
					)}
				</p>
			</div>
		</IntentLink>
	);
}
