/**
 * The Packages section (/packages, from argus-studio#170): which package docs are
 * imported, at which `dev` commit, and where each one lives on this site. It
 * reads the sync record (`schema/docs.json`, written by `npm run docs:pull`),
 * so the routes, the nav and the record cannot disagree.
 *
 * Client-safe: no file reads here (those are in packageDocsRender.ts, on the
 * server), so the docs nav, breadcrumb and pager can use it too.
 */
import record from "../../schema/docs.json";

/** A numbered ADR's front matter, as the record keeps it (scripts/package-docs-lib.mjs, adrOf). */
export interface AdrMeta {
  number: number;
  /** `proposed`, `accepted`, `superseded` or `deprecated`. */
  status: string;
  /** When the decision was made (ISO). */
  date: string;
  /** ADR numbers. */
  supersedes: number[];
  supersededBy: number[];
}

export interface PackageDocPage {
  /** The path in the package's repo. */
  file: string;
  /** The route under /packages/<short>: "" for the README, `adr` for the ADR index, `adr/<name>` for an ADR. */
  slug: string;
  title: string;
  /** Set on a numbered ADR (`docs/adr/NNNN-*.md`) only. */
  adr?: AdrMeta;
}

export interface PackageDocs {
  /** The route segment: "lens", "curator", ... */
  short: string;
  /** The PyPI and repo name: "argus-lens". */
  package: string;
  /** owner/name on GitHub. */
  repo: string;
  branch: string;
  commit: string;
  version: string;
  pages: PackageDocPage[];
  /** Allowlisted files held back because they fail the opsec gate at this commit. */
  held: string[];
  /** Every imported file (docs and vendored images), by path under frontend/, with its sha256. */
  files: Record<string, string>;
}

type RecordEntry = Omit<PackageDocs, "short">;

export const PACKAGE_DOCS: PackageDocs[] = Object.entries(
  (record as unknown as { packages: Record<string, RecordEntry> }).packages,
).map(([short, entry]) => ({ short, ...entry }));

export const packageDocs = (short: string): PackageDocs | undefined => PACKAGE_DOCS.find((pkg) => pkg.short === short);

/** The package's README page, or a sub-page by slug, with an optional `#anchor`. */
export const packageHref = (short: string, slug = "", anchor?: string): string =>
  `/packages/${short}${slug ? `/${slug}` : ""}${anchor ? `#${anchor}` : ""}`;

/** Every page but the README's: listed on the package page, not in the sidebar. */
export const subPages = (pkg: PackageDocs): PackageDocPage[] => pkg.pages.filter((page) => page.slug !== "");

/** The package's ADR index (`docs/adr/README.md`), when it has ADRs. */
export const adrIndex = (pkg: PackageDocs): PackageDocPage | undefined => pkg.pages.find((page) => page.slug === "adr");

/** The package's numbered ADRs, by number. */
export const adrRecords = (pkg: PackageDocs): (PackageDocPage & { adr: AdrMeta })[] =>
  pkg.pages.filter((page): page is PackageDocPage & { adr: AdrMeta } => page.adr !== undefined);

/** "0003", as the ADR's file name and the index write its number. */
export const adrNumberText = (number: number): string => String(number).padStart(4, "0");

/** "ADR-0003". */
export const adrLabel = (number: number): string => `ADR-${adrNumberText(number)}`;

/** An ADR's title without its "0003. " number, which the index and the header show on their own. */
export const adrTitle = (title: string): string => title.replace(/^\d{4}\.\s*/, "");

export const shortSha = (commit: string): string => commit.slice(0, 7);

/** Off-site links for a package, pinned to the recorded commit. */
export function packageLinks(pkg: Pick<PackageDocs, "repo" | "commit" | "package">) {
  return {
    source: `https://github.com/${pkg.repo}/tree/${pkg.commit}`,
    blob: (path: string) => `https://github.com/${pkg.repo}/blob/${pkg.commit}/${path}`,
    changelog: `https://github.com/${pkg.repo}/blob/${pkg.commit}/CHANGELOG.md`,
    pypi: `https://pypi.org/project/${pkg.package}/`,
  };
}

/** The imported page a repo file is, by package repo name ("argus-lens") and path, for on-site links. */
export function importedPage(repoName: string, path: string): { pkg: PackageDocs; page: PackageDocPage } | null {
  const pkg = PACKAGE_DOCS.find((candidate) => candidate.repo.split("/")[1] === repoName);
  const page = pkg?.pages.find((candidate) => candidate.file === path);
  return pkg && page ? { pkg, page } : null;
}
