import type { Cell, Task } from "./task.js";
import { parseUsageFromStdout, type TokenUsage } from "./cost.js";

// Harness adapter interface: builds the CLI command for a cell and can parse
// token usage from harness stdout. Adapters are pure/sync so they are easy to
// unit test and to wrap as plugins.
export interface HarnessAdapter {
  name: string;
  buildCommand(cell: Cell, task: Task, workspace: string): string;
  parseUsage(stdout: string): TokenUsage | null;
}

function shellQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

export const claudeCodeAdapter: HarnessAdapter = {
  name: "claude-code",
  buildCommand: (cell, task) =>
    `claude --model ${shellQuote(cell.model)} --prompt ${shellQuote(task.prompt)}`,
  parseUsage: (stdout) => parseUsageFromStdout(stdout),
};

export const codexAdapter: HarnessAdapter = {
  name: "codex",
  buildCommand: (cell, task) =>
    `codex exec --model ${shellQuote(cell.model)} ${shellQuote(task.prompt)}`,
  parseUsage: (stdout) => parseUsageFromStdout(stdout),
};

export const shellAdapter: HarnessAdapter = {
  name: "shell",
  buildCommand: (cell, task) =>
    `${cell.harness} --model ${shellQuote(cell.model)} --prompt ${shellQuote(task.prompt)}`,
  parseUsage: (stdout) => parseUsageFromStdout(stdout),
};

const ADAPTERS: Record<string, HarnessAdapter> = {
  "claude-code": claudeCodeAdapter,
  "claude": claudeCodeAdapter,
  "codex": codexAdapter,
  "shell": shellAdapter,
};

export function getAdapter(harness: string): HarnessAdapter {
  return ADAPTERS[harness.toLowerCase()] ?? shellAdapter;
}

export function buildHarnessCommand(cell: Cell, task: Task, workspace: string): string {
  return getAdapter(cell.harness).buildCommand(cell, task, workspace);
}
