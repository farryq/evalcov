export interface CoverageReport {
  manifestLabel: string;
  evalsLabel: string;
  summary: {
    totalTools: number;
    covered: number;
    uncovered: number;
    coveragePct: number;
    evalCases: number;
    orphanRefs: number;
  };
  tools: Array<{ name: string; hits: number; covered: boolean }>;
  uncoveredTools: string[];
  orphanTools: string[];
}

export function extractToolNames(payload: unknown): string[] {
  const names = new Set<string>();

  const collect = (arr: unknown[], key: "name" | "id") => {
    for (const item of arr) {
      if (typeof item === "string" && item.trim()) names.add(item.trim());
      else if (item && typeof item === "object") {
        const obj = item as Record<string, unknown>;
        const val = typeof obj[key] === "string" ? obj[key] : typeof obj.name === "string" ? obj.name : typeof obj.id === "string" ? obj.id : undefined;
        if (val && val.trim()) names.add(val.trim());
      }
    }
  };

  if (Array.isArray(payload)) {
    collect(payload, "name");
  } else if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.tools)) collect(obj.tools, "name");
    else if (obj.result && typeof obj.result === "object" && Array.isArray((obj.result as { tools?: unknown[] }).tools)) {
      collect((obj.result as { tools: unknown[] }).tools, "name");
    } else if (Array.isArray(obj.skills)) {
      collect(obj.skills, "id");
    } else {
      throw new Error("Unrecognized manifest format. Expected MCP { tools: [...] }, { result: { tools: [...] } }, A2A { skills: [...] }, or [...].");
    }
  } else {
    throw new Error("Manifest must be a JSON object or array.");
  }

  return [...names].sort();
}

export function parseEvalToolRefs(raw: string): { evalCases: number; refs: string[] } {
  const trimmed = raw.trim();
  if (!trimmed) return { evalCases: 0, refs: [] };

  let cases: unknown[];
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) cases = parsed;
      else if (parsed && typeof parsed === "object" && Array.isArray((parsed as { cases?: unknown[] }).cases)) {
        cases = (parsed as { cases: unknown[] }).cases;
      } else {
        cases = [parsed];
      }
    } catch {
      cases = trimmed.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
    }
  } else {
    cases = trimmed.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
  }

  const refs: string[] = [];
  for (const c of cases) {
    if (!c || typeof c !== "object") continue;
    const obj = c as Record<string, unknown>;
    for (const k of ["expected_tool", "tool", "skill", "expected_skill"]) {
      if (typeof obj[k] === "string" && (obj[k] as string).trim()) {
        refs.push((obj[k] as string).trim());
      }
    }
    for (const k of ["expected_tools", "tools", "tool_calls", "skills"]) {
      const arr = obj[k];
      if (!Array.isArray(arr)) continue;
      for (const item of arr) {
        if (typeof item === "string" && item.trim()) refs.push(item.trim());
        else if (item && typeof item === "object") {
          const fn = item as Record<string, unknown>;
          if (typeof fn.name === "string" && fn.name.trim()) refs.push(fn.name.trim());
          else if (fn.function && typeof fn.function === "object" && typeof (fn.function as { name?: unknown }).name === "string") {
            refs.push(((fn.function as { name: string }).name).trim());
          }
        }
      }
    }
  }

  return { evalCases: cases.length, refs };
}

export function computeCoverage(
  toolNames: string[],
  evalCases: number,
  refs: string[],
  manifestLabel = "tools.json",
  evalsLabel = "evals.jsonl"
): CoverageReport {
  const known = new Set(toolNames);
  const hitsMap = new Map<string, number>();
  const orphanSet = new Set<string>();

  for (const name of toolNames) hitsMap.set(name, 0);
  for (const ref of refs) {
    if (known.has(ref)) hitsMap.set(ref, (hitsMap.get(ref) ?? 0) + 1);
    else orphanSet.add(ref);
  }

  const tools = toolNames.map((name) => {
    const hits = hitsMap.get(name) ?? 0;
    return { name, hits, covered: hits > 0 };
  });

  const covered = tools.filter((t) => t.covered).length;
  const uncoveredTools = tools.filter((t) => !t.covered).map((t) => t.name);
  const orphanTools = [...orphanSet].sort();
  const coveragePct = toolNames.length > 0 ? Math.round((covered / toolNames.length) * 1000) / 10 : 100;

  return {
    manifestLabel,
    evalsLabel,
    summary: {
      totalTools: toolNames.length,
      covered,
      uncovered: uncoveredTools.length,
      coveragePct,
      evalCases,
      orphanRefs: orphanTools.length,
    },
    tools,
    uncoveredTools,
    orphanTools,
  };
}

export function createDemoData(): { manifest: unknown; evals: string } {
  return {
    manifest: {
      tools: [
        { name: "search_docs" },
        { name: "get_ticket" },
        { name: "create_ticket" },
        { name: "refund_invoice" },
        { name: "delete_account" },
      ],
    },
    evals: [
      { id: "e1", prompt: "Find SSO guide", expected_tool: "search_docs" },
      { id: "e2", prompt: "Lookup ticket #42", expected_tools: ["get_ticket"] },
      { id: "e3", prompt: "Open bug report", tool_calls: [{ function: { name: "create_ticket" } }] },
      { id: "e4", prompt: "Legacy search", expected_tool: "old_search_v1" },
    ]
      .map((r) => JSON.stringify(r))
      .join("\n"),
  };
}

export function formatText(r: CoverageReport): string {
  const s = r.summary;
  const lines = [
    `evalcov: ${r.manifestLabel} vs ${r.evalsLabel}`,
    `Coverage: ${s.coveragePct}% (${s.covered}/${s.totalTools} tools) | Eval Cases: ${s.evalCases} | Orphans: ${s.orphanRefs}`,
  ];
  if (r.uncoveredTools.length > 0) {
    lines.push("", "Uncovered Tools:");
    for (const t of r.uncoveredTools) lines.push(`  - ${t}`);
  }
  if (r.orphanTools.length > 0) {
    lines.push("", "Orphan Eval References (not in manifest):");
    for (const t of r.orphanTools) lines.push(`  - ${t}`);
  }
  return lines.join("\n");
}

export function formatMarkdown(r: CoverageReport): string {
  const s = r.summary;
  const lines = [
    `## evalcov Report: \`${r.manifestLabel}\` vs \`${r.evalsLabel}\``,
    "",
    `| Coverage | Covered | Uncovered | Eval Cases | Orphan Refs |`,
    `| ---: | ---: | ---: | ---: | ---: |`,
    `| **${s.coveragePct}%** | ${s.covered}/${s.totalTools} | ${s.uncovered} | ${s.evalCases} | ${s.orphanRefs} |`,
    "",
    "| Tool / Skill | Eval Hits | Status |",
    "| :--- | ---: | :---: |",
    ...r.tools.map((t) => `| \`${t.name}\` | ${t.hits} | ${t.covered ? "COVERED" : "MISSING"} |`),
  ];
  if (r.orphanTools.length > 0) {
    lines.push("", "### Orphan References", ...r.orphanTools.map((t) => `- \`${t}\``));
  }
  return lines.join("\n");
}
