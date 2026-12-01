"use server";

import { cookies } from "next/headers";
import { try_ } from "safe-try";
import { commerce } from "@/lib/commerce";

const VOTER_COOKIE = "yns-review-voter";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ReviewVote = "helpful" | "unhelpful" | null;
export type ReviewVoteCounts = { helpfulCount: number; unhelpfulCount: number };

/** A visitor's thumbs up or down on a review. An anonymous id in a cookie makes one visitor count once. */
export async function voteOnReview(reviewId: string, vote: ReviewVote): Promise<ReviewVoteCounts | null> {
	if (!UUID.test(reviewId)) return null;
	const jar = await cookies();
	const known = jar.get(VOTER_COOKIE)?.value;
	const voter = known ?? crypto.randomUUID();
	if (!known) {
		jar.set(VOTER_COOKIE, voter, {
			httpOnly: true,
			sameSite: "lax",
			secure: process.env.NODE_ENV === "production",
			path: "/",
			maxAge: 60 * 60 * 24 * 365,
		});
	}
	const [error, counts] = await try_(
		commerce.request<ReviewVoteCounts>(`/reviews/${reviewId}/vote`, {
			method: "POST",
			body: { voter, vote },
		}),
	);
	if (error) {
		console.error("review: vote failed", { reviewId, error });
		return null;
	}
	return { helpfulCount: counts.helpfulCount, unhelpfulCount: counts.unhelpfulCount };
}
