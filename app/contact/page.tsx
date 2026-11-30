import type { Metadata } from "next";
import Link from "next/link";
import { ContactForm } from "@/app/contact/contact-form";
import { NotFoundGuard } from "@/components/not-found-guard";
import { cacheUntil } from "@/lib/cache-life";
import { tagKinds } from "@/lib/cache-tags";
import { getStoreSeo } from "@/lib/commerce";
import { JsonLdScript } from "@/lib/json-ld";
import { isStoreToolEnabled } from "@/lib/store-tools";

// `next dev` and `next build` fail if anything on this route renders per request (AGENTS.md).
export const ensureStatic = "navigation";

export async function generateMetadata(): Promise<Metadata> {
	const { storeName } = await getStoreSeo();
	const description = `Get in touch with the ${storeName} team. Questions about orders, products, or anything else — we're here to help.`;

	return {
		title: "Contact Us",
		description,
		alternates: { canonical: "/contact" },
		openGraph: {
			type: "website",
			title: "Contact Us",
			description,
			url: "/contact",
		},
	};
}

const contactJsonLd = {
	"@context": "https://schema.org",
	"@type": "ContactPage",
	name: "Contact Us",
	description: "Get in touch with our team. Questions about orders, products, or anything else.",
};

// The body renders straight into <main>; only the 404 check (the tool is switched off) sits in a boundary
// (components/not-found-guard.tsx).
export default function ContactPage() {
	return (
		<>
			<NotFoundGuard missing={isStoreToolEnabled("contactForm").then((enabled) => !enabled)} />
			<ContactPageContent />
		</>
	);
}

async function ContactPageContent() {
	"use cache";
	tagKinds("store");
	cacheUntil();

	// NotFoundGuard answers the 404; throwing here, above any boundary, would drop the header and footer.
	if (!(await isStoreToolEnabled("contactForm"))) {
		return null;
	}

	return (
		<div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
			<JsonLdScript data={contactJsonLd} />

			{/* Header */}
			<div className="mb-10">
				<Link href="/" className="text-sm text-muted-foreground hover:text-foreground transition-colors">
					Home
				</Link>
				<span className="mx-2 text-muted-foreground">/</span>
				<span className="text-sm">Contact Us</span>
				<h1 className="mt-4 text-4xl font-medium tracking-tight">Contact Us</h1>
				<p className="mt-3 text-lg text-muted-foreground">
					Have a question or just want to say hello? Send us a message and we'll get back to you as soon as we
					can.
				</p>
			</div>

			{/* Form */}
			<ContactForm />

			{/* FAQ link */}
			<p className="mt-10 text-sm text-muted-foreground">
				Looking for a quick answer? Check our{" "}
				<Link href="/faq" className="font-medium text-foreground hover:underline">
					frequently asked questions
				</Link>
				.
			</p>
		</div>
	);
}
