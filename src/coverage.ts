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

export function formatHtml(r: CoverageReport): string {
  const s = r.summary;
  const esc = (v: string) =>
    v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const pctColor = s.coveragePct >= 80 ? "#22c55e" : s.coveragePct >= 50 ? "#f59e0b" : "#ef4444";
  const rows = r.tools
    .map(
      (t) =>
        `<tr><td><code>${esc(t.name)}</code></td><td>${t.hits}</td><td><span style="color:${t.covered ? "#22c55e" : "#ef4444"};font-weight:600">${t.covered ? "COVERED" : "MISSING"}</span></td></tr>`
    )
    .join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>evalcov Report</title>
<style>
  body { margin:0; font-family:ui-sans-serif,system-ui,-apple-system,sans-serif; background:#0b1120; color:#e2e8f0; padding:32px; }
  .wrap { max-width:960px; margin:0 auto; }
  h1 { margin:0 0 6px; font-size:24px; }
  .sub { color:#94a3b8; margin-bottom:24px; font-size:14px; }
  .cards { display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:12px; margin-bottom:24px; }
  .card { background:#111827; border:1px solid #1e293b; border-radius:10px; padding:14px 16px; }
  .card .k { font-size:12px; color:#94a3b8; text-transform:uppercase; }
  .card .v { font-size:24px; font-weight:700; margin-top:4px; }
  table { width:100%; border-collapse:collapse; background:#111827; border:1px solid #1e293b; border-radius:10px; overflow:hidden; font-size:13px; }
  th, td { text-align:left; padding:10px 12px; border-bottom:1px solid #1e293b; }
  th { background:#0f172a; color:#94a3b8; }
  code { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; background:#1e293b; padding:2px 5px; border-radius:4px; font-size:12px; }
</style>
</head>
<body>
<div class="wrap">
  <h1>evalcov Tool Coverage Report</h1>
  <div class="sub"><code>${esc(r.manifestLabel)}</code> vs <code>${esc(r.evalsLabel)}</code></div>
  <div class="cards">
    <div class="card"><div class="k">Coverage</div><div class="v" style="color:${pctColor}">${s.coveragePct}%</div></div>
    <div class="card"><div class="k">Covered</div><div class="v">${s.covered}/${s.totalTools}</div></div>
    <div class="card"><div class="k">Uncovered</div><div class="v" style="color:#ef4444">${s.uncovered}</div></div>
    <div class="card"><div class="k">Eval Cases</div><div class="v">${s.evalCases}</div></div>
    <div class="card"><div class="k">Orphans</div><div class="v" style="color:#f59e0b">${s.orphanRefs}</div></div>
  </div>
  <table>
    <thead><tr><th>Tool / Skill</th><th>Eval Hits</th><th>Status</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
</div>
</body>
</html>`;
}
