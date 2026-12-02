import express, { type Express } from "express";
import { openDb, listRuns, type RunRecord } from "./store.js";
import { parseUsageFromStdout, estimateCost } from "./cost.js";

export interface RunView {
  id: number | null;
  taskName: string;
  harness: string;
  model: string;
  pass: boolean;
  status: RunRecord["status"];
  exitCode: number | null;
  durationMs: number;
  costUsd: number;
  reason: string;
  createdAt: string;
}

function snippet(s: string, n = 140): string {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > n ? one.slice(0, n - 1) + "…" : one;
}

export function runToView(r: RunRecord): RunView {
  const usage = parseUsageFromStdout(r.stdout);
  const costUsd = usage ? estimateCost(usage, r.model) : 0;
  const pass = r.checkPass !== null && r.checkPass !== undefined ? r.checkPass : r.status === "completed" && r.exitCode === 0;
  const reason = r.checkReason ?? snippet(r.stdout || r.stderr || (r.status === "timeout" ? "timed out" : `exit ${r.exitCode ?? "error"}`));
  return {
    id: r.id ?? null,
    taskName: r.taskName,
    harness: r.harness,
    model: r.model,
    pass,
    status: r.status,
    exitCode: r.exitCode,
    durationMs: r.durationMs,
    costUsd,
    reason,
    createdAt: r.createdAt,
  };
}

function fmtMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function fmtUsd(n: number): string {
  return `$${n.toFixed(4)}`;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function renderDashboard(runs: RunView[]): string {
  const total = runs.length;
  const passed = runs.filter((r) => r.pass).length;
  const totalCost = runs.reduce((s, r) => s + r.costUsd, 0);
  const totalMs = runs.reduce((s, r) => s + r.durationMs, 0);
  const rows = runs.map((r) => `
    <tr>
      <td>${esc(r.taskName)}</td>
      <td>${esc(r.harness)}</td>
      <td>${esc(r.model)}</td>
      <td><span class="badge ${r.pass ? "pass" : "fail"}">${r.pass ? "PASS" : "FAIL"}</span></td>
      <td>${fmtUsd(r.costUsd)}</td>
      <td>${fmtMs(r.durationMs)}</td>
      <td class="reason">${esc(r.reason)}</td>
      <td class="muted">${esc(r.createdAt)}</td>
    </tr>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AgentScorecard</title>
<style>
  :root { color-scheme: dark; }
  body { font-family: system-ui, sans-serif; background: #0f1420; color: #e6e9f0; margin: 0; padding: 2rem; }
  h1 { font-size: 1.6rem; margin: 0 0 1rem; }
  .stats { display: flex; gap: 1rem; margin-bottom: 1.5rem; flex-wrap: wrap; }
  .stat { background: #1a2133; border-radius: 10px; padding: 0.8rem 1.2rem; min-width: 120px; }
  .stat .v { font-size: 1.4rem; font-weight: 700; }
  .stat .k { font-size: 0.75rem; color: #8b93a7; text-transform: uppercase; letter-spacing: 0.05em; }
  table { width: 100%; border-collapse: collapse; background: #141a29; border-radius: 10px; overflow: hidden; }
  th, td { text-align: left; padding: 0.55rem 0.7rem; border-bottom: 1px solid #232b40; font-size: 0.85rem; }
  th { background: #1a2133; color: #9aa3b8; text-transform: uppercase; font-size: 0.7rem; letter-spacing: 0.05em; }
  .badge { padding: 0.15rem 0.5rem; border-radius: 999px; font-size: 0.7rem; font-weight: 700; }
  .badge.pass { background: #123f2a; color: #4ade80; }
  .badge.fail { background: #451a1a; color: #f87171; }
  .reason { max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #b8c0d4; }
  .muted { color: #6b7488; font-size: 0.75rem; }
  .empty { color: #8b93a7; padding: 2rem; text-align: center; }
</style>
</head>
<body>
<h1>AgentScorecard</h1>
<div class="stats">
  <div class="stat"><div class="v">${total}</div><div class="k">Runs</div></div>
  <div class="stat"><div class="v">${passed}/${total}</div><div class="k">Passed</div></div>
  <div class="stat"><div class="v">${fmtUsd(totalCost)}</div><div class="k">Total cost</div></div>
  <div class="stat"><div class="v">${fmtMs(totalMs)}</div><div class="k">Total time</div></div>
</div>
${total === 0 ? '<div class="empty">No runs yet. Run <code>agentscorecard run &lt;task&gt;</code> first.</div>' : `<table>
<thead><tr><th>Task</th><th>Harness</th><th>Model</th><th>Result</th><th>Cost</th><th>Time</th><th>Reason</th><th>Created</th></tr></thead>
<tbody>${rows}</tbody>
</table>`}
</body>
</html>`;
}

export function createApp(dbPath: string): Express {
  const app = express();
  app.get("/", (_req, res) => {
    const db = openDb(dbPath);
    try {
      const runs = listRuns(db).map(runToView);
      res.type("html").send(renderDashboard(runs));
    } finally {
      db.close();
    }
  });
  app.get("/api/runs", (_req, res) => {
    const db = openDb(dbPath);
    try {
      res.json(listRuns(db).map(runToView));
    } finally {
      db.close();
    }
  });
  app.get("/api/tasks", (_req, res) => {
    const db = openDb(dbPath);
    try {
      const runs = listRuns(db);
      const tasks = new Map<string, { taskName: string; runs: number; passed: number }>();
      for (const r of runs) {
        const v = runToView(r);
        const t = tasks.get(v.taskName) ?? { taskName: v.taskName, runs: 0, passed: 0 };
        t.runs++;
        if (v.pass) t.passed++;
        tasks.set(v.taskName, t);
      }
      res.json([...tasks.values()]);
    } finally {
      db.close();
    }
  });
  return app;
}
