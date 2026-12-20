# @farryq/evalcov

Zero-dependency AI Agent tool & skill eval coverage analyzer. Checks MCP `tools/list` or A2A `agent.json` manifests against eval suites to catch uncovered tools and orphan tests in CI.

## Quick Start

```bash
npx @farryq/evalcov --demo
npx @farryq/evalcov tools.json evals.jsonl --min-coverage 80 --fail-on-orphan --ignore deprecated_tool
npx @farryq/evalcov .well-known/agent.json evals.jsonl --markdown --out evalcov.md
npx @farryq/evalcov tools.json evals.jsonl --html --out evalcov.html
```

## GitHub Actions

```yaml
- uses: farryq/evalcov@v0.1.0
  with:
    manifest: tools.json
    evals: evals/suite.jsonl
    min-coverage: "80"
```

## License

MIT © farryq
