import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

// Written to out/robots.txt at build time. Cloudflare's managed robots.txt, when it is on for the zone,
// is prepended to this file, so the Sitemap line still reaches crawlers.
export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: new URL("/sitemap.xml", SITE_URL).href,
  };
}
