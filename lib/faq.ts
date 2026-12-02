import type { JSONContent } from "commerce-kit";

// Questions and answers a merchant wrote into a rich text, for the page's FAQPage structured data.
//
// The convention: a heading that reads "FAQ" opens the block, every deeper heading after it is a question, and the
// text up to the next heading is its answer. The block ends at the next heading of the FAQ heading's own level or
// above, or at the end of the text.

// The SDK types rich text as an open record, so its nodes are read by shape.
type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
	typeof value === "object" && value !== null && !Array.isArray(value);
const childrenOf = (node: Node) => (Array.isArray(node.content) ? node.content.filter(isNode) : []);

const BLOCKS = new Set(["paragraph", "heading", "listItem", "blockquote", "tableRow"]);

/** The plain text of a node, with a space between its blocks. */
const textOf = (node: Node): string => {
	if (typeof node.text === "string") return node.text;
	if (node.type === "hardBreak") return " ";
	const inner = childrenOf(node).map(textOf).join("");
	return typeof node.type === "string" && BLOCKS.has(node.type) ? `${inner} ` : inner;
};
const clean = (text: string) => text.replace(/\s+/g, " ").trim();

const levelOf = (node: Node) => {
	if (node.type !== "heading") return null;
	return isNode(node.attrs) && typeof node.attrs.level === "number" ? node.attrs.level : 1;
};
const opensFaq = (node: Node) => levelOf(node) !== null && /^faq(\P{L}|$)/iu.test(clean(textOf(node)));

export type FaqEntry = { question: string; answer: string };

/** The questions and answers of the text's FAQ block; empty when it has none. */
export function faqEntries(content: JSONContent | null | undefined): FaqEntry[] {
	const blocks = content ? childrenOf(content) : [];
	const start = blocks.findIndex(opensFaq);
	const opener = blocks[start];
	if (!opener) return [];
	const faqLevel = levelOf(opener) ?? 1;
	const rest = blocks.slice(start + 1);
	const end = rest.findIndex((node) => (levelOf(node) ?? Number.POSITIVE_INFINITY) <= faqLevel);
	const body = end === -1 ? rest : rest.slice(0, end);
	// Text between "FAQ" and the first question introduces the block; it answers nothing.
	const questions = body.flatMap((node, index) => (levelOf(node) === null ? [] : [{ node, index }]));
	return questions
		.map(({ node, index }, place) => ({
			question: clean(textOf(node)),
			answer: clean(
				body
					.slice(index + 1, questions[place + 1]?.index ?? body.length)
					.map(textOf)
					.join(" "),
			),
		}))
		.filter((entry) => entry.question && entry.answer);
}

/** `FAQPage` structured data for the entries, or null when there are none. */
export function buildFaqJsonLd(entries: readonly FaqEntry[]): Record<string, unknown> | null {
	if (entries.length === 0) return null;
	return {
		"@context": "https://schema.org",
		"@type": "FAQPage",
		mainEntity: entries.map((entry) => ({
			"@type": "Question",
			name: entry.question,
			acceptedAnswer: { "@type": "Answer", text: entry.answer },
		})),
	};
}
