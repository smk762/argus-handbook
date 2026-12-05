import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { servedPath } from "../../scripts/served-path.mjs";

// Audit pack-argus-handbook-917cfd0f47: check-overflow's static server serves only files inside out/.
describe("the overflow check's static server", () => {
  const root = join("/", "repo", "web", "out");

  it("serves paths inside the export, decoded and without the query", () => {
    expect(servedPath(root, "/")).toBe(root + "/");
    expect(servedPath(root, "/setup/?x=1")).toBe(join(root, "setup") + "/");
    expect(servedPath(root, "/a%20b.png")).toBe(join(root, "a b.png"));
    expect(servedPath(root, "/a/../b.css")).toBe(join(root, "b.css"));
  });

  it("refuses a sibling directory that shares the export's name as a prefix, or anything above it", () => {
    expect(servedPath(root, "/../out-old/secret.txt")).toBeNull();
    expect(servedPath(root, "/%2e%2e/out-old/secret.txt")).toBeNull();
    expect(servedPath(root, "/../../etc/passwd")).toBeNull();
    expect(servedPath(root, "/..")).toBeNull();
    expect(servedPath(root, "/%E0%A4%A")).toBeNull();
  });
});
