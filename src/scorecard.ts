import type { Task } from "./task.js";
import type { RunCellResult } from "./runner.js";
import type { CheckResult } from "./checker.js";
import { estimateCost, parseUsageFromStdout, type ModelPrice } from "./cost.js";

export interface CellScore {
  harness: string;
  model: string;
  pass: boolean;
  reason: string;
  costUsd: number;
  durationMs: number;
  status: RunCellResult["status"];
  exitCode: number | null;
}

export interface Scorecard {
  taskName: string;
  cells: CellScore[];
  total: number;
  passed: number;
  passRate: number; // 0..1
  totalCostUsd: number;
  totalDurationMs: number;
  generatedAt: string;
}

export interface ScoredRun {
  run: RunCellResult;
  check: CheckResult;
  costUsd?: number;
}

export function scoreRun(task: Task, run: RunCellResult, check: CheckResult, priceOverrides: Record<string, ModelPrice> = {}): CellScore {
  const usage = parseUsageFromStdout(run.stdout);
  const costUsd = usage ? estimateCost(usage, run.model, priceOverrides) : 0;
  return {
    harness: run.harness,
    model: run.model,
    pass: check.pass,
    reason: check.reason,
    costUsd,
    durationMs: run.durationMs,
    status: run.status,
    exitCode: run.exitCode,
  };
}

export function buildScorecard(task: Task, scored: ScoredRun[], priceOverrides: Record<string, ModelPrice> = {}): Scorecard {
  const cells = scored.map(({ run, check }) => scoreRun(task, run, check, priceOverrides));
  const passed = cells.filter((c) => c.pass).length;
  const total = cells.length;
  return {
    taskName: task.name,
    cells,
    total,
    passed,
    passRate: total === 0 ? 0 : passed / total,
    totalCostUsd: cells.reduce((s, c) => s + c.costUsd, 0),
    totalDurationMs: cells.reduce((s, c) => s + c.durationMs, 0),
    generatedAt: new Date().toISOString(),
  };
}

function fmtMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function fmtUsd(n: number): string {
  return `$${n.toFixed(4)}`;
}

export function renderMarkdown(sc: Scorecard): string {
  const lines: string[] = [];
  lines.push(`# Scorecard: ${sc.taskName}`);
  lines.push("");
  lines.push(`- Pass rate: **${sc.passed}/${sc.total}** (${(sc.passRate * 100).toFixed(1)}%)`);
  lines.push(`- Total cost: ${fmtUsd(sc.totalCostUsd)}`);
  lines.push(`- Total time: ${fmtMs(sc.totalDurationMs)}`);
  lines.push(`- Generated: ${sc.generatedAt}`);
  lines.push("");
  lines.push("| Harness | Model | Result | Cost | Time | Reason |");
  lines.push("| --- | --- | --- | --- | --- | --- |");
  for (const c of sc.cells) {
    const result = c.pass ? "PASS" : "FAIL";
    const reason = c.reason.replace(/\|/g, "\\|").replace(/\n/g, " ");
    lines.push(`| ${c.harness} | ${c.model} | ${result} | ${fmtUsd(c.costUsd)} | ${fmtMs(c.durationMs)} | ${reason} |`);
  }
  lines.push("");
  return lines.join("\n");
}
