import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // No raw HTML: the CSP hashes any inline script a page ships with, so it would not stop one.
  // MDX is not linted; src/lib/rawHtml.test.ts covers it, and inline <script>s.
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    rules: {
      "react/no-danger": ["error", { customComponentNames: ["*"] }],
      "no-restricted-imports": ["error", { paths: [{ name: "rehype-raw", message: "Raw HTML is never rendered (ADR-0006)." }] }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The Dragonhound shared layer, vendored verbatim; fixes go upstream to
    // dragonhound-site/shared. Its served copy, public/dh-theme.js, lints clean
    // since dh-shared 1.2.0, so it is linted like the rest.
    "vendor/**",
  ]),
]);

export default eslintConfig;
