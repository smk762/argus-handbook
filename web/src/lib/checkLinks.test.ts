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

  it("skips template literals and example hosts", () => {
    expect(urlsIn("http://localhost:8188 http://nudenet:8080 https://example.org/${id}")).toEqual([]);
  });
});
