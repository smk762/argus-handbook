import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { describe, expect, it } from "vitest";

import { DOCS_PAGES, docsPager } from "@/components/docs/docsNav";
import { generateMetadata as packageMetadata } from "@/app/packages/[pkg]/page";
import { generateMetadata as subPageMetadata } from "@/app/packages/[pkg]/[...slug]/page";
import { COMPONENTS, PackageReadme, PackageSubPage } from "@/components/docs/PackageDoc";

import {
  adrFiles,
  adrOf,
  frontMatter,
  isAdrFile,
  PACKAGES,
  releaseOf,
  repoImagePath,
  repoImages,
  slugOf,
  titleOf,
  versionFrom,
  versionOf,
} from "../../scripts/package-docs-lib.mjs";
import { check, RECORD_PATH } from "../../scripts/package-docs.mjs";
import { opsecFindings } from "./docsOpsec";
import { adrIndex, adrRecords, PACKAGE_DOCS, packageDocs, packageHref, subPages, type PackageDocPage, type PackageDocs } from "./packageDocs";
import { onPyPI, packageDoc, packageDocHeadings, readPackageDoc, resolveImage, resolveLink, slugger } from "./packageDocsRender";

const record = JSON.parse(readFileSync(RECORD_PATH, "utf8"));

/** Every route the section has, with its rendered markup. */
const rendered = new Map<string, string>();
for (const pkg of PACKAGE_DOCS) {
  rendered.set(packageHref(pkg.short), renderToStaticMarkup(createElement(PackageReadme, { pkg })));
  for (const page of subPages(pkg)) {
    rendered.set(packageHref(pkg.short, page.slug), renderToStaticMarkup(createElement(PackageSubPage, { pkg, page })));
  }
}
const idsOn = (route: string) => new Set([...rendered.get(route)!.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));

/** Fails unless `href` is a package route that exists and, with an anchor, a heading on it. */
function expectLands(href: string, from: string) {
  const [path, anchor] = href.split("#");
  expect(rendered.has(path), `${from} links ${href}: no such page`).toBe(true);
  if (anchor) expect(idsOn(path), `${from} links ${href}: no #${anchor} on ${path}`).toContain(anchor);
}

const allPages = PACKAGE_DOCS.flatMap((pkg) => pkg.pages.map((page) => [pkg, page] as [PackageDocs, PackageDocPage]));

describe("the package docs registry", () => {
  it("lists the import script's packages, allowlists and held files, in nav order", () => {
    expect(PACKAGE_DOCS.map((pkg) => pkg.short)).toEqual(PACKAGES.map((pkg) => pkg.short));
    for (const pkg of PACKAGES) {
      const entry = packageDocs(pkg.short)!;
      expect(entry.package).toBe(pkg.package);
      expect(entry.repo).toBe(pkg.repo);
      expect(entry.branch).toBe("dev");
      // The allowlist, then any ADRs the package's dev branch had (the index first, then by number).
      const files = entry.pages.map((page) => page.file);
      expect(files.filter((file) => !isAdrFile(file))).toEqual(pkg.docs);
      expect(files.filter((file) => isAdrFile(file))).toEqual(adrFiles(files.filter((file) => isAdrFile(file))));
      expect(entry.held).toEqual(pkg.held ?? []);
      for (const page of entry.pages) {
        expect(page.slug).toBe(slugOf(page.file));
        expect(page.title).toBe(titleOf(pkg, page.file, readPackageDoc(entry, page)));
        expect(page.adr !== undefined, page.file).toBe(isAdrFile(page.file) && page.slug !== "adr");
      }
    }
  });

  it("never imports agent, planning or notebook files", () => {
    for (const pkg of PACKAGES) {
      for (const file of pkg.docs) {
        expect(file).toMatch(/^(README\.md|DESIGN\.md|spec\.md|SPEC\.md|docs\/[a-z0-9-]+\.md)$/);
        expect(file).not.toMatch(/CLAUDE|AGENTS|TODO|\.claude|(^|\/)first-bake\.md$|notebook/i);
      }
    }
  });

  it("has unique routes", () => {
    for (const pkg of PACKAGE_DOCS) {
      const slugs = pkg.pages.map((page) => page.slug);
      expect(new Set(slugs).size).toBe(slugs.length);
    }
  });

  it("matches the committed files (docs:check passes, offline)", async () => {
    expect(await check(record, [])).toEqual([]);
  });

  it("records a full dev commit and a version for every package", () => {
    for (const pkg of PACKAGE_DOCS) {
      expect(pkg.commit).toMatch(/^[0-9a-f]{40}$/);
      expect(pkg.version).toMatch(/^\d+\.\d+/);
    }
  });
});

describe("the ADRs", () => {
  const cortex = packageDocs("cortex")!;
  const index = adrIndex(cortex)!;
  const indexMarkup = () => rendered.get(packageHref("cortex", "adr"))!;

  it("are imported from cortex: the index, then 0001 to 0009 at least, never the template", () => {
    expect(index.file).toBe("docs/adr/README.md");
    const numbers = adrRecords(cortex).map((page) => page.adr.number);
    expect(numbers.slice(0, 9)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(cortex.pages.map((page) => page.file)).not.toContain("docs/adr/0000-template.md");
    for (const page of adrRecords(cortex)) expect(page.slug).toMatch(/^adr\/\d{4}-[a-z0-9-]+$/);
  });

  it("render the index's table from each ADR's front matter, linking every ADR once", () => {
    const markup = indexMarkup();
    expect(markup.match(/<table/g)?.length).toBe(1);
    const table = markup.slice(markup.indexOf("<table"), markup.indexOf("</table>"));
    for (const page of adrRecords(cortex)) {
      expect(table.split(`href="${packageHref("cortex", page.slug)}"`).length - 1, page.file).toBe(1);
      expect(markup).toContain(page.adr.date);
    }
    const statuses = [...markup.matchAll(/<span class="[^"]*rounded[^"]*">([a-z ]+)<\/span>/g)].map((m) => m[1]);
    expect(statuses).toEqual(adrRecords(cortex).map((page) => page.adr.status));
  });

  it("show the index's status even when its own table says otherwise", async () => {
    const [{ unified }, { default: remarkParse }, { default: remarkGfm }] = await Promise.all([
      import("unified"),
      import("remark-parse"),
      import("remark-gfm"),
    ]);
    const first = adrRecords(cortex)[0];
    const stale = `# ADRs\n\n| ADR | Status |\n|---|---|\n| [0001](${first.file.slice("docs/adr/".length)}) | rejected |\n`;
    const doc = packageDoc(cortex, index);
    const processor = unified().use(remarkParse).use(remarkGfm).use(doc.plugin);
    const tree = JSON.stringify(await processor.run(processor.parse(stale)));
    expect(tree).not.toContain("rejected");
    expect(tree).toContain(`"value":"${first.adr.status}"`);
  });

  it("show each ADR's status, date and the way back to the index, and not its front matter", () => {
    for (const page of adrRecords(cortex)) {
      const markup = rendered.get(packageHref("cortex", page.slug))!;
      expect(markup).toContain(`>${page.adr.status}</span>`);
      expect(markup).toContain(`decided ${page.adr.date}`);
      expect(markup).toContain(`href="${packageHref("cortex", "adr")}"`);
      expect(markup, page.file).not.toMatch(/superseded-by:|deciders:/);
    }
  });

  it("are listed on the package page through the index", () => {
    expect(rendered.get(packageHref("cortex"))).toContain(`href="${packageHref("cortex", "adr")}"`);
  });
});

describe("front matter", () => {
  const adr = "---\nstatus: superseded  # proposed | accepted\ndate: 2026-11-28\nsupersedes: []\nsuperseded-by: [12, 14]\ntags: [a, 'b']\n---\n\n# 0003. A title\n\nBody.\n";

  it("is read as flat keys and lists, comments dropped, and cut from the body", () => {
    const { data, body } = frontMatter(adr);
    expect(data).toEqual({ status: "superseded", date: "2026-11-28", supersedes: [], "superseded-by": ["12", "14"], tags: ["a", "b"] });
    expect(body).toBe("\n# 0003. A title\n\nBody.\n");
  });

  it("is only a block that opens the file", () => {
    const markdown = "# T\n\n---\nkey: value\n---\n";
    expect(frontMatter(markdown)).toEqual({ data: {}, body: markdown });
  });

  it("gives an ADR its number, status, date and links, and its title past the front matter", () => {
    expect(adrOf("docs/adr/0003-a-title.md", adr)).toEqual({ number: 3, status: "superseded", date: "2026-11-28", supersedes: [], supersededBy: [12, 14] });
    expect(adrOf("docs/adr/README.md", adr)).toBeNull();
    expect(titleOf(PACKAGES[0], "docs/adr/0003-a-title.md", adr)).toBe("0003. A title");
  });

  it("picks the index and the numbered records, in order, and never the template", () => {
    expect(adrFiles(["docs/adr/0010-b.md", "docs/adr/0000-template.md", "docs/adr/README.md", "docs/adr/0002-a.md", "docs/adr/notes.md"])).toEqual([
      "docs/adr/README.md",
      "docs/adr/0002-a.md",
      "docs/adr/0010-b.md",
    ]);
    expect(adrFiles(["docs/adr/0001-a.md"])).toEqual([]);
    expect(slugOf("docs/adr/README.md")).toBe("adr");
    expect(slugOf("docs/adr/0002-a.md")).toBe("adr/0002-a");
  });

  it("keeps an ADR whose name git ls-tree would quote", () => {
    // core.quotePath wraps non-ASCII as C escapes. Without decoding, the record drops the file.
    expect(adrFiles(["docs/adr/README.md", '"docs/adr/0003-caf\\303\\251.md"'])).toEqual(["docs/adr/README.md", "docs/adr/0003-café.md"]);
  });
});

describe("versionOf", () => {
  it("renders git describe as setuptools-scm does", () => {
    expect(versionOf("v0.15.0-0-gf9aae0bbf")).toBe("0.15.0");
    expect(versionOf("v0.15.0-9-gf9aae0bbf\n")).toBe("0.15.1.dev9+gf9aae0bbf");
    expect(versionOf("v0.3.0a1-3-g77cc8fd")).toBe("0.3.0a2.dev3+g77cc8fd");
  });
});

describe("the imported pages", () => {
  it.each(allPages.map(([pkg, page]) => [`${pkg.short}/${page.file}`, pkg, page] as const))(
    "%s has a heading for its title, and ids on the rest",
    async (_, pkg, page) => {
      const markdown = readPackageDoc(pkg, page);
      // A README is titled by its package; any other page by its own `#` heading.
      if (page.file !== "README.md") expect(markdown).toMatch(/^# \S/m);
      expect(page.title.length).toBeGreaterThan(0);
      const headings = await packageDocHeadings(pkg, page, markdown);
      for (const heading of headings) expect(idsOn(packageHref(pkg.short, page.slug)), heading.text).toContain(heading.id);
    },
  );

  it("number repeated headings as GitHub does", () => {
    const slug = slugger();
    expect(["Why not FiftyOne / fastdup / Immich?", "HTTP API (:8101)", "Filters", "Filters", "`argus-lens caption`"].map(slug)).toEqual([
      "why-not-fiftyone--fastdup--immich",
      "http-api-8101",
      "filters",
      "filters-1",
      "argus-lens-caption",
    ]);
  });

  it("render without a style attribute, raw HTML, a script or a remote image, so the CSP needs nothing new", () => {
    for (const [route, markup] of rendered) {
      expect(markup, route).not.toMatch(/\sstyle="/);
      expect(markup, route).not.toMatch(/<script|<iframe|<picture|<img[^>]+src="(?:https?:)?\/\//);
    }
  });

  it("show the version, the short sha and the PyPI, source and changelog links", () => {
    for (const pkg of PACKAGE_DOCS) {
      const markup = rendered.get(packageHref(pkg.short))!;
      expect(markup).toContain(`${pkg.package} ${pkg.version} @ ${pkg.commit.slice(0, 7)}`);
      if (onPyPI(pkg)) expect(markup).toContain(`href="https://pypi.org/project/${pkg.package}/"`);
      else expect(markup, pkg.short).not.toContain(`href="https://pypi.org/project/${pkg.package}/"`);
      expect(markup).toContain(`href="https://github.com/${pkg.repo}/tree/${pkg.commit}"`);
      expect(markup).toContain(`href="https://github.com/${pkg.repo}/blob/${pkg.commit}/CHANGELOG.md"`);
      expect(markup).toMatch(/target="_blank" rel="noopener noreferrer"/);
    }
  });

  it("list a package's other pages on its page, and its held files", () => {
    for (const pkg of PACKAGE_DOCS) {
      const markup = rendered.get(packageHref(pkg.short))!;
      // The ADR index stands for the ADRs it lists.
      for (const page of subPages(pkg).filter((candidate) => !candidate.adr)) expect(markup).toContain(`href="${packageHref(pkg.short, page.slug)}"`);
      for (const file of pkg.held) expect(markup).toContain(`href="https://github.com/${pkg.repo}/blob/${pkg.commit}/${file}"`);
    }
  });

  it("drop the title heading", () => {
    for (const [pkg, page] of allPages) {
      // The markup rendered once above: rendering every page again ran past the test timeout (#85).
      const markup = rendered.get(packageHref(pkg.short, page.slug))!;
      expect(markup.match(/<h1/g)?.length, `${pkg.short}/${page.file}`).toBe(1);
    }
  });

  it("show vendored images from the package's own repo", () => {
    const atlas = packageDocs("atlas")!;
    const vendored = Object.keys(atlas.files).filter((path) => path.startsWith("public/"));
    expect(vendored.length).toBeGreaterThan(0);
    const markup = [...rendered].filter(([route]) => route.startsWith("/packages/atlas")).map(([, html]) => html).join("");
    for (const path of vendored) expect(markup).toContain(`src="${path.slice("public".length)}"`);
  });

  it("pass the opsec gate as rendered", () => {
    for (const [route, markup] of rendered) expect(opsecFindings(markup, []), route).toEqual([]);
  });

  it("emit only in-site links that land on a page and a heading", () => {
    for (const [route, markup] of rendered) {
      for (const [, href] of markup.matchAll(/href="(\/packages\/[^"]*)"/g)) expectLands(href.replace(/&amp;/g, "&"), route);
    }
  });
});

describe("links into the package docs from the handbook's own pages", () => {
  const ROOT = join(__dirname, "..");
  const sources = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      if (p === join(ROOT, "content", "packages")) return [];
      if (statSync(p).isDirectory()) return sources(p);
      return /\.(mdx|ts|tsx)$/.test(name) && !name.endsWith(".test.ts") ? [p] : [];
    });

  it("land on a page and a heading that exist", () => {
    let count = 0;
    for (const file of [...sources(join(ROOT, "app")), ...sources(join(ROOT, "content"))]) {
      for (const m of readFileSync(file, "utf8").matchAll(/\]\((\/packages\/[^)\s]+)\)|href="(\/packages\/[^"]+)"/g)) {
        expectLands(m[1] ?? m[2], file);
        count++;
      }
    }
    // The home page links every package; Studio's captioning concept pages (which link lens's reference) stayed in Studio.
    expect(count).toBeGreaterThanOrEqual(PACKAGE_DOCS.length);
  });
});

describe("link resolution", () => {
  const curator = packageDocs("curator")!;
  const page = curator.pages.find((candidate) => candidate.file === "docs/nudity.md")!;

  it("keeps an imported doc on this site, its own or a sibling's", () => {
    expect(resolveLink("policy-check.md#modes", curator, page)).toBe("/packages/curator/policy-check#modes");
    expect(resolveLink("../README.md", curator, page)).toBe("/packages/curator");
    expect(resolveLink("../../argus-lens/README.md", curator, page)).toBe("/packages/lens");
    expect(resolveLink("https://github.com/smk762/argus-lens/blob/main/docs/cli.md#argus-lens-caption", curator, page)).toBe(
      "/packages/lens/cli#argus-lens-caption",
    );
  });

  it("sends other repo files to GitHub at the recorded commit, and siblings to dev", () => {
    expect(resolveLink("../DESIGN.md#x", curator, page)).toBe(`https://github.com/${curator.repo}/blob/${curator.commit}/DESIGN.md#x`);
    expect(resolveLink("../../argus-mask/docs/x.md", curator, page)).toBe("https://github.com/smk762/argus-mask/blob/dev/docs/x.md");
    expect(resolveLink("#local", curator, page)).toBe("#local");
    expect(resolveLink("https://example.org/a", curator, page)).toBe("https://example.org/a");
  });

  it("drops badges and their empty links", async () => {
    const [{ unified }, { default: remarkParse }] = await Promise.all([import("unified"), import("remark-parse")]);
    const doc = packageDoc(curator, page);
    const processor = unified().use(remarkParse).use(doc.plugin);
    const tree = await processor.run(processor.parse("# T\n\n[![CI](https://img.shields.io/x.svg)](https://ci) text\n"));
    expect(JSON.stringify(tree)).not.toMatch(/shields|"type":"link"/);
  });

  it("does not throw on a malformed escape, and decodes a root-relative path like a relative one", () => {
    expect(resolveLink("100%-coverage.md", curator, page)).toBe(
      `https://github.com/${curator.repo}/blob/${curator.commit}/docs/100%-coverage.md`,
    );
    expect(resolveLink("https://github.com/smk762/argus-lens/blob/dev/docs/100%-x.md", curator, page)).toBe(
      "https://github.com/smk762/argus-lens/blob/dev/docs/100%-x.md",
    );
    expect(resolveImage("img/100%-x.png", curator, page)).toBeNull();
    expect(resolveLink("/docs/nudity%2Emd#x", curator, page)).toBe("/packages/curator/nudity#x");
    expect(resolveLink("/docs/nudity.md#x", curator, page)).toBe("/packages/curator/nudity#x");
  });

  it("never resolves an image outside the package's repo, raw.githubusercontent.com or relative", () => {
    const raw = `https://raw.githubusercontent.com/${curator.repo}/main/`;
    expect(repoImagePath(curator, "docs/nudity.md", `${raw}docs/img/a.png`)).toBe("docs/img/a.png");
    expect(repoImagePath(curator, "docs/nudity.md", "img/a.png")).toBe("docs/img/a.png");
    for (const src of [`${raw}../../x.png`, `${raw}%2e%2e/%2e%2e/x.png`, `${raw}..`, `${raw}.`, `${raw}docs/..`]) {
      expect(repoImagePath(curator, "docs/nudity.md", src), src).toBeNull();
    }
    expect(repoImagePath(curator, "README.md", "..")).toBeNull();
    expect(repoImagePath(curator, "README.md", ".")).toBeNull();
    expect(repoImagePath(curator, "docs/nudity.md", "../../x.png")).toBeNull();
    expect(repoImagePath(curator, "docs/nudity.md", "%2e%2e/%2e%2e/x.png")).toBeNull();
  });

  // Audit pack-argus-handbook-64d21c599b: an image is kept out of the same paths a page is.
  it("never resolves an image under an agent, planning or notebook path", () => {
    const raw = `https://raw.githubusercontent.com/${curator.repo}/main/`;
    for (const src of ["../.claude/x.png", "../.github/x.png", "../notebooks/fig.png", "notebook-assets/a.png", "../CLAUDE/x.png", "../TODO.png", `${raw}.claude/x.png`, `${raw}docs/notebooks/a.png`]) {
      expect(repoImagePath(curator, "docs/nudity.md", src), src).toBeNull();
    }
    expect(repoImagePath(curator, "docs/nudity.md", "img/todo-list.png")).toBe("docs/img/todo-list.png");
  });

  const transform = async (pkg: PackageDocs, docPage: PackageDocPage, markdown: string) => {
    const [{ unified }, { default: remarkParse }] = await Promise.all([import("unified"), import("remark-parse")]);
    const doc = packageDoc(pkg, docPage);
    const processor = unified().use(remarkParse).use(doc.plugin);
    return JSON.stringify(await processor.run(processor.parse(markdown)));
  };

  it("drops a reference-style badge and its now empty link reference", async () => {
    const tree = await transform(
      curator,
      page,
      "# T\n\n[![CI][ci-badge]][ci] text\n\n[ci-badge]: https://img.shields.io/x.svg\n[ci]: https://ci.example.org\n",
    );
    expect(tree).not.toMatch(/"type":"imageReference"|"type":"linkReference"/);
    expect(tree).toContain("text");
  });

  it("loads a reference-style repo image from the vendored copy, not a GitHub blob page", async () => {
    const atlas = packageDocs("atlas")!;
    const readme = atlas.pages.find((candidate) => candidate.slug === "")!;
    const vendored = Object.keys(atlas.files).find((path) => path.startsWith("public/package-docs/atlas/"))!;
    const repoPath = vendored.slice("public/package-docs/atlas/".length);
    const src = posix.relative(posix.dirname(readme.file), repoPath);
    const tree = await transform(atlas, readme, `# T\n\n![shot][s]\n\n[s]: ${src}\n`);
    expect(tree).toContain('"type":"imageReference"');
    expect(tree).toContain(`"url":"/package-docs/atlas/${repoPath}"`);
    expect(tree).not.toContain("github.com");
  });

  it("still resolves a definition shared by a link and an image as a link", async () => {
    const tree = await transform(curator, page, "# T\n\n[go][d] ![x][d]\n\n[d]: policy-check.md\n");
    expect(tree).toContain('"url":"/packages/curator/policy-check"');
    expect(tree).not.toMatch(/"type":"imageReference"/);
  });
});

describe("the imported pages' markdown elements", () => {
  const render = (markdown: string) =>
    renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm], skipHtml: true, components: COMPONENTS }, markdown));

  it("keep the footnote ids, so a reference and its back-link each land", () => {
    const markup = render("A claim.[^1]\n\n[^1]: The source.\n");
    const ids = new Set([...markup.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    const hrefs = [...markup.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs.length).toBeGreaterThanOrEqual(2);
    for (const href of hrefs) expect(ids, `#${href}`).toContain(href);
  });

  it("keep an ordered list's start number", () => {
    expect(render("1. one\n\n```\ncode\n```\n\n3. three\n")).toMatch(/<ol start="3"/);
  });
});

describe("a before/after image group", () => {
  const atlas = packageDocs("atlas")!;
  const readme = atlas.pages.find((page) => page.slug === "")!;
  const img = (name: string) => `https://raw.githubusercontent.com/${atlas.repo}/main/docs/img/${name}`;
  const render = (markdown: string) => {
    const { plugin } = packageDoc(atlas, readme);
    return renderToStaticMarkup(
      createElement(ReactMarkdown, { remarkPlugins: [remarkGfm, plugin], skipHtml: true, components: COMPONENTS }, markdown),
    );
  };

  it("becomes one slider across GitHub's <details>, the variant listed first on top", () => {
    const markup = render(
      [
        `![Styles: seven prompts](${img("garda-1-styles.jpg")})`,
        "<details>\n<summary>More</summary>",
        `![Before: the hillshade](${img("garda-1-checkpoints.jpg")})\n![Denoise: three strengths](${img("garda-1-denoise.jpg")})`,
        "</details>",
        "After it.",
      ].join("\n\n"),
    );
    expect(markup.match(/<figure/g)).toHaveLength(1);
    expect(markup.match(/type="range"/g)).toHaveLength(2); // the page's slider and the enlarged one
    expect(markup).toMatch(/aria-pressed="true"[^>]*>(?:(?!<\/button>).)*Styles/);
    expect(markup).toContain(">Denoise<");
    expect(markup).toContain("After it.");
    expect(markup).not.toMatch(/\sstyle="/);
  });

  it("needs exactly one Before image and one other", () => {
    expect(render(`![Before: alone](${img("garda-1-styles.jpg")})`)).not.toContain("<figure");
    expect(render(`![One](${img("garda-1-styles.jpg")})\n![Two](${img("garda-1-denoise.jpg")})`)).not.toContain("<figure");
    const two = render(`![Before: a](${img("garda-1-styles.jpg")})\n![Before: b](${img("garda-1-denoise.jpg")})`);
    expect(two).not.toContain("<figure");
    expect(two.match(/<img/g)).toHaveLength(2);
  });
});

describe("the package pages' metadata", () => {
  it("names the route each page is served at", async () => {
    for (const pkg of PACKAGE_DOCS) {
      const meta = await packageMetadata({ params: Promise.resolve({ pkg: pkg.short }) });
      expect(meta.alternates?.canonical).toBe(`${packageHref(pkg.short)}/`);
      for (const page of subPages(pkg)) {
        const sub = await subPageMetadata({ params: Promise.resolve({ pkg: pkg.short, slug: page.slug.split("/") }) });
        expect(sub.alternates?.canonical).toBe(`${packageHref(pkg.short, page.slug)}/`);
        expect(rendered.has(packageHref(pkg.short, page.slug))).toBe(true);
      }
    }
  });
});

describe("the docs nav", () => {
  it("has one Packages entry per package, with its pages as children", () => {
    const hrefs = DOCS_PAGES.map((page) => page.href);
    for (const pkg of PACKAGE_DOCS) {
      expect(hrefs).toContain(packageHref(pkg.short));
      for (const page of subPages(pkg)) expect(hrefs).toContain(packageHref(pkg.short, page.slug));
    }
  });

  it("pages through a package and crumbs back to it", () => {
    const lens = packageDocs("lens")!;
    const [first, second] = subPages(lens);
    const { current, prev, next } = docsPager(`${packageHref("lens", first.slug)}/`);
    expect(current?.section).toBe("Packages");
    expect(current?.parent?.href).toBe(packageHref("lens"));
    expect(prev?.href).toBe(packageHref("lens"));
    expect(next?.href).toBe(packageHref("lens", second.slug));
  });
});

describe("releaseOf", () => {
  // dev: a1 <- a2 <- a3 (HEAD). v0.2.0 is a merge on main whose second parent is a2.
  const history = new Set(["a1", "a2", "a3"]);
  const isAncestor = (c: string) => history.has(c);

  it("counts a release tagged on a merge into main by its second parent", () => {
    const tags = [
      { tag: "v0.2.0", commit: "m1", released: ["m1", "a2"] },
      { tag: "v0.1.1", commit: "a1", released: ["a1"] },
    ];
    expect(releaseOf(tags, isAncestor)).toEqual({ tag: "v0.2.0", base: "a2" });
  });

  it("falls back to an older tag in dev's own history", () => {
    const tags = [
      { tag: "v0.3.0", commit: "m9", released: ["m9", "z9"] },
      { tag: "v0.1.1", commit: "a1", released: ["a1"] },
    ];
    expect(releaseOf(tags, isAncestor)).toEqual({ tag: "v0.1.1", base: "a1" });
  });

  it("returns null with no release behind the commit", () => {
    expect(releaseOf([{ tag: "v9.0.0", commit: "x", released: ["x"] }], isAncestor)).toBeNull();
  });
});

describe("versionFrom", () => {
  it("is the tag itself at distance 0, else the next patch's dev release", () => {
    expect(versionFrom("v0.2.0", 0, "abc1234")).toBe("0.2.0");
    expect(versionFrom("v0.2.0", 25, "44e7e6b00")).toBe("0.2.1.dev25+g44e7e6b00");
  });
});

// Audit pack-argus-handbook-a166b06e2c: quoted front-matter values containing ` #` must not be truncated as comments.
describe("frontMatter", () => {
  it("keeps ' #' inside quoted scalars and flow lists while stripping trailing comments", () => {
    const md = [
      "---",
      'title: "ADR #42: Keep hash" # trailing comment',
      "note: 'see #7 for details' # another comment",
      'tags: ["issue #1", "issue #2"] # list comment',
      "status: accepted # bare comment",
      "---",
      "Body text.",
    ].join("\n");
    const { data, body } = frontMatter(md);
    expect(data).toEqual({
      title: "ADR #42: Keep hash",
      note: "see #7 for details",
      tags: ["issue #1", "issue #2"],
      status: "accepted",
    });
    expect(body).toBe("Body text.");
  });
});

// Audit pack-argus-handbook-efdf71cda2: image syntax inside fenced code blocks or inline code spans is not a real image.
describe("repoImages", () => {
  const pkg = { package: "argus-demo", repo: "smk762/argus-demo", short: "demo", docs: ["README.md"] };

  it("ignores image syntax inside backtick/tilde code fences and inline code spans", () => {
    const md = [
      "Real before: ![real](docs/real.png)",
      "",
      "```markdown",
      "![in-fence](docs/example-fence.png)",
      "```",
      "",
      "~~~md",
      "![in-tilde](docs/example-tilde.png)",
      "~~~",
      "",
      "Inline example: `![in-span](docs/example-span.png)` and ``![in-double](docs/example-double.png)``",
      "",
      "Real after: ![after](docs/after.png)",
    ].join("\n");
    expect(repoImages(pkg, "README.md", md)).toEqual(["docs/real.png", "docs/after.png"]);
  });

  it("still extracts a real image on the same line after an inline code span containing backticks", () => {
    const md = "```js\nconst x = 1;\n```\nUse `foo` before ![ok](docs/ok.png).";
    expect(repoImages(pkg, "README.md", md)).toEqual(["docs/ok.png"]);
  });

  // Audit pack-argus-handbook-15a3c2dee6: the renderer shows each of these, so the import has to fetch each.
  it("finds an image however it is written", () => {
    for (const md of [
      "![x](docs/a.png 'single')",
      "![x](docs/a.png (parens))",
      "![an [inner] alt](docs/a.png)",
      "![x](<docs/a.png>)",
      "![x][fig]\n\n[fig]: docs/a.png",
      "![fig][]\n\n[fig]: docs/a.png 'title'",
      "![fig]\n\n[fig]: docs/a.png\n[fig]: docs/unused.png",
      "| a |\n|---|\n| ![x](docs/a.png) |",
    ]) {
      expect(repoImages(pkg, "README.md", md), md).toEqual(["docs/a.png"]);
    }
    expect(repoImages(pkg, "README.md", "[a link][fig]\n\n[fig]: docs/a.png")).toEqual([]);
  });
});
