"use client";

import { CheckIcon } from "lucide-react";
import { useId } from "react";
import { NEWSLETTER_TOPIC_FIELD, type NewsletterTopic } from "@/lib/newsletter-topics";
import { cn } from "@/lib/utils";

const TONES = {
	default: {
		idle: "border-input bg-background text-foreground hover:bg-accent focus-visible:ring-ring/50",
		pressed: "border-primary bg-primary text-primary-foreground focus-visible:ring-ring/50",
	},
	inverted: {
		idle: "border-background/40 text-background hover:bg-background/10 focus-visible:ring-background/30",
		pressed: "border-background bg-background text-foreground focus-visible:ring-background/30",
	},
} as const;

/**
 * The store's newsletter topics, one toggle each, shown on a signup form.
 *
 * A topic is an interest, not consent: none starts picked, picking none is fine, and the form
 * keeps its own `NewsletterConsent`. Renders nothing for a store without topics. The picked ids
 * post under the `topic` field for plain `<form action={...}>` submissions.
 */
export function NewsletterTopics({
	topics,
	selected,
	onChange,
	label,
	tone = "default",
	disabled,
	className,
	labelClassName,
}: {
	topics: NewsletterTopic[];
	selected: string[];
	onChange: (selected: string[]) => void;
	label: string;
	/** `inverted` for a form on the foreground colour, like the home page section. */
	tone?: "default" | "inverted";
	disabled?: boolean;
	className?: string;
	labelClassName?: string;
}) {
	const labelId = useId();
	if (topics.length === 0) return null;

	const toggle = (id: string) =>
		onChange(selected.includes(id) ? selected.filter((picked) => picked !== id) : [...selected, id]);

	return (
		<div
			role="group"
			aria-labelledby={labelId}
			className={cn("flex flex-wrap items-center justify-center gap-2", className)}
		>
			<span id={labelId} className={cn("text-sm", labelClassName)}>
				{label}
			</span>
			{topics.map((topic) => {
				const pressed = selected.includes(topic.id);
				return (
					<button
						key={topic.id}
						type="button"
						aria-pressed={pressed}
						disabled={disabled}
						onClick={() => toggle(topic.id)}
						className={cn(
							"inline-flex min-h-10 items-center gap-1.5 rounded-full border px-4 py-2 text-left text-sm font-medium outline-none transition-colors focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50",
							TONES[tone][pressed ? "pressed" : "idle"],
						)}
					>
						{pressed && <CheckIcon aria-hidden="true" className="size-4 shrink-0" />}
						{topic.label}
					</button>
				);
			})}
			{topics
				.filter((topic) => selected.includes(topic.id))
				.map((topic) => (
					<input key={topic.id} type="hidden" name={NEWSLETTER_TOPIC_FIELD} value={topic.id} />
				))}
		</div>
	);
}
