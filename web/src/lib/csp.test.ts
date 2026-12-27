// The policy scripts/csp.mjs writes into every page, and the headers it writes to out/_headers.
import { describe, expect, it } from "vitest";

import { HEADERS, policy, withCsp } from "../../scripts/csp.mjs";

/** Every source in a policy that is not a quoted keyword or hash, per directive that has one. */
function origins(csp: string): Record<string, string[]> {
  const entries = csp.split(";").map((directive) => {
    const [name, ...values] = directive.trim().split(/\s+/);
    return [name, values.filter((value) => !/^'[^']+'$/.test(value))] as const;
  });
  return Object.fromEntries(entries.filter(([, values]) => values.length > 0));
}

const ALLOWED = {
  // The Cloudflare Web Analytics script, ADR-0006.
  "script-src": ["https://static.cloudflareinsights.com"],
  "img-src": ["data:", "blob:"],
};

describe("the Content-Security-Policy", () => {
  it("allows one third-party origin, the analytics script, and only in script-src", () => {
    expect(origins(policy([], []))).toEqual(ALLOWED);
    expect(origins(policy(["'sha256-a'"], ["'sha256-b'"]))).toEqual(ALLOWED);
  });

  it("is what a page gets, with a hash for its inline script and never 'unsafe-inline' for scripts", () => {
    const html = withCsp('<html><head><meta charset="utf-8"/></head><body><script>x</script></body></html>');
    const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)![1];
    expect(origins(csp)).toEqual(ALLOWED);
    expect(csp).toMatch(/script-src 'self' [^;]*'sha256-/);
    expect(csp).not.toMatch(/script-src [^;]*'unsafe-/);
  });

  it("names no origin in the headers", () => {
    expect(HEADERS).not.toMatch(/https?:|\/\/|\*\./);
    const csp = /Content-Security-Policy: (.*)/.exec(HEADERS)![1];
    expect(origins(csp)).toEqual({});
  });
});
