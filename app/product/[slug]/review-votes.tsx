"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useState, useTransition } from "react";
import {
	type ReviewVote,
	type ReviewVoteCounts,
	voteOnReview,
} from "@/app/product/[slug]/review-vote-action";

/** "Was this helpful?" with thumbs up and down. Clicking the chosen thumb again takes the vote back. */
export function ReviewVotes({ reviewId, counts }: { reviewId: string; counts: ReviewVoteCounts }) {
	const [current, setCurrent] = useState(counts);
	const [vote, setVote] = useState<ReviewVote>(null);
	const [pending, startTransition] = useTransition();

	const cast = (side: "helpful" | "unhelpful") => {
		const next = vote === side ? null : side;
		startTransition(async () => {
			const saved = await voteOnReview(reviewId, next);
			if (saved) {
				setCurrent(saved);
				setVote(next);
			}
		});
	};

	return (
		<div className="flex items-center gap-3 text-xs text-muted-foreground">
			<span>Was this helpful?</span>
			<button
				type="button"
				onClick={() => cast("helpful")}
				disabled={pending}
				aria-pressed={vote === "helpful"}
				aria-label={`Helpful (${current.helpfulCount})`}
				className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-muted aria-pressed:text-foreground"
			>
				<ThumbsUp className="h-3.5 w-3.5" aria-hidden />
				{current.helpfulCount}
			</button>
			<button
				type="button"
				onClick={() => cast("unhelpful")}
				disabled={pending}
				aria-pressed={vote === "unhelpful"}
				aria-label={`Not helpful (${current.unhelpfulCount})`}
				className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:bg-muted aria-pressed:text-foreground"
			>
				<ThumbsDown className="h-3.5 w-3.5" aria-hidden />
				{current.unhelpfulCount}
			</button>
		</div>
	);
}
