/**
 * Structured data (JSON-LD) for every route in the docs manifest:
 * - Home (/): WebSite tied to Dragonhound Labs (https://dragonhound.dev/#org).
 * - Every other doc page: TechArticle + BreadcrumbList, tied to the WebSite and Organization.
 */
import { type DocsNavPage, docsPager } from "@/components/docs/docsNav";
import { HOME_URL, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

export const PUBLISHER_ID = new URL("/#org", HOME_URL).href;
export const WEBSITE_ID = new URL("/#website", SITE_URL).href;

const PUBLISHER = {
  "@type": "Organization",
  "@id": PUBLISHER_ID,
  name: "Dragonhound Labs",
  url: HOME_URL,
};

const canonicalUrl = (href: string): string => new URL(href === "/" ? "/" : `${href}/`, SITE_URL).href;

const SECTION_ROOT: Record<string, { name: string; href: string }> = {
  "Setup and services": { name: "Setup and services", href: "/setup" },
  Packages: { name: "Packages", href: "/packages" },
};

function breadcrumbItems(page: DocsNavPage) {
  const trail: Array<{ name: string; href: string }> = [{ name: SITE_NAME, href: "/" }];
  const sectionRoot = SECTION_ROOT[page.section];
  if (sectionRoot && sectionRoot.href !== page.href && sectionRoot.href !== page.parent?.href) {
    trail.push(sectionRoot);
  }
  if (page.parent) {
    trail.push({ name: page.parent.label, href: page.parent.href });
  }
  trail.push({ name: page.label, href: page.href });
  return trail.map((crumb, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: crumb.name,
    item: canonicalUrl(crumb.href),
  }));
}

export function pageJsonLd(pathname: string): Record<string, unknown> | null {
  const { current } = docsPager(pathname);
  if (!current) return null;

  if (current.href === "/") {
    return {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": WEBSITE_ID,
      url: canonicalUrl("/"),
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      publisher: PUBLISHER,
    };
  }

  const url = canonicalUrl(current.href);
  const headline = current.parent ? `${current.label} · ${current.parent.label}` : current.label;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "TechArticle",
        headline,
        url,
        mainEntityOfPage: url,
        isPartOf: { "@id": WEBSITE_ID },
        author: PUBLISHER,
        publisher: PUBLISHER,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: breadcrumbItems(current),
      },
    ],
  };
}

/** Escape `<` so a JSON-LD string can never close its enclosing `<script>` tag. */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
