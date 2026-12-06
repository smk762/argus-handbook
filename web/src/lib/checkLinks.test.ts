import { describe, expect, it } from "vitest";

import { urlsIn } from "../../scripts/check-links.mjs";

describe("the external link checker's URL extraction", () => {
  it("keeps balanced parentheses in a URL", () => {
    expect(urlsIn("see https://en.wikipedia.org/wiki/Foo_(bar) for more")).toEqual(["https://en.wikipedia.org/wiki/Foo_(bar)"]);
    expect(urlsIn("[Foo](https://en.wikipedia.org/wiki/Foo_(bar))")).toEqual(["https://en.wikipedia.org/wiki/Foo_(bar)"]);
    expect(urlsIn("(as https://en.wikipedia.org/wiki/Foo_(bar) says).")).toEqual(["https://en.wikipedia.org/wiki/Foo_(bar)"]);
  });

  it("ends a markdown link, a sentence or an attribute where the URL does", () => {
    expect(urlsIn("[docs](https://docs.example.org/a), then https://example.net/b. And href=\"https://example.com/c\"")).toEqual([
      "https://docs.example.org/a",
      "https://example.net/b",
      "https://example.com/c",
    ]);
    expect(urlsIn("(https://example.org/x)")).toEqual(["https://example.org/x"]);
  });

  // Audit pack-argus-handbook-98dc1a0b6b: emphasis, a strike, a JSX brace or an escape after a URL is not part of it.
  it("ends a URL before markdown emphasis, a JSX brace or an escape", () => {
    expect(urlsIn("**https://example.org/a** _https://example.org/b_ ~~https://example.org/c~~ {https://example.org/d}")).toEqual([
      "https://example.org/a",
      "https://example.org/b",
      "https://example.org/c",
      "https://example.org/d",
    ]);
    expect(urlsIn("*https://example.org/e*, and https://example.org/f\\")).toEqual(["https://example.org/e", "https://example.org/f"]);
    expect(urlsIn("https://example.org/snake_case/path")).toEqual(["https://example.org/snake_case/path"]);
  });

  it("skips template literals and example hosts", () => {
    expect(urlsIn("http://localhost:8188 http://nudenet:8080 https://example.org/${id}")).toEqual([]);
  });
});
