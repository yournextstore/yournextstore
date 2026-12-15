type VariantValue = {
	id: string;
	value: string;
	colorValue: string | null;
	image?: string | null;
	alt?: string | null;
	variantType: { label: string; type: "string" | "color" };
};

export type SelectableVariant = {
	stock: number | null;
	combinations: { variantValue: VariantValue }[];
};

type Choice = { option: VariantValue; target: SelectableVariant; matches: number };

/**
 * Each option points to a real variant. Rank only variants containing that option by how many
 * current choices they keep. The clicked option contributes equally to all its candidates.
 * Keep the first on ties (merchant order), even when sold out, so stock never changes the selection.
 */
export function variantOptions(variants: SelectableVariant[], selected: URLSearchParams) {
	const groups = variants.reduce((groups, target) => {
		const matches = target.combinations.filter(
			({ variantValue }) => selected.get(variantValue.variantType.label) === variantValue.value,
		).length;
		return target.combinations.reduce((groups, { variantValue: option }) => {
			const { label } = option.variantType;
			const choices = groups.get(label) ?? new Map<string, Choice>();
			const current = choices.get(option.id);
			if (!current || matches > current.matches) {
				choices.set(option.id, { option, target, matches });
			}
			return groups.set(label, choices);
		}, groups);
	}, new Map<string, Map<string, Choice>>());

	return Array.from(groups, ([label, choices]) => ({
		label,
		choices: Array.from(choices.values()),
	})).filter(({ choices }) => choices.length > 1);
}
