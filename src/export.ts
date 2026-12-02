import type { Scorecard } from "./scorecard.js";
import { renderMarkdown } from "./scorecard.js";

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

export function renderHtml(sc: Scorecard): string {
  const rows = sc.cells.map((c) => `
      <tr>
        <td>${esc(c.harness)}</td>
        <td>${esc(c.model)}</td>
        <td><span class="badge ${c.pass ? "pass" : "fail"}">${c.pass ? "PASS" : "FAIL"}</span></td>
        <td>${fmtUsd(c.costUsd)}</td>
        <td>${fmtMs(c.durationMs)}</td>
        <td class="reason">${esc(c.reason)}</td>
      </tr>`).join("");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AgentScorecard: ${esc(sc.taskName)}</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ui-sans-serif, system-ui, sans-serif; background: #0f1115; color: #e6e8ee; }
  main { max-width: 1100px; margin: 0 auto; padding: 32px 20px 64px; }
  h1 { font-size: 1.6rem; margin: 0 0 4px; }
  .sub { color: #9aa0ad; margin: 0 0 24px; font-size: 0.85rem; }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
  .stat { background: #171a21; border: 1px solid #262b36; border-radius: 10px; padding: 14px; }
  .stat .k { color: #9aa0ad; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.06em; }
  .stat .v { font-size: 1.35rem; font-weight: 700; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; background: #171a21; border: 1px solid #262b36; border-radius: 10px; overflow: hidden; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #262b36; font-size: 0.85rem; }
  th { color: #9aa0ad; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.06em; }
  tr:last-child td { border-bottom: none; }
  .badge { padding: 2px 8px; border-radius: 999px; font-size: 0.72rem; font-weight: 700; }
  .badge.pass { background: #123a24; color: #4ade80; }
  .badge.fail { background: #3a1a1a; color: #f87171; }
  .reason { color: #c3c8d2; max-width: 420px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  footer { margin-top: 24px; color: #6b7280; font-size: 0.75rem; }
</style>
</head>
<body>
<main>
  <h1>${esc(sc.taskName)}</h1>
  <p class="sub">Scorecard · generated ${esc(sc.generatedAt)}</p>
  <div class="stats">
    <div class="stat"><div class="k">Pass rate</div><div class="v">${sc.passed}/${sc.total}</div></div>
    <div class="stat"><div class="k">Pass %</div><div class="v">${(sc.passRate * 100).toFixed(1)}%</div></div>
    <div class="stat"><div class="k">Total cost</div><div class="v">${fmtUsd(sc.totalCostUsd)}</div></div>
    <div class="stat"><div class="k">Total time</div><div class="v">${fmtMs(sc.totalDurationMs)}</div></div>
  </div>
  <table>
    <thead><tr><th>Harness</th><th>Model</th><th>Result</th><th>Cost</th><th>Time</th><th>Reason</th></tr></thead>
    <tbody>${rows}
    </tbody>
  </table>
  <footer>AgentScorecard · local-first agent benchmark</footer>
</main>
</body>
</html>
`;
}

export function renderSingleFileReport(sc: Scorecard): string {
  return renderHtml(sc);
}

export function exportScorecard(sc: Scorecard): { markdown: string; html: string } {
  return { markdown: renderMarkdown(sc), html: renderHtml(sc) };
}
