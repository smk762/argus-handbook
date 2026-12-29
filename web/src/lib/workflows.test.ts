// Checks for the GitHub Actions workflows: the scheduled and deploy ones (docs-links.yml, docs-drift.yml, deploy.yml),
// and the inputs that have to agree between workflows.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const WORKFLOWS = join(__dirname, "..", "..", "..", ".github", "workflows");
const DOCS_LINKS = join(WORKFLOWS, "docs-links.yml");
const DOCS_DRIFT = join(WORKFLOWS, "docs-drift.yml");
const DEPLOY = join(WORKFLOWS, "deploy.yml");

describe.skipIf(!existsSync(DOCS_LINKS) && process.env.GITHUB_ACTIONS !== "true")("docs-links.yml", () => {
  let tmp: string;
  let bin: string;

  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), "handbook-links-wf-"));
    bin = join(tmp, "bin");
    mkdirSync(bin, { recursive: true });
    // Minimal gh stand-in: returns `null` for `.[0].number` on empty list (matching real jq) and empty for `// empty`.
    writeFileSync(
      join(bin, "gh"),
      [
        "#!/bin/sh",
        'if [ "$1" = "issue" ] && [ "$2" = "list" ]; then',
        '  case "$*" in',
        '    *"// empty"*) exit 0 ;;',
        '    *) echo "null"; exit 0 ;;',
        "  esac",
        "fi",
        'printf "%s\\n" "$*" > "$FAKE_GH_LOG"',
      ].join("\n"),
    );
    chmodSync(join(bin, "gh"), 0o755);
  });

  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  const issueStepScript = () => {
    const text = readFileSync(DOCS_LINKS, "utf8");
    return text.split("if: failure() && steps.check.outcome == 'failure'")[1].split("run: |\n")[1].replace(/^ {10}/gm, "");
  };

  // Audit pack-argus-handbook-85f64fcba2: when no tracking issue exists, gh issue create must run (never gh issue comment null).
  it("creates a tracking issue on first failure instead of commenting on null", () => {
    const log = join(tmp, "gh-create.log");
    writeFileSync(join(tmp, "links.txt"), "BROKEN https://example.invalid/404\n");
    const res = spawnSync("sh", ["-e", "-c", issueStepScript()], {
      env: {
        ...process.env,
        PATH: `${bin}${delimiter}${process.env.PATH}`,
        RUNNER_TEMP: tmp,
        FAKE_GH_LOG: log,
        GITHUB_SERVER_URL: "https://github.com",
        GITHUB_REPOSITORY: "smk762/argus-handbook",
        GITHUB_RUN_ID: "123",
      },
      encoding: "utf8",
    });
    expect(res.status, res.stderr).toBe(0);
    const args = readFileSync(log, "utf8");
    expect(args).toContain("issue create");
    expect(args).not.toContain("issue comment null");
  });

  // Audit pack-argus-handbook-5cb9e418ed: when the check fails without BROKEN lines, the issue body falls back to the raw output.
  it("falls back to full output in the issue body when there are no BROKEN lines", () => {
    const log = join(tmp, "gh-fallback.log");
    writeFileSync(join(tmp, "links.txt"), "TypeError: fetch failed\n");
    const res = spawnSync("sh", ["-e", "-c", issueStepScript()], {
      env: {
        ...process.env,
        PATH: `${bin}${delimiter}${process.env.PATH}`,
        RUNNER_TEMP: tmp,
        FAKE_GH_LOG: log,
        GITHUB_SERVER_URL: "https://github.com",
        GITHUB_REPOSITORY: "smk762/argus-handbook",
        GITHUB_RUN_ID: "124",
      },
      encoding: "utf8",
    });
    expect(res.status, res.stderr).toBe(0);
    const args = readFileSync(log, "utf8");
    expect(args).toContain("TypeError: fetch failed");
  });
});

describe.skipIf(!existsSync(DOCS_DRIFT) && process.env.GITHUB_ACTIONS !== "true")("docs-drift.yml", () => {
  // Audit pack-argus-handbook-ddd8c295bc: a failed git ls-remote must fail the compare step rather than report up to date.
  it("fails the compare step when git ls-remote fails", () => {
    const tmp = mkdtempSync(join(tmpdir(), "handbook-drift-wf-"));
    try {
      const bin = join(tmp, "bin");
      mkdirSync(bin, { recursive: true });
      writeFileSync(join(bin, "git"), "#!/bin/sh\nexit 128\n");
      chmodSync(join(bin, "git"), 0o755);
      // Self-contained jq stand-in so the test does not depend on system jq being installed.
      writeFileSync(
        join(bin, "jq"),
        [
          "#!/bin/sh",
          'case "$2" in',
          '  *keys_unsorted*) echo "demo" ;;',
          '  *.repo) echo "smk762/demo" ;;',
          '  *.commit) echo "aaaa" ;;',
          "esac",
        ].join("\n"),
      );
      chmodSync(join(bin, "jq"), 0o755);
      const outFile = join(tmp, "github_output");
      writeFileSync(outFile, "");

      const text = readFileSync(DOCS_DRIFT, "utf8");
      const compareScript = text.split("- id: compare")[1].split("run: |\n")[1].split("\n\n      - ")[0].replace(/^ {10}/gm, "");
      const res = spawnSync("bash", ["-e", "-c", compareScript], {
        cwd: tmp,
        env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, GITHUB_OUTPUT: outFile },
        encoding: "utf8",
      });
      expect(res.status).not.toBe(0);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  // Audit pack-argus-handbook-07bc5635f7: a release tagged on main's merge moves the version, not dev.
  it("counts a package as moved when dev moved or a newer release than the recorded one is out", () => {
    const script = readFileSync(DOCS_DRIFT, "utf8").split("- id: compare")[1].split("run: |\n")[1].split("\n\n      - ")[0].replace(/^ {10}/gm, "");
    const moved = (version: string, newest: string, head = "aaaa") => {
      const tmp = mkdtempSync(join(tmpdir(), "handbook-drift-tag-"));
      try {
        const stub = (name: string, lines: string[]) => {
          writeFileSync(join(tmp, name), ["#!/bin/sh", ...lines].join("\n"));
          chmodSync(join(tmp, name), 0o755);
        };
        const tab = "\\t";
        stub("git", [`case "$*" in *--tags*) printf 'x${tab}refs/tags/${newest}\\nx${tab}refs/tags/v0.0.1\\n' ;; *) printf '${head}${tab}refs/heads/dev\\n' ;; esac`]);
        stub("jq", ['case "$2" in', "  *keys_unsorted*) echo demo ;;", "  *.repo) echo smk762/demo ;;", "  *.commit) echo aaaa ;;", `  *.version) echo "${version}" ;;`, "esac"]);
        const out = join(tmp, "output");
        writeFileSync(out, "");
        const env = { ...process.env, PATH: `${tmp}${delimiter}${process.env.PATH}`, GITHUB_OUTPUT: out };
        const res = spawnSync("bash", ["-e", "-c", script], { cwd: tmp, env, encoding: "utf8" });
        expect(res.status, res.stderr).toBe(0);
        return readFileSync(out, "utf8");
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    };
    expect(moved("0.29.1.dev4+gabc", "v0.29.1")).toBe("moved=demo\n");
    expect(moved("0.29.0", "v0.29.1")).toBe("moved=demo\n");
    for (const [version, newest] of [["0.29.1", "v0.29.1"], ["0.29.2.dev4+gabc", "v0.29.1"], ["0.7.0rc2.dev42+gabc", "v0.7.0rc1"]]) {
      expect(moved(version, newest), `${version} ${newest}`).toBe("moved=\n");
    }
    expect(moved("0.29.1", "v0.29.1", "bbbb")).toBe("moved=demo\n");
  });

  // Audit pack-argus-handbook-b5e966a462: never blindly force-push over human commits on chore/docs-sync.
  it("fetches origin/$BRANCH and guards against overwriting human commits or identical docs", () => {
    const text = readFileSync(DOCS_DRIFT, "utf8");
    expect(text).not.toContain('git push --force origin "$BRANCH"');
    expect(text).toContain('git fetch origin "$BRANCH"');
    expect(text).toContain("--force-with-lease=");
  });

  // Audit pack-argus-handbook-190ea7d425: scope GH_TOKEN to gh steps only and run npm ci --ignore-scripts.
  it("does not expose GH_TOKEN at job level or run npm lifecycle scripts", () => {
    const text = readFileSync(DOCS_DRIFT, "utf8");
    const jobHeader = text.split("    steps:")[0];
    expect(jobHeader).not.toContain("GH_TOKEN:");
    expect(text).toContain("npm ci --ignore-scripts");
  });

  // #105: the PR does not trigger ci.yml, so a synced doc that renames a heading other repos link to has to fail here.
  it("builds the site and checks other repos' links before it opens the PR", () => {
    const check = readFileSync(DOCS_DRIFT, "utf8").split("- id: check\n")[1].split("\n\n      - ")[0];
    const commands = check.split("run: |\n")[1].trim().split(/\n\s*/);
    expect(commands).toEqual(["npm run docs:check", "npm test", "npm run build", "npm run check:inbound"]);
  });

  // Audit packs argus-handbook-2426b1ac91 and -5347394aae: with packages moved, close the blocked issue only once synced.
  it("closes the blocked issue only when the pr step says it synced", () => {
    const text = readFileSync(DOCS_DRIFT, "utf8");
    expect(text).toContain("- if: steps.compare.outputs.moved == '' || steps.pr.outputs.synced == 'true'\n");
  });

  interface PrStep {
    changed: boolean;
    sameBranch: boolean;
    author: string;
    openPr: string;
    /** A PR of any state whose head is the sync branch's commit. */
    anyPr?: string;
  }

  /** Runs the pr step against stand-ins for git, gh and jq, and returns what it wrote to GITHUB_OUTPUT and the gh commands it ran. */
  function prStep({ changed, sameBranch, author, openPr, anyPr = openPr }: PrStep) {
    const tmp = mkdtempSync(join(tmpdir(), "handbook-drift-pr-"));
    try {
      const stub = (name: string, lines: string[]) => {
        writeFileSync(join(tmp, name), ["#!/bin/sh", ...lines].join("\n"));
        chmodSync(join(tmp, name), 0o755);
      };
      stub("git", [
        'case "$*" in',
        `  "diff --quiet -- "*) exit ${changed ? 1 : 0} ;;`,
        `  "diff --quiet origin/"*) exit ${sameBranch ? 0 : 1} ;;`,
        "  rev-parse*) echo abc ;;",
        `  log*) echo "${author}" ;;`,
        "esac",
      ]);
      stub("gh", ['echo "$1 $2" >> gh.log', `case "$*" in "pr list"*"--state all"*) echo "${anyPr}" ;; "pr list"*) echo "${openPr}" ;; esac`]);
      stub("jq", ["echo summary"]);
      const out = join(tmp, "output");
      writeFileSync(out, "");
      const script = readFileSync(DOCS_DRIFT, "utf8")
        .split("- id: pr\n")[1]
        .split("run: |\n")[1]
        .split("\n\n      - ")[0]
        .replace(/^ {10}/gm, "")
        .replaceAll("${{ github.repository }}", "smk762/argus-handbook");
      const env = { ...process.env, PATH: `${tmp}${delimiter}${process.env.PATH}`, BRANCH: "chore/docs-sync", MOVED: "demo", GITHUB_OUTPUT: out };
      const res = spawnSync("bash", ["-e", "-c", script], { cwd: tmp, env, encoding: "utf8" });
      expect(res.status, res.stderr).toBe(0);
      const log = join(tmp, "gh.log");
      return { output: readFileSync(out, "utf8"), gh: existsSync(log) ? readFileSync(log, "utf8") : "" };
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }

  const runPrStep = (options: PrStep) => prStep(options).output;

  const BOT = "41898282+github-actions[bot]@users.noreply.github.com";

  it("does not report a sync when it skips the push to keep a person's commit", () => {
    expect(runPrStep({ changed: true, sameBranch: false, author: "someone@example.com", openPr: "7" })).toBe("");
  });

  it("leaves the branch alone, and reports no sync, when a person closed the PR that held the docs", () => {
    const { output, gh } = prStep({ changed: true, sameBranch: true, author: BOT, openPr: "", anyPr: "7" });
    expect(output).toBe("");
    expect(gh).not.toContain("pr create");
  });

  // Audit pack-argus-handbook-2d53a266b8: the push went through and `gh pr create` failed.
  it("opens the PR an earlier run pushed the branch for but never opened", () => {
    const { output, gh } = prStep({ changed: true, sameBranch: true, author: BOT, openPr: "", anyPr: "" });
    expect(gh).toContain("pr create");
    expect(output).toBe("synced=true\n");
    expect(prStep({ changed: true, sameBranch: true, author: "someone@example.com", openPr: "", anyPr: "" }).gh).not.toContain("pr create");
  });

  it("reports a sync when it pushes, when an open PR already holds the docs, and when nothing changed", () => {
    expect(runPrStep({ changed: true, sameBranch: false, author: BOT, openPr: "" })).toBe("synced=true\n");
    expect(runPrStep({ changed: true, sameBranch: true, author: BOT, openPr: "7" })).toBe("synced=true\n");
    expect(runPrStep({ changed: false, sameBranch: false, author: BOT, openPr: "" })).toBe("synced=true\n");
  });
});

describe.skipIf(!existsSync(DEPLOY) && process.env.GITHUB_ACTIONS !== "true")("deploy.yml", () => {
  // Audit pack-argus-handbook-fae7d7bae9: production tag deploys must verify a successful CI run first.
  it("gates production tag deploys on a successful CI workflow run", () => {
    const text = readFileSync(DEPLOY, "utf8");
    expect(text).toContain("id: verify-ci");
    expect(text).toContain("actions/workflows/ci.yml/runs");
  });

  // Audit packs argus-handbook-ac45a18fc1 and -4374438de2: a manual run can publish too, production included.
  it("checks for a successful CI run on every event but workflow_run, and refuses a commit without one", () => {
    const step = readFileSync(DEPLOY, "utf8").split("- id: verify-ci\n")[1].split("\n\n      ")[0];
    expect(/^ *if: (.*)$/m.exec(step)![1]).toBe("steps.plan.outputs.go == 'true' && github.event_name != 'workflow_run'");
    const script = step.split("run: |\n")[1].replace(/^ {10}/gm, "");
    const tmp = mkdtempSync(join(tmpdir(), "handbook-deploy-ci-"));
    try {
      const run = (passed: number) => {
        writeFileSync(join(tmp, "gh"), `#!/bin/sh\necho ${passed}\n`);
        chmodSync(join(tmp, "gh"), 0o755);
        const env = { ...process.env, PATH: `${tmp}${delimiter}${process.env.PATH}`, REPO: "o/r", HEAD_SHA: "abc", REF_NAME: "dev" };
        return spawnSync("bash", ["-e", "-c", script], { env, encoding: "utf8" }).status;
      };
      expect(run(0)).toBe(1);
      expect(run(1)).toBe(0);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  // Audit pack-argus-handbook-79258205b7: a pull request's green run is of a commit nobody has merged.
  it("counts only a CI run on a push to dev or main", () => {
    const step = readFileSync(DEPLOY, "utf8").split("- id: verify-ci\n")[1].split("\n\n      ")[0];
    const script = step.split("run: |\n")[1].replace(/^ {10}/gm, "");
    const tmp = mkdtempSync(join(tmpdir(), "handbook-deploy-event-"));
    try {
      // Stands in for GitHub: one green run, which the query's event and branch filters keep or drop.
      const run = (event: string, branch: string) => {
        writeFileSync(
          join(tmp, "gh"),
          [
            "#!/bin/sh",
            `case "$2" in *event=*) case "$2" in *"event=${event}&"*) ;; *) echo 0; exit ;; esac ;; esac`,
            `case "$2" in *branch=*) case "$2" in *"branch=${branch}") ;; *) echo 0; exit ;; esac ;; esac`,
            "echo 1",
          ].join("\n"),
        );
        chmodSync(join(tmp, "gh"), 0o755);
        const env = { ...process.env, PATH: `${tmp}${delimiter}${process.env.PATH}`, REPO: "o/r", HEAD_SHA: "abc", REF_NAME: "v1.2.0" };
        return spawnSync("bash", ["-e", "-c", script], { env, encoding: "utf8" }).status;
      };
      expect(run("push", "dev")).toBe(0);
      expect(run("push", "main")).toBe(0);
      expect(run("pull_request", "fix/x")).toBe(1);
      expect(run("pull_request", "dev")).toBe(1); // a fork's branch can be called dev
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  // Audit pack-argus-handbook-c289c01776: never cancel an in-flight Pages deploy, and key concurrency by target.
  it("sets cancel-in-progress to false and does not key concurrency solely on github.ref", () => {
    const text = readFileSync(DEPLOY, "utf8");
    expect(text).toContain("cancel-in-progress: false");
    expect(text).not.toContain("group: pages-${{ github.ref }}\n");
  });

  // Audit pack-argus-handbook-3888a43045: a manual run on a release tag deploys production too, so it has to wait its turn.
  it("puts every run on a v* tag in the production group, however it was started", () => {
    const group = /^ *group: pages-\$\{\{ (.*) \}\}$/m.exec(readFileSync(DEPLOY, "utf8"))![1];
    // The expression's operators mean the same in JavaScript.
    const groupOf = (event_name: string, ref: string, head_branch?: string) =>
      new Function("github", "startsWith", `return ${group}`)(
        { event_name, ref, ref_name: ref.replace(/^refs\/(tags|heads)\//, ""), event: { workflow_run: { head_branch } } },
        (text: string, prefix: string) => text.startsWith(prefix),
      );
    expect(groupOf("push", "refs/tags/v1.2.0")).toBe("prod");
    expect(groupOf("workflow_dispatch", "refs/tags/v1.2.0")).toBe("prod");
    expect(groupOf("workflow_dispatch", "refs/heads/dev")).toBe("dev");
    expect(groupOf("workflow_run", "refs/heads/dev", "dev")).toBe("dev");
  });

  // Audit pack-argus-handbook-95736c11c9: a late CI run for an older dev commit must not replace a newer one on staging.
  it("skips a workflow_run deploy whose commit is no longer the tip of dev", () => {
    const text = readFileSync(DEPLOY, "utf8");
    const deployJob = text.split("\n  deploy:\n")[1];
    const script = deployJob.split("- id: tip\n")[1].split("run: |\n")[1].split("\n\n      - ")[0].replace(/^ {10}/gm, "");
    const run = (head: string) => {
      const tmp = mkdtempSync(join(tmpdir(), "handbook-deploy-tip-"));
      try {
        writeFileSync(join(tmp, "gh"), "#!/bin/sh\necho newest\n");
        chmodSync(join(tmp, "gh"), 0o755);
        const out = join(tmp, "output");
        writeFileSync(out, "");
        const env = { ...process.env, PATH: `${tmp}${delimiter}${process.env.PATH}`, REPO: "o/r", HEAD_SHA: head, GITHUB_OUTPUT: out };
        const res = spawnSync("bash", ["-e", "-c", script], { env, encoding: "utf8" });
        expect(res.status, res.stderr).toBe(0);
        return readFileSync(out, "utf8");
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    };
    expect(run("older")).toBe("stale=true\n");
    expect(run("newest")).toBe("");
    // Every step after the check is skipped for a stale commit.
    const after = deployJob.split("- id: tip\n")[1].split("\n\n      - ").slice(1);
    expect(after.length).toBeGreaterThan(3);
    for (const step of after) expect(step).toContain("steps.tip.outputs.stale != 'true'");
  });

  it("checks that a workflow_run commit is the tip of dev before the deploy job takes the concurrency slot", () => {
    const text = readFileSync(DEPLOY, "utf8");
    const jobs = text.split("\njobs:\n")[1];
    const tipJob = jobs.split("\n  tip:\n")[1].split("\n  deploy:\n")[0];
    const deployJob = jobs.split("\n  deploy:\n")[1];
    expect(tipJob).not.toContain("concurrency:");
    expect(tipJob).toContain("commits/dev");
    expect(deployJob).toContain("needs: [tip]");
    expect(deployJob).toContain("needs.tip.outputs.current == 'true'");
    const script = tipJob.split("run: |\n")[1].replace(/^ {10}/gm, "");
    const run = (head: string) => {
      const tmp = mkdtempSync(join(tmpdir(), "handbook-deploy-gate-"));
      try {
        writeFileSync(join(tmp, "gh"), "#!/bin/sh\necho newest\n");
        chmodSync(join(tmp, "gh"), 0o755);
        const out = join(tmp, "output");
        writeFileSync(out, "");
        const env = { ...process.env, PATH: `${tmp}${delimiter}${process.env.PATH}`, REPO: "o/r", HEAD_SHA: head, GITHUB_OUTPUT: out };
        const res = spawnSync("bash", ["-e", "-c", script], { env, encoding: "utf8" });
        expect(res.status, res.stderr).toBe(0);
        return readFileSync(out, "utf8");
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    };
    expect(run("older")).toBe("current=false\n");
    expect(run("newest")).toBe("current=true\n");
  });
});

describe.skipIf(!existsSync(join(WORKFLOWS, "branch-rules.yml")) && process.env.GITHUB_ACTIONS !== "true")("branch-rules.yml", () => {
  it("checks every push to main for being an ancestor of dev", () => {
    const text = readFileSync(join(WORKFLOWS, "branch-rules.yml"), "utf8");
    expect(text).toContain("main-ancestor:");
    expect(text).toContain("git merge-base --is-ancestor origin/main origin/dev");
    expect(text).toContain("github.event_name == 'push' && github.ref == 'refs/heads/main'");
  });

  // Audit pack-argus-handbook-2b128032ca: the job runs on the push event, so it can't refuse anything.
  it("says the push has landed when main is not an ancestor of dev", () => {
    const step = readFileSync(join(WORKFLOWS, "branch-rules.yml"), "utf8").split("      - name: ").at(-1)!;
    expect(step).not.toMatch(/refuse/i);
    const script = step.split("run: |\n")[1].replace(/^ {10}/gm, "");
    const tmp = mkdtempSync(join(tmpdir(), "handbook-main-ancestor-"));
    try {
      const run = (status: number) => {
        writeFileSync(join(tmp, "git"), `#!/bin/sh\nexit ${status}\n`);
        chmodSync(join(tmp, "git"), 0o755);
        const env = { ...process.env, PATH: `${tmp}${delimiter}${process.env.PATH}` };
        return spawnSync("bash", ["-e", "-c", script], { env, encoding: "utf8" });
      };
      expect(run(0).status).toBe(0);
      expect(run(1).status).toBe(1);
      expect(run(1).stdout).toContain("already landed");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe.skipIf(!existsSync(WORKFLOWS) && process.env.GITHUB_ACTIONS !== "true")("inputs shared between workflows", () => {
  const read = (name: string) => readFileSync(join(WORKFLOWS, name), "utf8");

  /** The `with:` inputs of a workflow's `bombadil` job. */
  const bombadilInputs = (name: string): Record<string, string> => {
    const job = read(name).split("\n  bombadil:\n")[1].split(/\n {2}\S/)[0];
    const inputs = [...job.split("\n    with:\n")[1].matchAll(/^ {6}([\w-]+): (.*)$/gm)];
    return Object.fromEntries(inputs.map(([, key, value]) => [key, value.replace(/^"(.*)"$/, "$1")]));
  };

  it("gives both Bombadil runs the same build, spec and version", () => {
    // How long a run is and what a violation does are each run's own; every other input has to match.
    const own = ["time-limit", "timeout-minutes", "exit-on-violation", "continue-on-error"];
    const shared = (name: string) => Object.fromEntries(Object.entries(bombadilInputs(name)).filter(([key]) => !own.includes(key)));
    expect(shared("ci.yml")).toHaveProperty("build-command");
    expect(shared("bombadil-nightly.yml")).toEqual(shared("ci.yml"));
  });

  // Audit pack-argus-handbook-b0f01f2718: a run longer than the job's timeout is killed before it reports.
  it("offers only nightly run lengths that fit inside the job's timeout", () => {
    const text = read("bombadil-nightly.yml");
    const timeLimit = text.split("      time-limit:\n")[1].split("\n\n")[0];
    expect(timeLimit).toContain("type: choice");
    const minutes = /options: \[(.+)\]/.exec(timeLimit)![1].split(",").map((option) => Number(option.trim().replace(/m$/, "")));
    const timeout = Number(bombadilInputs("bombadil-nightly.yml")["timeout-minutes"]);
    // Ten minutes for the install, the build and the trace upload.
    expect(Math.max(...minutes)).toBeLessThanOrEqual(timeout - 10);
  });

  it("runs the Bombadil version that types the spec", () => {
    const { devDependencies } = JSON.parse(readFileSync(join(__dirname, "..", "..", "package.json"), "utf8"));
    expect(bombadilInputs("ci.yml")["bombadil-version"]).toBe(devDependencies["@antithesishq/bombadil"]);
  });

  it("uses one Node version in every workflow", () => {
    const versions = readdirSync(WORKFLOWS)
      .filter((name) => /\.ya?ml$/.test(name))
      .flatMap((name) => [...read(name).matchAll(/^\s*node-version: *["']?([^"'\s#]+)/gm)].map((match) => match[1]));
    expect(versions.length).toBeGreaterThan(1);
    expect([...new Set(versions)]).toHaveLength(1);
  });
});
