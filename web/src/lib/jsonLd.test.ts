import { describe, expect, it } from "vitest";

import { DOCS_PAGES } from "@/components/docs/docsNav";
import { pageJsonLd, PUBLISHER_ID, serializeJsonLd, WEBSITE_ID } from "@/lib/jsonLd";
import { SITE_NAME, SITE_URL } from "@/lib/site";

describe("pageJsonLd", () => {
  it("emits WebSite on the home page tied to the Dragonhound Labs organization", () => {
    const ld = pageJsonLd("/");
    expect(ld).toMatchObject({
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": WEBSITE_ID,
      url: `${SITE_URL}/`,
      name: SITE_NAME,
      publisher: { "@type": "Organization", "@id": PUBLISHER_ID },
    });
    expect(PUBLISHER_ID).toBe("https://dragonhound.dev/#org");
  });

  it("emits TechArticle and BreadcrumbList on a setup page", () => {
    const ld = pageJsonLd("/setup/lora-curation/") as { "@graph": Record<string, unknown>[] };
    expect(ld["@graph"]).toHaveLength(2);
    expect(ld["@graph"][0]).toMatchObject({
      "@type": "TechArticle",
      headline: "LoRA dataset curation",
      url: `${SITE_URL}/setup/lora-curation/`,
      isPartOf: { "@id": WEBSITE_ID },
      publisher: { "@id": PUBLISHER_ID },
    });
    expect(ld["@graph"][1]).toEqual({
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: SITE_NAME, item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: "Setup and services", item: `${SITE_URL}/setup/` },
        { "@type": "ListItem", position: 3, name: "LoRA dataset curation", item: `${SITE_URL}/setup/lora-curation/` },
      ],
    });
  });

  it("includes the parent package in the breadcrumb and headline for package subpages", () => {
    const ld = pageJsonLd("/packages/iris/install/") as { "@graph": Record<string, unknown>[] };
    expect(ld["@graph"][0]).toMatchObject({
      "@type": "TechArticle",
      headline: "Installing iris · argus-iris",
      url: `${SITE_URL}/packages/iris/install/`,
    });
    expect(ld["@graph"][1]).toEqual({
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: SITE_NAME, item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: "Packages", item: `${SITE_URL}/packages/` },
        { "@type": "ListItem", position: 3, name: "argus-iris", item: `${SITE_URL}/packages/iris/` },
        { "@type": "ListItem", position: 4, name: "Installing iris", item: `${SITE_URL}/packages/iris/install/` },
      ],
    });
  });

  it("covers every registered docs page and returns null for unknown paths", () => {
    for (const page of DOCS_PAGES) {
      const ld = pageJsonLd(page.href);
      expect(ld, page.href).not.toBeNull();
    }
    expect(pageJsonLd("/does-not-exist")).toBeNull();
  });

  it("escapes < so serialized JSON-LD cannot close its script tag", () => {
    expect(serializeJsonLd({ note: "</script>" })).not.toContain("<");
  });
});
