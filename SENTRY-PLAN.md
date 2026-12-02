# AgentScorecard

> A local-first CLI + web dashboard that reruns the same task across harnesses/models and produces a pass/fail scorecard with cost, time and a one-line reason, making agent work comparable instead of buried in chat logs.

Task: AgentScorecard: local-first AI agent benchmark that reruns the same task across harnesses/models and ends in a pass/fail scorecard with cost, time and one-line reason; better than chat logs by making agent work comparable #productivity #vscode #web _(idea from Jarvis)_

## Why it is better than what exists
- chat logs that show what happened but not whether it worked
- AgentOps-style dashboards that track cost but not task pass/fail
- OSWorld-style heavyweight benchmarks that need VMs and don't fit a single repo task
- agentmemory-style memory layers that store history but don't score outcomes

## Features
- Task definition file (YAML/JSON) with prompt, harness/model matrix, and a pass/fail check (command, file assertion, or LLM judge)
- Runner that executes each task x harness x model cell in an isolated temp workspace and captures exit code, stdout/stderr, duration, token/cost usage
- Scorecard output: per-cell pass/fail, cost, time, one-line reason, plus an aggregate table and a shareable HTML/Markdown report
- Local-first: everything stored in a .agentscorecard/ directory (SQLite or JSONL), no cloud required
- Web UI (local server) to browse runs, compare cells side by side, and re-run a single cell
- Cost estimation from token usage with a local price table, overridable per model
- One-command rerun of the same task across harnesses for regression tracking over time
- Plugin-friendly core: pure TypeScript engine with a thin CLI and web shell, so it can be wrapped as a VS Code extension or MCP server

## Stack
TypeScript/Node (CLI via commander, local web UI via a tiny Express/Vite server, SQLite via better-sqlite3, no paid services)

## Becoming a plugin
Core engine is a standalone npm package (agentscorecard-core) with no UI imports; the CLI and web app are thin shells over it. Wrap as a VS Code extension by calling the engine from the extension host and rendering the scorecard in a webview; wrap as an MCP server by exposing run_task/get_scorecard as tools.

## Steps
- [x] 1. Init project: npm init, install typescript, commander, better-sqlite3, express, vite; add vitest and a smoke test; run npm test
- [x] 2. Define the task schema (types + zod validation) and a sample task.yaml; add a unit test validating a good and a bad task file
- [x] 3. Implement the runner: spawn harness CLI per cell in a temp dir, capture exit code/duration/output, write a Run record to SQLite; add a test with a fake harness command
- [x] 4. Implement cost estimation: token usage -> cost via a local price table with overrides; add a unit test
- [x] 5. Implement the checker: run pass/fail check (command exit, file assertion, or LLM judge stub) and produce a one-line reason; add tests for pass and fail
- [x] 6. Build the scorecard aggregator: group runs by task, compute pass rate, total cost, total time, and render a Markdown report; add a snapshot test
- [x] 7. Build the CLI: `agentscorecard run`, `agentscorecard report`, `agentscorecard list`; wire to the engine and add a CLI smoke test
- [x] 8. Build the local web UI: serve a dashboard listing tasks/runs with pass/fail badges, cost, time, reason; add a basic render test
- [x] 9. Add re-run/regression: store run history per task and show delta vs previous run; add a test
- [x] 10. Add LLM-judge checker stub and harness adapter interface (Claude Code, Codex, generic shell); add adapter tests
- [x] 11. Add export: HTML/Markdown scorecard export and a shareable single-file report; add an export test
- [x] 12. Write README: how to install, run, view the dashboard, and how to wrap the core as a VS Code extension or MCP server
- [ ] 13. Fix `agentscorecard serve` so the process actually binds and stays alive (verify listen/await and CLI entry)
- [ ] 14. Align README/sample with the zod schema (accept `judge` or document `llm-judge` + required criteria)
- [ ] 15. Make the web dashboard read stored checkPass/checkReason instead of exit code only
- [ ] 16. Make export filter by the task's latest batch deterministically (e.g., group by batchId and pick newest)
