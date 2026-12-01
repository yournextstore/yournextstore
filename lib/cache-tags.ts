import { cacheTag } from "next/cache";
import { type CacheKind, cacheKindTag, cacheProductTag } from "@/lib/change-signal";

/**
 * Labels the cached read it is called in with the kinds of data that read shows. The platform's
 * change signal (app/api/revalidate/route.ts) marks a kind stale, and every read carrying it is
 * refreshed on its next use. Call it right after "use cache", once per cached function that
 * fetches from the Store API.
 */
export const tagKinds = (...kinds: CacheKind[]) => cacheTag(...kinds.map(cacheKindTag));

/**
 * Labels the cached read it is called in with the one product it is about, once the product is
 * known. A stock move names its product in the signal, and only reads carrying that product's
 * label are refreshed. For the reads behind a product's own page, never for a list: a list
 * shows whether a product can be bought and its price, and both arrive through `tagKinds`.
 */
export const tagProduct = (productId: string) => cacheTag(cacheProductTag(productId));
