// Next writes the XML only for app/sitemap.ts, which serves one file. A sitemap index with child files is served by
// route handlers, so they write the same XML here.

export type SitemapEntry = {
	url: string;
	lastModified?: Date;
	changeFrequency?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
	priority?: number;
	images?: string[];
};

const escapeXml = (text: string) =>
	text.replace(
		/[&<>"']/g,
		(char) => `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot", "'": "apos" }[char]};`,
	);

// A date that does not parse is left out: an invalid <lastmod> makes a crawler distrust the whole file.
const lastmod = (date: Date | undefined) =>
	date && !Number.isNaN(date.getTime()) ? `<lastmod>${date.toISOString()}</lastmod>` : "";

const urlXml = (entry: SitemapEntry) =>
	[
		"<url>",
		`<loc>${escapeXml(entry.url)}</loc>`,
		lastmod(entry.lastModified),
		entry.changeFrequency ? `<changefreq>${entry.changeFrequency}</changefreq>` : "",
		entry.priority !== undefined ? `<priority>${entry.priority}</priority>` : "",
		...(entry.images ?? []).map(
			(image) => `<image:image><image:loc>${escapeXml(image)}</image:loc></image:image>`,
		),
		"</url>",
	].join("");

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>';

export function urlsetXml(entries: SitemapEntry[]) {
	return [
		HEAD,
		'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
		...entries.map(urlXml),
		"</urlset>",
	].join("\n");
}

export function sitemapIndexXml(urls: string[]) {
	return [
		HEAD,
		'<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
		...urls.map((url) => `<sitemap><loc>${escapeXml(url)}</loc></sitemap>`),
		"</sitemapindex>",
	].join("\n");
}

export const xmlResponse = (xml: string) =>
	new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
