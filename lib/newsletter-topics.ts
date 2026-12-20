export type NewsletterTopic = { id: string; label: string };

export const NEWSLETTER_TOPIC_FIELD = "topic";

const MAX_TOPICS = 20;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// A platform release from before newsletter topics answers /me without `newsletter`.
export const newsletterTopicsOf = (me: { newsletter?: { topics: NewsletterTopic[] } }) =>
	me.newsletter?.topics ?? [];

// The Store API refuses the whole signup for a malformed id or more than 20 of them, so neither
// may leave this app. An id the store no longer has is fine: the platform skips it.
export const topicIdsOf = (formData: FormData) => {
	const ids = formData
		.getAll(NEWSLETTER_TOPIC_FIELD)
		.filter((value): value is string => typeof value === "string" && UUID.test(value));
	return [...new Set(ids)].slice(0, MAX_TOPICS);
};
