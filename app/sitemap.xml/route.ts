import { xmlResponse } from "@/lib/sitemap-xml";
import { getSitemapIndex } from "@/lib/sitemaps";

export async function GET() {
	return xmlResponse(await getSitemapIndex());
}
