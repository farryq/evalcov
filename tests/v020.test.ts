import { describe, expect, it } from "vitest";
import { computeCoverage, createDemoData, extractToolNames, formatHtml, parseEvalToolRefs } from "../src/index.js";

describe("evalcov v0.2.0", () => {
  it("renders a dark-mode HTML coverage report", () => {
    const d = createDemoData();
    const names = extractToolNames(d.manifest).filter((n) => n !== "delete_account");
    const { evalCases, refs } = parseEvalToolRefs(d.evals);
    const report = computeCoverage(names, evalCases, refs, "tools.json", "evals.jsonl");
    expect(report.summary.coveragePct).toBe(75);
    const html = formatHtml(report);
    expect(html).toContain("evalcov Tool Coverage Report");
    expect(html).toContain("75%");
  });
});
