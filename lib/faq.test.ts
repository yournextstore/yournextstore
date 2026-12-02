import { expect, test } from "bun:test";
import type { JSONContent } from "commerce-kit";
import { buildFaqJsonLd, faqEntries } from "@/lib/faq";

const text = (value: string): JSONContent => ({ type: "text", text: value });
const heading = (level: number, value: string): JSONContent => ({
	type: "heading",
	attrs: { level },
	content: [text(value)],
});
const paragraph = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

test("questions are the headings under FAQ, answers the text up to the next heading", () => {
	const content = doc(
		heading(2, "Beds"),
		paragraph(text("A good bed lasts.")),
		heading(2, "FAQ"),
		heading(3, "Which size fits a small room?"),
		paragraph(
			text("140x200 "),
			{ type: "text", text: "leaves", marks: [{ type: "bold" }] },
			text(" room to walk."),
		),
		paragraph(text("Measure the door first.")),
		heading(3, "Do beds come with slats?"),
		{
			type: "bulletList",
			content: [
				{ type: "listItem", content: [paragraph(text("Most do."))] },
				{ type: "listItem", content: [paragraph(text("Box springs do not."))] },
			],
		},
	);
	expect(faqEntries(content)).toEqual([
		{
			question: "Which size fits a small room?",
			answer: "140x200 leaves room to walk. Measure the door first.",
		},
		{ question: "Do beds come with slats?", answer: "Most do. Box springs do not." },
	]);
});

test("the block ends at the next heading of the FAQ heading's level", () => {
	const content = doc(
		heading(2, "faq – beds"),
		paragraph(text("Short answers to common questions.")),
		heading(3, "Is delivery free?"),
		paragraph(text("Yes.")),
		heading(2, "About us"),
		heading(3, "Where are we?"),
		paragraph(text("In Vienna.")),
	);
	expect(faqEntries(content)).toEqual([{ question: "Is delivery free?", answer: "Yes." }]);
});

test("a text without an FAQ heading, or with questions that have no answer, gives nothing", () => {
	expect(
		faqEntries(doc(heading(2, "Facts"), heading(3, "Is it a question?"), paragraph(text("No.")))),
	).toEqual([]);
	expect(faqEntries(doc(heading(2, "FAQ"), heading(3, "Unanswered?")))).toEqual([]);
	expect(faqEntries(null)).toEqual([]);
	expect(buildFaqJsonLd([])).toBeNull();
});

test("the structured data is a FAQPage with one Question per entry", () => {
	expect(buildFaqJsonLd([{ question: "Is delivery free?", answer: "Yes." }])).toEqual({
		"@context": "https://schema.org",
		"@type": "FAQPage",
		mainEntity: [
			{ "@type": "Question", name: "Is delivery free?", acceptedAnswer: { "@type": "Answer", text: "Yes." } },
		],
	});
});
