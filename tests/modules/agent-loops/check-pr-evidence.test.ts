import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { evidenceProblems } from "../../../skills/repo-kit/modules/agent-loops/templates/scripts/check-pr-evidence.mts";

const TEMPLATES = resolve(import.meta.dirname, "../../../skills/repo-kit/modules/agent-loops/templates");
const SCRIPT = resolve(TEMPLATES, "scripts/check-pr-evidence.mts");
const template = readFileSync(resolve(TEMPLATES, ".github/pull_request_template.md"), "utf8");
const ticked = template.replace("- [ ] Focused", "- [x] Focused");

describe("evidence section", () => {
  test("the untouched template fails", () => {
    const problems = evidenceProblems(template, ["src/a.ts"]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("Verification");
  });

  test("a written check or a ticked box passes a non-UI change", () => {
    expect(evidenceProblems(template.replace("- [ ] Focused", "- `pnpm test`: 42 passed\n- [ ] Focused"), ["src/a.ts"])).toEqual([]);
    expect(evidenceProblems(ticked, ["src/a.ts"])).toEqual([]);
  });

  test("the pr skill's ## Evidence section counts, and its absence fails", () => {
    const body = "## Summary\n\nFix.\n\n## Evidence\n\n`pnpm test`: 842 passed\n\n## Merge danger\n\nTwo-way door.";
    expect(evidenceProblems(body, ["src/a.ts"])).toEqual([]);
    expect(evidenceProblems(body.replace(/## Evidence[\s\S]*?(?=## Merge)/, ""), ["src/a.ts"])).toHaveLength(1);
  });

  test("a ## Tests section with results counts as evidence", () => {
    expect(evidenceProblems("## Fix\n\nOne line.\n\n## Tests\n\n`bun test`: 12 pass", ["src/a.ts"])).toEqual([]);
  });

  test("common heading variants count, and every matching section is read", () => {
    for (const heading of ["## Test plan", "### Verification", "## Verification:", "## Testing"]) {
      expect(evidenceProblems(`${heading}\n\n- \`pnpm test\`: 12 passed`, ["src/a.ts"])).toEqual([]);
    }
    expect(evidenceProblems("## Tests\n\n## Verification\n\n`pnpm test`: 12 passed", ["src/a.ts"])).toEqual([]);
  });

  test("placeholders, unticked boxes of either bullet and the ticked privacy box alone do not count", () => {
    for (const filler of ["N/A", "- None", "* [ ] Focused checks", "- [x] No credentials, private data, or generated output in the diff"]) {
      expect(evidenceProblems(`## Evidence\n\n${filler}`, ["src/a.ts"]), filler).toHaveLength(1);
    }
  });

  test("an empty body fails", () => {
    expect(evidenceProblems("", [])).toHaveLength(1);
  });
});

describe("screenshots for UI changes", () => {
  test("a UI change with no image fails; an image or a stated reason passes", () => {
    expect(evidenceProblems(ticked, ["src/page.tsx"])[0]).toContain("screenshot");
    const withImage = ticked.replace("## Screenshots", "## Screenshots\n\n![after](https://github.com/user-attachments/assets/abc)");
    expect(evidenceProblems(withImage, ["src/page.tsx"])).toEqual([]);
    const withReason = ticked.replace("## Screenshots", "## Screenshots\n\nNo visible change: renames a prop");
    expect(evidenceProblems(withReason, ["src/page.tsx"])).toEqual([]);
  });

  test("a bulleted no-visible-change line counts, and a file name in prose is not media", () => {
    expect(evidenceProblems(`${ticked}\n- No visible change: renames a prop`, ["src/page.tsx"])).toEqual([]);
    expect(evidenceProblems(`${ticked}\nMoved logo.png into public/.`, ["src/page.tsx"])).toHaveLength(1);
  });

  test("an image left inside an HTML comment does not count", () => {
    const body = ticked.replace("## Screenshots", "## Screenshots\n<!-- ![x](a.png) -->");
    expect(evidenceProblems(body, ["src/page.css"])).toHaveLength(1);
  });

  test("test-only UI files need no screenshot", () => {
    expect(evidenceProblems(ticked, ["src/page.test.tsx", "e2e/flow.spec.ts", "src/fixtures/page.html"])).toEqual([]);
  });
});

describe("the script run as CI runs it", () => {
  const run = (body: string, files: string) =>
    spawnSync("node", [SCRIPT], { env: { ...process.env, PR_BODY: body, CHANGED_FILES: files }, encoding: "utf8" });

  test("exits 1 with a GitHub error annotation when evidence is missing", () => {
    const result = run(template, "src/a.ts\nsrc/page.tsx");
    expect(result.status).toBe(1);
    expect(result.stdout.match(/^::error::/gm)).toHaveLength(2);
  });

  test("exits 0 when the body has its evidence", () => {
    expect(run(ticked, "src/a.ts").status).toBe(0);
  });
});
