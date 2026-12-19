"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Opens the page a store's redirect rule names for this search. The list mark stays on screen until that page
 * arrives, and the platform kit records a list marked `redirected` the moment it appears.
 */
export function FollowSearchRedirect({
	href,
	query,
	results,
}: {
	href: string;
	query: string;
	results: number;
}) {
	const router = useRouter();
	useEffect(() => {
		router.replace(href);
	}, [href, router]);
	return (
		<div
			data-yns-list="search"
			data-yns-query={query}
			data-yns-results={results}
			data-yns-resolution="redirected"
			className="pt-10 pb-8 sm:pt-14 sm:pb-12"
			aria-live="polite"
		>
			<p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Taking you there</p>
			<h1 className="mt-3 max-w-[14ch] text-4xl font-medium leading-[1.05] tracking-tight text-foreground sm:text-5xl lg:text-6xl">
				{query}
			</h1>
		</div>
	);
}
