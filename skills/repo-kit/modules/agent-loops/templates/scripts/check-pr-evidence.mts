// Fails a pull request whose body has no real evidence: an Evidence or Verification section with at
// least one written or ticked check, and, when the diff touches UI files, an image or video in the
// body (or a "No visible change: <why>" line). Run by .github/workflows/pr-evidence.yml.

import { realpathSync } from "node:fs";

const UI_FILE = /\.(tsx|jsx|vue|svelte|astro|html|css|scss|sass|less|svg)$/;
const TEST_FILE = /(^|\/)(__tests__|e2e|tests?|__fixtures__|fixtures)\/|\.(test|spec|stories)\.[cm]?[jt]sx?$/;
const MEDIA = /!\[[^\]]*\]\([^)]+\)|<img\s|<video\s|https:\/\/github\.com\/user-attachments\/\S+/i;
const EVIDENCE_HEADING =
  /^#{2,3}\s+(?:evidence|verification|tests?|test plan|testing|how it was (?:proved|tested))\s*:?\s*$/i;
const ANY_HEADING = /^#{1,3}\s/;
const NO_VISIBLE_CHANGE = /^(?:[-*]\s+)?no visible change:\s*\S/im;
// Lines that say nothing about a check that ran: an unticked box, the template's privacy box, a placeholder.
const NOT_A_CHECK = [
  /^[-*]\s+\[ \]/,
  /^[-*]\s+\[[xX]\]\s+No credentials, private data/,
  /^[-*]?\s*(n\/?a|none|tbd|todo|-)\.?$/i,
];

const stripComments = (body: string): string => body.replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, "");

/** The lines under every evidence heading, up to the next heading. */
function evidenceLines(body: string): string[] {
  const lines: string[] = [];
  let inside = false;
  for (const raw of stripComments(body).split("\n")) {
    const line = raw.trim();
    if (ANY_HEADING.test(line)) inside = EVIDENCE_HEADING.test(line);
    else if (inside && line) lines.push(line);
  }
  return lines;
}

export function evidenceProblems(body: string, changedFiles: string[]): string[] {
  const problems: string[] = [];
  if (!evidenceLines(body).some((line) => !NOT_A_CHECK.some((pattern) => pattern.test(line)))) {
    problems.push(
      "## Evidence (or ## Verification) needs at least one check you ran, with its result: a command and its output, or a ticked box.",
    );
  }
  const uiFiles = changedFiles.filter((file) => UI_FILE.test(file) && !TEST_FILE.test(file));
  const text = stripComments(body);
  if (uiFiles.length && !MEDIA.test(text) && !NO_VISIBLE_CHANGE.test(text)) {
    const named = `${uiFiles.slice(0, 3).join(", ")}${uiFiles.length > 3 ? ", …" : ""}`;
    problems.push(
      `This PR changes UI files (${named}). Add a screenshot or video to the body, or a line "No visible change: <why>".`,
    );
  }
  return problems;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(import.meta.filename)) {
  const files = (process.env.CHANGED_FILES ?? "").split("\n").filter(Boolean);
  const problems = evidenceProblems(process.env.PR_BODY ?? "", files);
  for (const problem of problems) console.log(`::error::${problem}`);
  if (problems.length) process.exit(1);
  console.log("The PR body has its evidence.");
}
