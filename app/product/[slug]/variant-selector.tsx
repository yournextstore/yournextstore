"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { type SelectableVariant, variantOptions } from "@/app/product/[slug]/variant-options";
import { isLightSwatch, swatchName, swatchStyle } from "@/lib/color-swatch";
import { setUrlQuery, useVariantQuery, variantHashFor } from "@/lib/url-query";
import { cn } from "@/lib/utils";

type VariantSelectorProps = {
	variants: SelectableVariant[];
	selectedVariant: SelectableVariant | undefined;
};

export function VariantSelector({ variants, selectedVariant }: VariantSelectorProps) {
	const searchParams = useVariantQuery();
	const pathname = usePathname();
	// A partial legacy link already resolves to a variant for the gallery and price. Show its full selection here too.
	const selected = selectedVariant
		? new URLSearchParams(
				selectedVariant.combinations.map(({ variantValue }) => [
					variantValue.variantType.label,
					variantValue.value,
				]),
			)
		: searchParams;
	const groups = variantOptions(variants, selected);

	// Hydration reads an empty query first, so check the live address before choosing the default.
	useEffect(() => {
		if (
			variants.length <= 1 ||
			searchParams.size > 0 ||
			window.location.search.length > 1 ||
			window.location.hash.includes("=")
		) {
			return;
		}

		const hash = variantHashFor(variants[0]?.combinations);
		if (hash) setUrlQuery(`${pathname}${hash}`, { replace: true });
	}, [variants, searchParams.size, pathname]);

	if (groups.length === 0) return null;

	return (
		<div className="space-y-8">
			{groups.map(({ label, choices }) => {
				const selectedOption = choices.find(({ option }) => option.value === selected.get(label))?.option;
				return (
					<fieldset key={label} className="border-0 p-0 m-0">
						<legend className="mb-3 w-full text-sm font-medium">
							{label}
							{selectedOption?.variantType.type === "color" && (
								<span className="float-right font-normal text-muted-foreground">
									{swatchName(selectedOption)}
								</span>
							)}
						</legend>
						<div className="flex flex-wrap gap-3">
							{choices.map(({ option, target }) => {
								const isSelected = selectedOption?.id === option.id;
								const soldOut = target.stock === 0;
								const isColor = option.variantType.type === "color";
								const name = isColor ? swatchName(option) : option.value;
								const title = soldOut ? `${name} (out of stock)` : name;
								return (
									<button
										key={option.id}
										type="button"
										aria-pressed={isSelected}
										aria-label={title}
										title={title}
										onClick={() => setUrlQuery(`${pathname}${variantHashFor(target.combinations)}`)}
										className={
											isColor
												? cn(
														"relative h-12 w-12 rounded-full transition-all duration-200",
														isSelected
															? "ring-2 ring-foreground ring-offset-2 ring-offset-background"
															: "hover:ring-2 hover:ring-muted-foreground hover:ring-offset-2 hover:ring-offset-background",
													)
												: cn(
														"flex flex-col items-center rounded-lg border-2 px-6 py-3 transition-all duration-200",
														isSelected
															? "border-foreground bg-foreground text-background"
															: "border-border bg-background hover:border-muted-foreground",
														soldOut && "line-through",
													)
										}
										style={isColor ? swatchStyle(option) : undefined}
									>
										{isColor && isLightSwatch(option) && (
											<span className="absolute inset-0 rounded-full border border-border" />
										)}
										{isColor && soldOut && (
											<span className="absolute inset-x-0 top-1/2 h-0.5 -rotate-45 bg-foreground ring-1 ring-background" />
										)}
										{!isColor && <span className="text-sm font-medium">{option.value}</span>}
									</button>
								);
							})}
						</div>
					</fieldset>
				);
			})}
		</div>
	);
}
