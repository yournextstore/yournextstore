import { xmlResponse } from "@/lib/sitemap-xml";
import { getPagesSitemap } from "@/lib/sitemaps";

export async function GET() {
	return xmlResponse(await getPagesSitemap());
}
