// How a link in merchant-written text renders. The editor stores every link with `target="_blank"` and
// `rel="noopener noreferrer nofollow"`, which is right for another site and wrong for the store's own pages: a
// link from a category text to another category should open in place and count for search engines.

type LinkAttributes = { href: string; target?: string; rel?: string };

const EXTERNAL_REL = "noopener noreferrer nofollow";

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);

/** The attributes of the `<a>`, or null for an address that must not become a link (`javascript:`, `data:`). */
export function richTextLink(attrs: Record<string, unknown> | null | undefined): LinkAttributes | null {
	const href = text(attrs?.href);
	if (!href) return null;
	const ownPage = (href.startsWith("/") && !href.startsWith("//")) || href.startsWith("#");
	if (ownPage) return { href };
	if (/^(mailto|tel):/i.test(href)) return { href };
	if (!/^https?:\/\//i.test(href)) return null;
	return { href, target: text(attrs?.target) ?? "_blank", rel: text(attrs?.rel) ?? EXTERNAL_REL };
}
