"use server";

import { checkBotId } from "botid/server";
import { try_ } from "safe-try";
import { commerce, meGetCached } from "@/lib/commerce";
import { topicIdsOf } from "@/lib/newsletter-topics";
import { getStoreConfig } from "@/lib/store-config";

type NewsletterState = {
	success: boolean;
	message: string;
	/** Echoed on success so the page can pass it to the tracking `visitor()`. */
	email?: string;
	discountCode?: string;
	error?: string;
} | null;

export async function subscribeToNewsletter(
	_prev: NewsletterState,
	formData: FormData,
): Promise<NewsletterState> {
	const email = formData.get("email");

	if (!email || typeof email !== "string") {
		return { success: false, message: "", error: "Please enter a valid email address." };
	}

	// The form disables its submit button until the box is ticked; this is the server-side
	// half of that gate, so a signup with no marketing consent is never recorded.
	if (formData.get("marketingConsent") !== "on") {
		return {
			success: false,
			message: "",
			error: "Please accept marketing permissions to subscribe.",
		};
	}

	// A bot gets the shopper's answer, so it can't tell it was turned away, and no email is echoed
	// back to tracking. The browser half is <BotIdClient> in the root layout.
	const { isBot } = await checkBotId();
	if (isBot) {
		return { success: true, message: "Thanks for subscribing!" };
	}

	// The signup's language: the confirmation and welcome emails are sent in it.
	const { language } = await getStoreConfig();
	const groupIds = topicIdsOf(formData);
	const [error, subscriber] = await try_(
		commerce.subscriberCreate({
			email,
			marketingConsent: true,
			locale: language ?? undefined,
			...(groupIds.length > 0 ? { groupIds } : {}),
		}),
	);
	if (error) {
		console.error("Newsletter signup failed");
		return { success: false, message: "", error: "Something went wrong. Please try again." };
	}

	// A configured popup code is displayed after form submission. The welcome email has its own offer.
	const me = formData.get("popup") === "on" ? await meGetCached().catch(() => null) : null;
	const settings = me?.store.settings;
	const discountCode = settings?.enabledTools?.newsletterPopup
		? settings.newsletterPopup?.discountCode
		: undefined;
	return {
		success: true,
		message: subscriber.pending
			? "Almost done! Check your inbox to confirm your subscription."
			: "Thanks for subscribing!",
		email,
		...(discountCode ? { discountCode } : {}),
	};
}
