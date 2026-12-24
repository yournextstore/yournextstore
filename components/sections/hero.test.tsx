import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Hero } from "./hero";

test("the starter keeps its heading, calls to action and default alignment", () => {
	const html = renderToStaticMarkup(<Hero />);
	expect(html).toBe(renderToStaticMarkup(<Hero alignment="left" />));
	expect(html).toContain('data-yns-section="hero"');
	expect(html).toContain('data-yns-alignment="left"');
	expect(html).toContain('<h1 data-yns-field="heading"');
	expect(html).toContain("Curated essentials for modern living");
	expect(html).toContain('href="#products"');
	expect(html).toContain('href="#about"');
});

test("the copy and buttons move together without changing their content", () => {
	const text = (html: string) => html.replace(/<[^>]+>/g, "");
	for (const alignment of ["center", "right"] as const) {
		const html = renderToStaticMarkup(<Hero alignment={alignment} />);
		expect(html).toContain(`data-yns-alignment="${alignment}"`);
		expect(html).toContain(`text-${alignment}`);
		expect(html).toContain(alignment === "center" ? "mx-auto text-center" : "ml-auto text-right");
		expect(html).toContain(alignment === "center" ? "sm:justify-center" : "sm:justify-end");
		expect(text(html)).toBe(text(renderToStaticMarkup(<Hero />)));
	}
});
