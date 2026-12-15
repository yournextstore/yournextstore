import { xmlResponse } from "@/lib/sitemap-xml";
import { getProductSitemap } from "@/lib/sitemaps";

// The build prerenders the first file only; the others render on their first request and are cached from then on.
export function generateStaticParams() {
	return [{ file: "0.xml" }];
}

export async function GET(_request: Request, { params }: RouteContext<"/sitemaps/products/[file]">) {
	const match = /^(0|[1-9]\d{0,5})\.xml$/.exec((await params).file);
	const xml = match ? await getProductSitemap(Number(match[1])) : null;
	return xml === null ? new Response(null, { status: 404 }) : xmlResponse(xml);
}
