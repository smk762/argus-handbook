/**
 * A package's imported doc (src/content/packages/<short>/, see
 * scripts/package-docs.mjs) turned into a page at build time (the static export prerenders it).
 * Nothing is fetched at runtime and nothing is injected as HTML: the markdown
 * becomes React elements (react-markdown, no rehype-raw), so the page needs no
 * CSP source it does not already have. Ported from argus-cull's src/lib/docs.ts.
 *
 * The transforms, in one remark pass:
 * - the first `#` title goes (the page shows it in its own header); a later `#` renders as a section;
 * - every heading gets GitHub's id, counted over the whole file, so a deep link means what it means on GitHub;
 * - a link to an imported doc (this package's or a sibling's) stays on this site; any other file in the
 *   package's repo goes to GitHub at the recorded commit, and `../<sibling>/...` to that sibling's `dev`;
 * - an image from the package's own repo loads from the vendored copy under /package-docs/<short>/;
 *   any other remote image (badges) is dropped, so `img-src` needs nothing new. A reference-style
 *   image (`![CI][badge]` with `[badge]: <url>`) goes the same way: its definition is resolved as an image.
 * - on an ADR index (`docs/adr/README.md`), a table listing the package's ADRs is replaced by one built from the
 *   record, so each status and date is the ADR's own front matter, not a copy that can fall behind.
 * A leading front matter block (an ADR's) is not rendered: the header shows what matters of it.
 * Raw HTML is skipped by the renderer.
 */
import { readFileSync } from "node:fs";
import { join, posix } from "node:path";

import type { Definition, Heading, Image, Link, Nodes, PhrasingContent, Root, Table, TableCell } from "mdast";

import { frontMatter, PACKAGES, repoImagePath, safeDecodeURI } from "../../scripts/package-docs-lib.mjs";
import {
  adrNumberText,
  adrRecords,
  adrTitle,
  importedPage,
  packageHref,
  packageLinks,
  type PackageDocPage,
  type PackageDocs,
} from "./packageDocs";

/** Where the imported files sit, relative to web/ (the build's working directory). */
export const PACKAGE_CONTENT = join("src", "content", "packages");

/** Whether the package is published on PyPI (the registry's `pypi: false` says it isn't). */
export const onPyPI = (pkg: Pick<PackageDocs, "short">): boolean =>
  PACKAGES.find((entry) => entry.short === pkg.short)?.pypi !== false;

/** The doc as it renders: the imported file without its front matter. */
export function readPackageDoc(pkg: PackageDocs, page: PackageDocPage): string {
  return frontMatter(readFileSync(join(process.cwd(), PACKAGE_CONTENT, pkg.short, page.file), "utf8")).body;
}

/** The classes for an ADR status badge: accepted in green, proposed in amber, superseded and deprecated muted. */
export function adrStatusClass(status: string): string {
  const tint =
    status === "accepted"
      ? "bg-accent-green/15 text-accent-green-ink"
      : status === "proposed"
        ? "bg-accent-amber/15 text-accent-amber-ink"
        : "bg-surface text-muted";
  return `inline-block rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${tint}`;
}

/** The package's ADRs as a GFM table (ADR, title, status, date), every value from the record. */
export function adrTable(pkg: PackageDocs): Table {
  const cell = (...children: PhrasingContent[]): TableCell => ({ type: "tableCell", children });
  const text = (value: string): PhrasingContent => ({ type: "text", value });
  return {
    type: "table",
    align: [null, null, null, null],
    children: [
      { type: "tableRow", children: ["ADR", "Title", "Status", "Date"].map((label) => cell(text(label))) },
      ...adrRecords(pkg).map(({ adr, slug, title }) => ({
        type: "tableRow" as const,
        children: [
          cell({ type: "link", url: packageHref(pkg.short, slug), children: [text(adrNumberText(adr.number))] }),
          cell(text(adrTitle(title))),
          cell({
            type: "text",
            value: adr.status || "not recorded",
            data: { hName: "span", hProperties: { className: adrStatusClass(adr.status) } },
          } as PhrasingContent),
          cell({
            type: "text",
            value: adr.date || "not recorded",
            data: { hName: "span", hProperties: { className: "whitespace-nowrap" } },
          } as PhrasingContent),
        ],
      })),
    ],
  };
}

const textOf = (node: Nodes): string =>
  "value" in node && typeof node.value === "string"
    ? node.value
    : "children" in node
      ? (node.children as Nodes[]).map(textOf).join("")
      : "";

/** GitHub's heading ids (github-slugger): lower case, punctuation dropped, spaces to hyphens, repeats numbered. */
export function slugger() {
  const seen = new Map<string, number>();
  return (text: string): string => {
    const base = text
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
      .replace(/ /g, "-");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  };
}

export interface DocHeading {
  depth: number;
  text: string;
  id: string;
}

const isRemote = (url: string) => /^[a-z][a-z0-9+.-]*:|^\/\//i.test(url);
const withAnchor = (url: string, anchor?: string) => `${url}${anchor ? `#${anchor}` : ""}`;
const GITHUB_FILE = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:blob|tree)\/(?:main|dev)\/([^?#]+)(?:#(.*))?$/;

/** Every link resolved: on this site when it is an imported doc, else GitHub (the recorded commit for this repo, `dev` for a sibling). */
export function resolveLink(url: string, pkg: PackageDocs, page: PackageDocPage): string {
  if (url.startsWith("#")) return url;
  const owner = pkg.repo.split("/")[0];
  if (isRemote(url)) {
    // A GitHub link to an imported doc at main or dev reads the same page here.
    const found = GITHUB_FILE.exec(url);
    if (found && found[1] === owner) {
      const hit = importedPage(found[2], posix.normalize(safeDecodeURI(found[3])));
      if (hit) return packageHref(hit.pkg.short, hit.page.slug, found[4]);
    }
    return url;
  }
  const [raw, anchor] = url.split("#", 2);
  const path = safeDecodeURI(raw);
  // GitHub reads a leading `/` as the repo's root.
  const target = posix.normalize(path.startsWith("/") ? path.slice(1) : posix.join(posix.dirname(page.file), path));
  if (target.startsWith("../")) {
    // A sibling repo in the suite's checkout layout: `../argus-lens/README.md`.
    const [repo, ...rest] = target.slice(3).split("/");
    const hit = importedPage(repo, rest.join("/"));
    if (hit) return packageHref(hit.pkg.short, hit.page.slug, anchor);
    return withAnchor(`https://github.com/${owner}/${repo}/blob/dev/${rest.join("/")}`, anchor);
  }
  const own = pkg.pages.find((candidate) => candidate.file === target);
  if (own) return packageHref(pkg.short, own.slug, anchor);
  return withAnchor(packageLinks(pkg).blob(target === "." ? "" : target), anchor);
}

/** The vendored copy of an image from the package's own repo, or null to drop it. */
export function resolveImage(src: string, pkg: PackageDocs, page: PackageDocPage): string | null {
  const path: string | null = repoImagePath(pkg, page.file, src);
  if (!path) return null;
  const vendored = `public/package-docs/${pkg.short}/${path}`;
  return vendored in pkg.files ? `/package-docs/${pkg.short}/${path}` : null;
}

function walk(node: Nodes, visit: (node: Nodes, parent: Nodes | null) => void, parent: Nodes | null = null) {
  visit(node, parent);
  if ("children" in node) for (const child of [...(node.children as Nodes[])]) walk(child, visit, node);
}

const remove = (node: Nodes, parent: Nodes) => {
  const siblings = (parent as { children: Nodes[] }).children;
  siblings.splice(siblings.indexOf(node), 1);
};

/** The images of a paragraph that holds nothing else (whitespace and line breaks aside), else null. */
function imagesOnly(node: Nodes): Image[] | null {
  if (node.type !== "paragraph") return null;
  const images: Image[] = [];
  for (const child of node.children) {
    if (child.type === "image") images.push(child);
    else if (child.type === "break" || (child.type === "text" && child.value.trim() === "")) continue;
    else return null;
  }
  return images.length > 0 ? images : null;
}

/** A compare figure's image: the alt text up to its first colon is the label, the rest the caption. */
export interface CompareImage {
  src: string;
  label: string;
  caption: string;
}

export const BEFORE = /^before\s*:/i;

export function compareImage(image: { url: string; alt?: string | null }): CompareImage {
  const alt = image.alt ?? "";
  const colon = alt.indexOf(":");
  return colon < 0
    ? { src: image.url, label: alt.trim(), caption: "" }
    : { src: image.url, label: alt.slice(0, colon).trim(), caption: alt.slice(colon + 1).trim() };
}

/**
 * A before/after group: a run of image-only paragraphs (raw HTML between them, such as GitHub's
 * `<details>`, is passed over: the renderer skips it anyway) holding exactly one image whose alt
 * starts `Before:` and at least one other. The run becomes one `compare` element, rendered as a
 * slider between the before image and the chosen variant (the first one listed, until a thumbnail
 * picks another). Any other image stays as it is, so GitHub and this site read the same file.
 */
function compareGroups(tree: Root) {
  const children = tree.children as Nodes[];
  for (let start = 0; start < children.length; start++) {
    if (!imagesOnly(children[start])) continue;
    const run: number[] = [];
    let end = start;
    for (; end < children.length; end++) {
      if (imagesOnly(children[end])) run.push(end);
      else if (children[end].type !== "html") break;
    }
    // A trailing HTML node (a closing `</details>`) stays where it is.
    const last = run[run.length - 1];
    const images = run.flatMap((i) => imagesOnly(children[i])!);
    const before = images.filter((image) => BEFORE.test(image.alt ?? ""));
    if (before.length === 1 && images.length > 1) {
      const after = images.filter((image) => image !== before[0]);
      const node = {
        type: "compare",
        data: {
          hName: "compare",
          hChildren: [before[0], ...after].map((image) => ({
            type: "element",
            tagName: "img",
            properties: { src: image.url, alt: image.alt ?? "" },
            children: [],
          })),
        },
      };
      children.splice(start, last - start + 1, node as unknown as Nodes);
    }
    start = before.length === 1 && images.length > 1 ? start : last;
  }
}

/** The remark plugin for one page. Collects the headings it kept, for the anchor tests. */
export function packageDoc(pkg: PackageDocs, page: PackageDocPage) {
  const headings: DocHeading[] = [];
  const plugin = () => (tree: Root) => {
    const slug = slugger();
    const ids = new Map<Heading, string>();
    walk(tree, (node) => {
      if (node.type === "heading") ids.set(node, slug(textOf(node)));
    });
    // The title is the first heading when it is a `#` one (a README that opens with an HTML logo has none).
    const first = tree.children.findIndex((node) => node.type === "heading");
    if (first >= 0 && (tree.children[first] as Heading).depth === 1) tree.children.splice(first, 1);

    walk(tree, (node) => {
      if (node.type !== "heading") return;
      const id = ids.get(node)!;
      node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id } };
      headings.push({ depth: node.depth, text: textOf(node), id });
    });

    // A definition only images use (`![CI][badge]`, `[badge]: <url>`) is an image source, not a link.
    const imageOnly = new Map<string, Definition>();
    const linked = new Set<string>();
    walk(tree, (node) => {
      if (node.type === "definition") imageOnly.set(node.identifier, node);
      if (node.type === "linkReference") linked.add(node.identifier);
    });
    for (const id of linked) imageOnly.delete(id);
    const imageSrc = new Map<string, string | null>();
    for (const [id, definition] of imageOnly) {
      const src = resolveImage(definition.url, pkg, page);
      imageSrc.set(id, src);
      if (src) definition.url = src;
    }

    walk(tree, (node, parent) => {
      if (node.type === "link" || (node.type === "definition" && !imageOnly.has(node.identifier))) {
        (node as Link).url = resolveLink(node.url, pkg, page);
      }
      if (node.type === "image" && parent) {
        const image = node as Image;
        const src = resolveImage(image.url, pkg, page);
        if (src) image.url = src;
        else remove(node, parent);
      }
      // Kept only when its definition is a vendored image; a link's definition never resolves to one.
      if (node.type === "imageReference" && parent && !imageSrc.get(node.identifier)) remove(node, parent);
    });
    // A badge's link is empty once its image is gone.
    walk(tree, (node, parent) => {
      if ((node.type === "link" || node.type === "linkReference") && node.children.length === 0 && parent) remove(node, parent);
    });
    compareGroups(tree);

    // The ADR index: its table of ADRs (any table linking one, links resolved above) becomes the record's.
    if (page.slug === "adr") {
      const adrPrefix = `${packageHref(pkg.short, "adr")}/`;
      const listsAdrs = (table: Nodes) => {
        let found = false;
        walk(table, (node) => {
          if (node.type === "link" && node.url.startsWith(adrPrefix)) found = true;
        });
        return found;
      };
      const tables = tree.children.filter((node) => node.type === "table" && listsAdrs(node));
      if (tables.length === 0) tree.children.push(adrTable(pkg));
      else {
        tree.children.splice(tree.children.indexOf(tables[0]), 1, adrTable(pkg));
        for (const extra of tables.slice(1)) remove(extra, tree);
      }
    }
  };
  return { plugin, headings };
}

/** The page's headings, worked out before it renders, for the anchor tests. */
export async function packageDocHeadings(pkg: PackageDocs, page: PackageDocPage, markdown: string = readPackageDoc(pkg, page)): Promise<DocHeading[]> {
  const [{ unified }, { default: remarkParse }, { default: remarkGfm }] = await Promise.all([
    import("unified"),
    import("remark-parse"),
    import("remark-gfm"),
  ]);
  const doc = packageDoc(pkg, page);
  const processor = unified().use(remarkParse).use(remarkGfm).use(doc.plugin);
  await processor.run(processor.parse(markdown));
  return doc.headings;
}
