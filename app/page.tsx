import type { Metadata } from "next";
import { About } from "@/components/sections/about";
import { Hero } from "@/components/sections/hero";
import { NewsletterSection } from "@/components/sections/newsletter-section";
import { ProductGrid } from "@/components/sections/product-grid";
import { markdownAlternate } from "@/lib/markdown";

export const metadata: Metadata = {
	alternates: { canonical: "/", types: markdownAlternate("/") },
};

export default function Home() {
	return (
		<>
			<Hero alignment="left" />
			{/* No <Suspense>: the grid is "use cache", so it renders into the prerendered shell in document order. A boundary
			    around cached data still ships the skeleton first and the content later in the HTML. */}
			<ProductGrid title="Featured Products" limit={6} />
			<About />
			<NewsletterSection />
		</>
	);
}
