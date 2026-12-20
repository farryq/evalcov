import { describe, expect, it } from "vitest";
import { computeCoverage, createDemoData, extractToolNames, formatMarkdown, formatText, parseEvalToolRefs } from "../src/index.js";

describe("evalcov", () => {
  it("computes tool coverage, uncovered tools, and orphan refs", () => {
    const d = createDemoData();
    const names = extractToolNames(d.manifest);
    const { evalCases, refs } = parseEvalToolRefs(d.evals);
    const report = computeCoverage(names, evalCases, refs, "tools.json", "evals.jsonl");

    expect(report.summary.totalTools).toBe(5);
    expect(report.summary.covered).toBe(3);
    expect(report.summary.coveragePct).toBe(60);
    expect(report.uncoveredTools).toEqual(["delete_account", "refund_invoice"]);
    expect(report.orphanTools).toEqual(["old_search_v1"]);
    expect(formatText(report)).toContain("Coverage: 60%");
    expect(formatMarkdown(report)).toContain("| Tool / Skill | Eval Hits | Status |");
  });

  it("supports A2A agent.json skills manifest", () => {
    expect(extractToolNames({ skills: [{ id: "alpha" }, { id: "beta" }] })).toEqual(["alpha", "beta"]);
  });
});
