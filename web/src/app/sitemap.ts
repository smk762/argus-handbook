import type { MetadataRoute } from "next";

import { DOCS_PAGES } from "@/components/docs/docsNav";
import { SITE_URL } from "@/lib/site";

// Written to out/sitemap.xml at build time (the static export has no server).
export const dynamic = "force-static";

/**
 * Every page, at the URL its canonical names: the nav manifest lists each route once (the setup pages,
 * every service, every imported package page and ADR), and the export serves each with a trailing slash.
 * No lastModified: a page's date is not tracked, and a guessed one only teaches crawlers to ignore it.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return DOCS_PAGES.map((page) => ({ url: new URL(page.href === "/" ? "/" : `${page.href}/`, SITE_URL).href }));
}
