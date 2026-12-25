import { describe, expect, it } from "vitest";

import { jsonLdForPage, pageMeta, withJsonLd } from "../../scripts/jsonld.mjs";
import { SITE_URL } from "@/lib/site";

const page = (head: string) => `<!DOCTYPE html><html><head>${head}</head><body></body></html>`;

describe("JSON-LD", () => {
  it("reads the canonical, title and description Next writes", () => {
    const html = page(
      `<title>Setup and services · Argus docs</title><meta name="description" content="The services."/><link rel="canonical" href="${SITE_URL}/setup/"/>`,
    );
    expect(pageMeta(html)).toEqual({
      robots: "",
      canonical: `${SITE_URL}/setup/`,
      title: "Setup and services · Argus docs",
      description: "The services.",
    });
  });

  it("describes a docs page as a TechArticle in the Argus docs website", () => {
    const data = jsonLdForPage({
      canonical: `${SITE_URL}/setup/`,
      title: "Setup and services · Argus docs",
      description: "The services.",
    });
    const graph = data["@graph"] as Record<string, unknown>[];
    expect(graph.map((node) => node["@type"])).toEqual(["WebSite", "Organization", "TechArticle", "BreadcrumbList"]);
    expect(graph[2]).toMatchObject({ headline: "Setup and services", url: `${SITE_URL}/setup/` });
    expect(graph[3]).toMatchObject({
      itemListElement: [
        { name: "Argus docs", item: `${SITE_URL}/` },
        { name: "Setup and services", item: `${SITE_URL}/setup/` },
      ],
    });
  });

  it("injects one JSON-LD block before </head>, and skips a noindex page", () => {
    const docs = withJsonLd(
      page(`<title>Argus docs</title><link rel="canonical" href="${SITE_URL}/"/><meta name="description" content="Docs."/>`),
    );
    expect(docs.match(/application\/ld\+json/g)).toHaveLength(1);
    expect(docs).toContain('"@type":"WebPage"');
    expect(docs.indexOf("application/ld+json")).toBeLessThan(docs.indexOf("</head>"));

    const missing = withJsonLd(page(`<title>Page not found</title><meta name="robots" content="noindex"/>`));
    expect(missing).not.toContain("application/ld+json");
  });

  it("escapes < in the JSON so a title cannot close the script tag", () => {
    const html = withJsonLd(
      page(
        `<title>A &lt;tag&gt; · Argus docs</title><link rel="canonical" href="${SITE_URL}/setup/"/><meta name="description" content="x"/>`,
      ),
    );
    expect(html).toContain("\\u003c");
    expect(html).not.toMatch(/<script type="application\/ld\+json">[^<]*<tag>/);
  });

  // Audit pack-argus-handbook-e8388d2959: the block goes in as it is, whatever `$` sequences a page's text has.
  it("keeps replacement patterns in a title and description as text", () => {
    const title = "Quote $' and $` and $& and $$";
    const written = title.replace(/&/g, "&amp;").replace(/'/g, "&#x27;"); // as Next escapes it
    const html = page(`<title>${written}</title><link rel="canonical" href="${SITE_URL}/setup/"/><meta name="description" content="${written}"/>`);
    const out = withJsonLd(html);
    const block = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(out)!;
    const graph = JSON.parse(block[1])["@graph"] as Record<string, unknown>[];
    expect(graph.find((node) => node["@type"] === "TechArticle")).toMatchObject({ headline: title, description: title });
    expect(out.split(block[0]).join("")).toBe(html);
  });

  // Audit pack-argus-handbook-66a10009ef: double-quoted attributes must not truncate at an apostrophe (nor single-quoted at ").
  it("keeps apostrophes and opposite quotes inside meta descriptions", () => {
    const html = page(
      `<title>Argus · Argus docs</title><link rel="canonical" href="${SITE_URL}/setup/"/><meta name="description" content="Docs for the package's own docs"/>`,
    );
    expect(pageMeta(html).description).toBe("Docs for the package's own docs");
    const single = page(
      `<title>Argus · Argus docs</title><link rel='canonical' href='${SITE_URL}/setup/'/><meta name='description' content='Say "hi" to Argus'/>`,
    );
    expect(pageMeta(single).description).toBe('Say "hi" to Argus');
  });
});
