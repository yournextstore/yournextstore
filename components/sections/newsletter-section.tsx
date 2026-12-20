import { Newsletter } from "@/components/sections/newsletter";
import { meGetCached } from "@/lib/commerce";
import { newsletterTopicsOf } from "@/lib/newsletter-topics";

/** The signup form with the store's newsletter topics, read from the cached store settings. */
export async function NewsletterSection() {
	const me = await meGetCached();
	return <Newsletter topics={newsletterTopicsOf(me)} />;
}
