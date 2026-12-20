import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  computeCoverage,
  createDemoData,
  extractToolNames,
  formatHtml,
  formatMarkdown,
  formatText,
  parseEvalToolRefs,
} from "./coverage.js";

const VERSION = "0.2.0";

function printHelp(): void {
  console.log(`evalcov v${VERSION} — AI Agent tool & skill eval coverage analyzer

Usage:
  evalcov <manifest.json> <evals.json|jsonl> [options]
  evalcov --demo [options]

Options:
  --format <fmt>       Output format: text | json | markdown | html (default: text)
  --markdown           Shortcut for --format markdown
  --html               Shortcut for --format html
  --ignore <list>      Comma-separated tool/skill names to exclude
  --out <file>         Write output to file
  --min-coverage <n>   Exit 1 if coverage % is below n (0..100)
  --fail-on-orphan     Exit 1 if evals reference tools missing from manifest
  -h, --help           Show help
  -v, --version        Show version
`);
}

function main(): void {
  const args = process.argv.slice(2);
  let format: "text" | "json" | "markdown" | "html" = "text";
  let ignore: Set<string> = new Set();
  let outFile: string | undefined;
  let demo = false;
  let minCoverage: number | undefined;
  let failOnOrphan = false;
  const positional: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "-h" || a === "--help") {
      printHelp();
      return;
    }
    if (a === "-v" || a === "--version") {
      console.log(VERSION);
      return;
    }
    if (a === "--demo") {
      demo = true;
      continue;
    }
    if (a === "--markdown") {
      format = "markdown";
      continue;
    }
    if (a === "--html") {
      format = "html";
      continue;
    }
    if (a === "--ignore") {
      ignore = new Set((args[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean));
      continue;
    }
    if (a === "--fail-on-orphan") {
      failOnOrphan = true;
      continue;
    }
    if (a === "--out") {
      outFile = args[++i];
      continue;
    }
    if (a === "--min-coverage") {
      minCoverage = Number(args[++i]);
      if (!Number.isFinite(minCoverage) || minCoverage < 0 || minCoverage > 100) {
        console.error("Error: --min-coverage must be between 0 and 100.");
        process.exit(2);
      }
      continue;
    }
    if (a === "--format") {
      const next = args[++i];
      if (next !== "text" && next !== "json" && next !== "markdown" && next !== "html") {
        console.error(`Error: invalid --format "${next}". Use text, json, markdown, or html.`);
        process.exit(2);
      }
      format = next;
      continue;
    }
    if (a.startsWith("-")) {
      console.error(`Error: unknown option "${a}". Use --help for usage.`);
      process.exit(2);
    }
    positional.push(a);
  }

  let report;
  if (demo) {
    const d = createDemoData();
    const names = extractToolNames(d.manifest).filter((n) => !ignore.has(n));
    const { evalCases, refs } = parseEvalToolRefs(d.evals);
    report = computeCoverage(names, evalCases, refs, "tools.json", "evals.jsonl");
  } else {
    if (positional.length !== 2) {
      console.error("Error: expected two files: evalcov <manifest.json> <evals.jsonl> (or --demo).");
      process.exit(2);
    }
    const [mArg, eArg] = positional;
    try {
      const names = extractToolNames(JSON.parse(readFileSync(resolve(mArg), "utf8"))).filter((n) => !ignore.has(n));
      const { evalCases, refs } = parseEvalToolRefs(readFileSync(resolve(eArg), "utf8"));
      report = computeCoverage(names, evalCases, refs, mArg, eArg);
    } catch (err) {
      console.error(`Error: ${(err as Error).message}`);
      process.exit(2);
    }
  }

  const output =
    format === "json"
      ? JSON.stringify(report, null, 2)
      : format === "markdown"
        ? formatMarkdown(report)
        : format === "html"
          ? formatHtml(report)
          : formatText(report);

  if (outFile) writeFileSync(resolve(outFile), output + "\n", "utf8");
  else console.log(output);

  if (
    (minCoverage !== undefined && report.summary.coveragePct < minCoverage) ||
    (failOnOrphan && report.summary.orphanRefs > 0)
  ) {
    process.exit(1);
  }
}

main();
