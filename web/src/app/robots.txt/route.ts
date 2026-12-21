import { robotsTxt } from "@/lib/robots";

// Written to out/robots.txt at build time, like /llms.txt: the static export has no server, so this handler
// only ever runs during the build. Cloudflare's managed robots.txt, when it is on for the zone, is prepended
// to this file, so the Content-Signal and Sitemap lines still reach crawlers.
export const dynamic = "force-static";

export function GET(): Response {
  return new Response(robotsTxt(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
