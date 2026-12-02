# Changelog

## 0.1.0

First public release.

- Task definition files (YAML/JSON) with zod validation: prompt, harness/model matrix, pass/fail check (command, file, llm-judge with `judge` alias)
- Runner: per-cell execution in isolated temp workspaces; captures exit code, stdout/stderr, duration, token/cost usage
- Cost estimation from token usage via a local price table with per-model overrides
- Checker: command exit, file assertion, and LLM-judge stub; produces a one-line reason
- Scorecard aggregator: per-cell pass/fail, cost, time, reason; aggregate stats; Markdown report
- CLI: `run`, `list`, `report`, `export`, `serve`
- Local web dashboard (Express): runs table with PASS/FAIL badges, cost, time, reason; JSON APIs
- Regression tracking: batch ids and delta vs previous batch
- Export: HTML + Markdown shareable reports
- Harness adapters: Claude Code, Codex, generic shell
- Local-first SQLite storage in `.agentscorecard/`
