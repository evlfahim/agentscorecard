# AgentScorecard

**Rerun the same task across harnesses/models and get a pass/fail scorecard with cost, time and a one-line reason — making agent work comparable instead of buried in chat logs.**

![Dashboard desktop](docs/screenshots/desktop.png)
![Dashboard mobile](docs/screenshots/mobile.png)

Local-first: everything is stored in `.agentscorecard/` (SQLite). No cloud required.

## Why it's better than the alternatives

| Approach | What it shows | What it misses |
| --- | --- | --- |
| Chat logs | What happened | Whether it worked |
| AgentOps-style dashboards | Cost | Task pass/fail |
| OSWorld-style benchmarks | Rigorous pass/fail | Heavyweight (VMs), doesn't fit a single repo task |
| agentmemory-style memory layers | History | Outcome scoring |
| **AgentScorecard** | Pass/fail + cost + time + one-line reason, per cell | — |

## Features

- **Task definition files** (YAML/JSON): prompt, harness/model matrix, and a pass/fail check (command exit, file assertion, or LLM judge)
- **Isolated runner**: each task × harness × model cell runs in a temp workspace; captures exit code, stdout/stderr, duration, token/cost usage
- **Scorecard output**: per-cell pass/fail, cost, time, one-line reason, plus aggregate stats and a shareable HTML/Markdown report
- **Local-first storage**: SQLite in `.agentscorecard/`, no cloud
- **Web dashboard**: browse runs, compare cells side by side, re-run a single cell
- **Cost estimation**: token usage → cost via a local price table, overridable per model
- **Regression tracking**: one-command rerun of the same task; delta vs previous batch
- **Plugin-friendly core**: pure TypeScript engine with a thin CLI and web shell

## Install

```bash
npm install
npm run build
```

The CLI is exposed as the `agentscorecard` binary (`dist/cli.js`). During development you can run it via `node dist/cli.js` or `npx tsx src/cli.ts`.

## Quick start

```bash
# Run the sample task across its harness/model matrix
agentscorecard run tasks/sample.yaml

# List stored runs
agentscorecard list

# Print the latest report for a task
agentscorecard report hello-world

# Export a shareable HTML/Markdown report
agentscorecard export hello-world --out ./reports

# Serve the local dashboard
agentscorecard serve --port 3737
```

Then open http://localhost:3737 to browse runs, compare cells side by side, and see pass/fail badges, cost, time and reasons.

## Task definition

A task is a YAML/JSON file:

```yaml
name: hello-world
prompt: "Create a file called hello.txt containing the exact text 'hello world'."
matrix:
  - harness: shell
    model: default
check:
  type: file            # command | file | llm-judge (alias: judge)
  path: hello.txt
  contains: "hello world"
timeoutSeconds: 60
```

- `matrix`: list of `{ harness, model }` cells to run.
- `check`: pass/fail check — `command` (exit code), `file` (path exists / contains text), or `llm-judge` (LLM judge stub, pluggable; `judge` is accepted as an alias). `llm-judge` requires a non-empty `criteria` string.
- `timeoutSeconds`: per-cell timeout.

## CLI commands

| Command | Description |
| --- | --- |
| `agentscorecard run <task.yaml>` | Execute every cell in the matrix in an isolated temp workspace; captures exit code, output, duration, usage; persists runs; prints regression delta vs previous batch |
| `agentscorecard list [--task <name>]` | List stored runs |
| `agentscorecard report <task>` | Print the latest saved Markdown report for a task |
| `agentscorecard export <task> [--out <dir>]` | Export HTML + Markdown scorecard |
| `agentscorecard serve [--port <n>]` | Serve the local web dashboard (default port 3737) |

Useful flags: `--db <path>` (SQLite path, default `.agentscorecard/agentscorecard.db`), `--harness-command <cmd>` (override harness command for testing).

## Web dashboard

`agentscorecard serve` starts a local Express server. It shows aggregate stats (runs, passed, cost, time), a per-run table with PASS/FAIL badges, cost, time, reason and created timestamp, plus JSON APIs:

- `GET /api/runs` — all runs
- `GET /api/tasks` — per-task aggregates

## Cost estimation

Token usage is converted to cost via a local price table (`src/cost.ts`) with per-model overrides. Harness adapters (Claude Code, Codex, generic shell) parse usage output; unknown harnesses fall back to the shell adapter.

## Regression tracking

Each `run` invocation assigns a batch id. The CLI prints a delta vs the previous batch for the same task: pass-rate/cost/time changes and per-cell regressions/improvements.

## Tests

```bash
npm test        # vitest suite
npm run build   # tsc -> dist/
```

## Becoming a plugin

The core engine is a standalone, UI-free TypeScript package (`src/index.ts`, built to `dist/`). It has no Express/CLI imports.

**VS Code extension**

```ts
import { loadTask, runTask, runCheck, buildScorecard, renderMarkdown } from "agentscorecard-core";

const task = await loadTask("tasks/sample.yaml");
const runs = await runTask(task, { dbPath: ".agentscorecard/agentscorecard.db" });
const scored = await Promise.all(runs.map(async (run) => ({ run, check: await runCheck(task, run) })));
const card = buildScorecard(task, scored);
// render renderMarkdown(card) in a webview, or show a pass/fail tree view
```

Call the engine from the extension host and render the scorecard in a webview (or a TreeView). No server needed.

**MCP server**

Expose two tools over stdio:

- `run_task({ taskPath })` → runs the task and returns the scorecard JSON
- `get_scorecard({ taskName })` → returns the latest scorecard for a task

Both are thin wrappers over `runTask` / `buildScorecard` from the core package.

## Project layout

- `src/task.ts` — task schema (zod) + loader
- `src/runner.ts` — per-cell execution in temp workspaces
- `src/adapters.ts` — harness adapters (Claude Code, Codex, shell)
- `src/cost.ts` — token usage → cost estimation
- `src/checker.ts` — pass/fail checks + one-line reason
- `src/scorecard.ts` — aggregation + Markdown report
- `src/regression.ts` — delta vs previous batch
- `src/store.ts` — SQLite persistence
- `src/web.ts` — local dashboard (Express)
- `src/export.ts` — HTML/Markdown export
- `src/cli.ts` — commander CLI
