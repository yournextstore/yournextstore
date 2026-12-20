import { expect, mock, spyOn, test } from "bun:test";

process.env.YNS_API_KEY ??= "test-key";
const bot = { isBot: false };
mock.module("botid/server", () => ({ checkBotId: async () => bot }));
const commerceModule = await import("@/lib/commerce");
const contactMessageCreate = mock(async () => ({}));
const subscriberCreate = mock(async (_body: Record<string, unknown>) => ({ pending: false }));
const popupSettings = mock(async () => ({
	store: { settings: { enabledTools: { newsletterPopup: true }, newsletterPopup: { discountCode: "SAVE" } } },
}));
mock.module("@/lib/store-config", () => ({ getStoreConfig: async () => ({ language: null }) }));
mock.module("@/lib/commerce", () => ({
	...commerceModule,
	meGetCached: popupSettings,
	commerce: { ...commerceModule.commerce, contactMessageCreate, subscriberCreate },
}));
const { sendContactMessage } = await import("@/app/contact/action");
const { subscribeToNewsletter } = await import("@/app/newsletter/action");

const form = (entries: Record<string, string>) => {
	const fd = new FormData();
	for (const [key, value] of Object.entries(entries)) {
		fd.set(key, value);
	}
	return fd;
};

test("sendContactMessage rejects a missing email", async () => {
	const result = await sendContactMessage(null, form({ message: "Hi" }));
	expect(result).toEqual({ success: false, message: "", error: "Please enter a valid email address." });
});

test("sendContactMessage rejects an empty message", async () => {
	const result = await sendContactMessage(null, form({ email: "a@b.co", message: "   " }));
	expect(result).toEqual({ success: false, message: "", error: "Please enter a message." });
});

test("sendContactMessage thanks a bot and drops its message", async () => {
	bot.isBot = true;
	contactMessageCreate.mockClear();
	const result = await sendContactMessage(null, form({ email: "a@b.co", message: "Hi" }));
	bot.isBot = false;
	expect(result).toEqual({ success: true, message: "Thanks for reaching out! We'll get back to you soon." });
	expect(contactMessageCreate).not.toHaveBeenCalled();
});

test("sendContactMessage sends a person's message", async () => {
	contactMessageCreate.mockClear();
	const result = await sendContactMessage(null, form({ email: "a@b.co", message: "Hi" }));
	expect(result?.success).toBe(true);
	expect(contactMessageCreate).toHaveBeenCalledWith({ email: "a@b.co", message: "Hi" });
});

test("a delivery error lets the shopper retry the same draft", async () => {
	const draft = { email: "a@b.co", message: "Question\nwith details" };
	contactMessageCreate.mockClear();
	contactMessageCreate.mockRejectedValueOnce(new Error("Simulated delivery failure"));
	const log = spyOn(console, "error").mockImplementation(() => {});
	const failure = await sendContactMessage(null, form(draft)).finally(() => log.mockRestore());
	expect(failure?.success).toBe(false);
	expect(failure?.error).toContain("try again");
	const retry = await sendContactMessage(failure, form(draft));
	expect(retry?.success).toBe(true);
	expect(contactMessageCreate).toHaveBeenCalledTimes(2);
	expect(contactMessageCreate).toHaveBeenLastCalledWith(draft);
});

test("the popup code is private until a consenting person submits the popup", async () => {
	const entry = { email: "a@b.co", popup: "on", marketingConsent: "on" };
	expect(await subscribeToNewsletter(null, form({ ...entry, marketingConsent: "off" }))).not.toHaveProperty(
		"discountCode",
	);
	bot.isBot = true;
	const botReply = await subscribeToNewsletter(null, form(entry));
	bot.isBot = false;
	expect(botReply).not.toHaveProperty("discountCode");
	expect(subscriberCreate).not.toHaveBeenCalled();
	expect(await subscribeToNewsletter(null, form({ ...entry, popup: "off" }))).not.toHaveProperty(
		"discountCode",
	);
	expect(popupSettings).not.toHaveBeenCalled();
	expect(await subscribeToNewsletter(null, form(entry))).toMatchObject({
		success: true,
		discountCode: "SAVE",
	});
});

test("subscribeToNewsletter rejects a missing email", async () => {
	const result = await subscribeToNewsletter(null, form({}));
	expect(result).toEqual({ success: false, message: "", error: "Please enter a valid email address." });
});

const runBetter = "0191abc0-1234-7def-8000-0000000000a1";
const eatWell = "0191abc0-1234-7def-8000-0000000000a2";
const signup = (topics: (string | File)[]) => {
	const fd = form({ email: "a@b.co", marketingConsent: "on" });
	for (const topic of topics) {
		fd.append("topic", topic);
	}
	return fd;
};

test("subscribeToNewsletter sends the picked topics as groupIds", async () => {
	subscriberCreate.mockClear();
	const result = await subscribeToNewsletter(null, signup([runBetter, eatWell]));
	expect(result?.success).toBe(true);
	expect(subscriberCreate).toHaveBeenCalledTimes(1);
	expect(subscriberCreate.mock.calls[0]?.[0]).toEqual({
		email: "a@b.co",
		marketingConsent: true,
		locale: undefined,
		groupIds: [runBetter, eatWell],
	});
});

test("subscribeToNewsletter sends no groupIds when no topic is picked", async () => {
	subscriberCreate.mockClear();
	await subscribeToNewsletter(null, signup([]));
	expect(subscriberCreate).toHaveBeenCalledTimes(1);
	expect(subscriberCreate.mock.calls[0]?.[0]).not.toHaveProperty("groupIds");
});

test("subscribeToNewsletter drops topic values that are not ids", async () => {
	subscriberCreate.mockClear();
	await subscribeToNewsletter(
		null,
		signup(["", "on", "not-an-id", `${eatWell}'--`, new File(["x"], "topic.txt"), eatWell, eatWell]),
	);
	expect(subscriberCreate.mock.calls[0]?.[0]).toMatchObject({ groupIds: [eatWell] });

	subscriberCreate.mockClear();
	await subscribeToNewsletter(null, signup(["not-an-id"]));
	expect(subscriberCreate.mock.calls[0]?.[0]).not.toHaveProperty("groupIds");
});

test("subscribeToNewsletter sends at most 20 topics", async () => {
	const ids = Array.from(
		{ length: 25 },
		(_, index) => `0191abc0-1234-7def-8000-${String(index).padStart(12, "0")}`,
	);
	subscriberCreate.mockClear();
	await subscribeToNewsletter(null, signup(ids));
	expect(subscriberCreate.mock.calls[0]?.[0]).toMatchObject({ groupIds: ids.slice(0, 20) });
});
