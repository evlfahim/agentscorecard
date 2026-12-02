import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Check, Task } from "./task.js";
import type { RunCellResult } from "./runner.js";

export interface CheckResult {
  pass: boolean;
  reason: string;
}

function truncate(s: string, n = 200): string {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > n ? one.slice(0, n - 1) + "…" : one;
}

async function runCommandCheck(command: string, workspace: string, timeoutMs = 60_000): Promise<CheckResult> {
  const code = await new Promise<number | null>((resolve) => {
    const child = spawn(command, { cwd: workspace, shell: true, stdio: ["ignore", "pipe", "pipe"] });
    const timer = setTimeout(() => { try { child.kill("SIGKILL"); } catch {} }, timeoutMs);
    child.on("error", () => { clearTimeout(timer); resolve(null); });
    child.on("close", (c) => { clearTimeout(timer); resolve(c); });
  });
  if (code === 0) return { pass: true, reason: `check command passed (exit 0): ${truncate(command, 80)}` };
  return { pass: false, reason: `check command failed (exit ${code ?? "error"}): ${truncate(command, 80)}` };
}

async function runFileCheck(check: Extract<Check, { type: "file" }>, workspace: string): Promise<CheckResult> {
  const path = join(workspace, check.path);
  let content: string;
  try {
    content = await readFile(path, "utf8");
  } catch {
    return { pass: false, reason: `file not found: ${check.path}` };
  }
  if (check.contains === undefined) return { pass: true, reason: `file exists: ${check.path}` };
  if (content.includes(check.contains)) return { pass: true, reason: `file ${check.path} contains expected text` };
  return { pass: false, reason: `file ${check.path} missing expected text: "${truncate(check.contains, 60)}"` };
}

// Pluggable LLM-judge interface. The default is a deterministic stub; swap in a
// real judge (e.g., a harness call) via the `judge` option.
export interface LlmJudge {
  judge(criteria: string, run: RunCellResult): Promise<CheckResult> | CheckResult;
}

export const stubJudge: LlmJudge = {
  judge(criteria, run) {
    if (run.status !== "completed") return { pass: false, reason: `judge stub: run ${run.status}, not judged` };
    if (!run.stdout.trim()) return { pass: false, reason: `judge stub: empty output for criteria "${truncate(criteria, 60)}"` };
    return { pass: true, reason: `judge stub: output present for criteria "${truncate(criteria, 60)}"` };
  },
};

async function runLlmJudgeCheck(check: Extract<Check, { type: "llm-judge" }>, run: RunCellResult, judge: LlmJudge): Promise<CheckResult> {
  return judge.judge(check.criteria, run);
}

export interface RunCheckOptions {
  judge?: LlmJudge;
}

export async function runCheck(task: Task, run: RunCellResult, opts: RunCheckOptions = {}): Promise<CheckResult> {
  const check = task.check;
  switch (check.type) {
    case "command":
      return runCommandCheck(check.command, run.workspace);
    case "file":
      return runFileCheck(check, run.workspace);
    case "llm-judge":
      return runLlmJudgeCheck(check, run, opts.judge ?? stubJudge);
  }
}
