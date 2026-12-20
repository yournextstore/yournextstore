import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NewsletterTopics } from "./newsletter-topics";

const runBetter = { id: "0191abc0-1234-7def-8000-0000000000a1", label: "Run better" };
const eatWell = { id: "0191abc0-1234-7def-8000-0000000000a2", label: "Eat <well>" };
const topics = [runBetter, eatWell];
const render = (shown: typeof topics, selected: string[]) =>
	renderToStaticMarkup(
		<NewsletterTopics topics={shown} selected={selected} onChange={() => {}} label="I'm interested in:" />,
	);

test("a store without topics adds nothing to the signup form", () => {
	expect(render([], [])).toBe("");
});

test("every topic is a toggle and none starts picked", () => {
	const html = render(topics, []);
	expect(html.match(/aria-pressed="false"/g)).toHaveLength(2);
	expect(html).not.toContain('aria-pressed="true"');
	expect(html).not.toContain('type="hidden"');
	expect(html).toContain("Run better");
	expect(html).toContain("Eat &lt;well&gt;");
});

test("only the picked topics are posted with the form", () => {
	const html = render(topics, [eatWell.id, "0191abc0-1234-7def-8000-0000000000ff"]);
	expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
	expect(html.match(/type="hidden"/g)).toHaveLength(1);
	expect(html).toContain(`name="topic" value="${eatWell.id}"`);
});

test("the inverted tone reads on the foreground colour", () => {
	const html = renderToStaticMarkup(
		<NewsletterTopics
			topics={topics}
			selected={[eatWell.id]}
			onChange={() => {}}
			label="I'm interested in:"
			tone="inverted"
		/>,
	);
	expect(html).toContain("bg-background text-foreground");
	expect(html).not.toContain("bg-primary");
});
