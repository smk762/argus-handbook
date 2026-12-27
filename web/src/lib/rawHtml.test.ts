// Hand-written code adds no raw HTML and no inline script. scripts/csp.mjs hashes whatever inline script a page ships
// with, so the CSP would let a new one run: it has to be caught in the source. ESLint (react/no-danger,
// no-restricted-imports) covers .ts and .tsx; it does not lint .mdx, and plugins are named there as strings.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const WEB = join(__dirname, "..", "..");
const SRC = join(WEB, "src");

const read = (path: string) => readFileSync(path, "utf8");

/** Hand-written source under src/, by extension. Imported docs are packageDocs.test.ts's; tests may name what they forbid. */
function sources(ext: RegExp): string[] {
  return readdirSync(SRC, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && ext.test(entry.name) && !/\.test\.tsx?$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => !relative(SRC, path).split(sep).join("/").startsWith("content/packages/"));
}

/** `<script>` and next/script's `<Script>` elements without a src, in TSX. Parsed, so a comment or a string does not count. */
function inlineScriptsInTsx(text: string): string[] {
  const file = ts.createSourceFile("source.tsx", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && /^script$/i.test(node.tagName.getText())) {
      const src = node.attributes.properties.some((attr) => ts.isJsxAttribute(attr) && attr.name.getText() === "src");
      if (!src) found.push(node.getText());
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** The same in MDX, outside code blocks and code spans. */
const mdxMarkup = (text: string) => text.replace(/^( *)(`{3,}|~{3,})[\s\S]*?^ *\2.*$/gm, "").replace(/(`+)[^`]+\1/g, "");
const inlineScriptsInMdx = (text: string) => mdxMarkup(text).match(/<script\b(?![^>]*\ssrc\s*=)[^>]*>/gi) ?? [];

describe("raw HTML and inline scripts in hand-written code", () => {
  it("adds no <script> without a src", () => {
    const tsx = sources(/\.tsx$/);
    const mdx = sources(/\.mdx$/);
    expect(tsx.length).toBeGreaterThan(0);
    expect(mdx.length).toBeGreaterThan(0);
    for (const path of tsx) expect(inlineScriptsInTsx(read(path)), relative(WEB, path)).toEqual([]);
    for (const path of mdx) expect(inlineScriptsInMdx(read(path)), relative(WEB, path)).toEqual([]);
  });

  it("uses no dangerouslySetInnerHTML in MDX, which ESLint does not lint", () => {
    for (const path of sources(/\.mdx$/)) expect(mdxMarkup(read(path)), relative(WEB, path)).not.toContain("dangerouslySetInnerHTML");
  });

  it("names rehype-raw as a module nowhere: not in the source, next.config.ts or package.json", () => {
    const files = [...sources(/\.(tsx?|mdx)$/), join(WEB, "next.config.ts"), join(WEB, "package.json")];
    for (const path of files) expect(read(path), relative(WEB, path)).not.toMatch(/["'`]rehype-raw["'`]/);
  });

  it("tells an inline script from an external one, a comment and a code sample", () => {
    expect(inlineScriptsInTsx("const a = <script>{`x`}</script>;")).toHaveLength(1);
    expect(inlineScriptsInTsx('const a = <Script id="x" />;')).toHaveLength(1);
    expect(inlineScriptsInTsx('const a = <p>{/* <script> */}<script src="/a.js" /></p>;')).toEqual([]);
    expect(inlineScriptsInMdx("text\n\n<script>{`x`}</script>\n")).toHaveLength(1);
    expect(inlineScriptsInMdx('<script src="/a.js" />\n\nA `<script>` tag:\n\n```html\n<script>x</script>\n```\n')).toEqual([]);
  });
});
