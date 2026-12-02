import type { Task } from "./task.js";
import type { RunCellResult } from "./runner.js";
import type { CheckResult } from "./checker.js";
import { buildScorecard, type Scorecard, type ScoredRun } from "./scorecard.js";
import { openDb, listBatches, type BatchSummary } from "./store.js";
import { estimateCost, parseUsageFromStdout, type ModelPrice } from "./cost.js";

export interface RegressionDelta {
  taskName: string;
  currentBatchId: string | null;
  previousBatchId: string | null;
  current: Scorecard;
  previous: Scorecard | null;
  passRateDelta: number; // current - previous (0..1)
  costDeltaUsd: number;
  timeDeltaMs: number;
  regressions: string[]; // cells that passed before and fail now
  improvements: string[]; // cells that failed before and pass now
}

function scoreBatch(task: Task, batch: BatchSummary, priceOverrides: Record<string, ModelPrice> = {}): Scorecard {
  // Reconstruct ScoredRun-like entries from stored runs. Prefer stored check
  // results; fall back to exit-code heuristic for legacy rows.
  const scored: ScoredRun[] = batch.runs.map((r) => {
    const usage = parseUsageFromStdout(r.stdout);
    const costUsd = usage ? estimateCost(usage, r.model, priceOverrides) : 0;
    const pass = r.checkPass ?? (r.status === "completed" && r.exitCode === 0);
    const reason = r.checkReason ?? `exit ${r.exitCode ?? "error"}`;
    return {
      run: {
        ...r,
        workspace: "",
      } as RunCellResult,
      check: { pass, reason } as CheckResult,
      costUsd,
    };
  });
  return buildScorecard(task, scored, priceOverrides);
}

export function computeRegression(
  task: Task,
  currentScored: ScoredRun[],
  currentBatchId: string | null,
  dbPath: string,
  priceOverrides: Record<string, ModelPrice> = {},
): RegressionDelta {
  const db = openDb(dbPath);
  try {
    const batches = listBatches(db, task.name);
    const currentIdx = batches.findIndex((b) => b.batchId === currentBatchId);
    const previous = currentIdx >= 0 && currentIdx + 1 < batches.length ? batches[currentIdx + 1] : null;
    const current = buildScorecard(task, currentScored, priceOverrides);
    const previousCard = previous ? scoreBatch(task, previous, priceOverrides) : null;

    const cellKey = (h: string, m: string) => `${h}::${m}`;
    const prevMap = new Map((previousCard?.cells ?? []).map((c) => [cellKey(c.harness, c.model), c]));
    const regressions: string[] = [];
    const improvements: string[] = [];
    for (const c of current.cells) {
      const p = prevMap.get(cellKey(c.harness, c.model));
      if (!p) continue;
      if (p.pass && !c.pass) regressions.push(`${c.harness}/${c.model}`);
      if (!p.pass && c.pass) improvements.push(`${c.harness}/${c.model}`);
    }

    return {
      taskName: task.name,
      currentBatchId,
      previousBatchId: previous?.batchId ?? null,
      current,
      previous: previousCard,
      passRateDelta: current.passRate - (previousCard?.passRate ?? 0),
      costDeltaUsd: current.totalCostUsd - (previousCard?.totalCostUsd ?? 0),
      timeDeltaMs: current.totalDurationMs - (previousCard?.totalDurationMs ?? 0),
      regressions,
      improvements,
    };
  } finally {
    db.close();
  }
}

export function renderRegression(d: RegressionDelta): string {
  const lines: string[] = [];
  lines.push(`# Regression: ${d.taskName}`);
  lines.push("");
  if (!d.previous) {
    lines.push("No previous run found — this is the baseline.");
    return lines.join("\n");
  }
  const sign = (n: number, fmt: (n: number) => string) => `${n >= 0 ? "+" : ""}${fmt(n)}`;
  lines.push(`- Pass rate: ${(d.previous.passRate * 100).toFixed(1)}% → ${(d.current.passRate * 100).toFixed(1)}% (${sign(d.passRateDelta, (n) => `${(n * 100).toFixed(1)}pp`)})`);
  lines.push(`- Cost: $${d.previous.totalCostUsd.toFixed(4)} → $${d.current.totalCostUsd.toFixed(4)} (${sign(d.costDeltaUsd, (n) => `$${n.toFixed(4)}`)})`);
  lines.push(`- Time: ${(d.previous.totalDurationMs / 1000).toFixed(1)}s → ${(d.current.totalDurationMs / 1000).toFixed(1)}s (${sign(d.timeDeltaMs, (n) => `${(n / 1000).toFixed(1)}s`)})`);
  if (d.regressions.length) lines.push(`- Regressions: ${d.regressions.join(", ")}`);
  if (d.improvements.length) lines.push(`- Improvements: ${d.improvements.join(", ")}`);
  if (!d.regressions.length && !d.improvements.length) lines.push("- No cell-level changes.");
  return lines.join("\n");
}
