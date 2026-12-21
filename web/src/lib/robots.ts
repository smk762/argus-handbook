/**
 * The text of /robots.txt: welcomes search, answer engines and AI training crawlers via Content-Signal
 * (https://contentsignals.org/), matching dragonhound.dev/robots.txt, and names the sitemap.
 */
import { SITE_URL } from "@/lib/site";

export function robotsTxt(): string {
  return [
    "# Every crawler is welcome, including search, answer engines and AI training: the site exists to make the Argus",
    "# suite known. Content signals: https://contentsignals.org/",
    "User-agent: *",
    "Content-Signal: search=yes, ai-input=yes, ai-train=yes",
    "Allow: /",
    "",
    `Sitemap: ${new URL("/sitemap.xml", SITE_URL).href}`,
    "",
  ].join("\n");
}
