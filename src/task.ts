import { z } from "zod";
import { readFile } from "node:fs/promises";
import { parse as parseYaml } from "yaml";

export const checkSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("command"), command: z.string().min(1) }),
  z.object({ type: z.literal("file"), path: z.string().min(1), contains: z.string().optional() }),
  z.object({ type: z.literal("llm-judge"), criteria: z.string().min(1) }),
  z.object({ type: z.literal("judge"), criteria: z.string().min(1) }).transform((c) => ({ type: "llm-judge" as const, criteria: c.criteria })),
]);

export const cellSchema = z.object({
  harness: z.string().min(1),
  model: z.string().min(1),
});

export const taskSchema = z.object({
  name: z.string().min(1),
  prompt: z.string().min(1),
  matrix: z.array(cellSchema).min(1),
  check: checkSchema,
  timeoutSeconds: z.number().positive().optional(),
});

export type Check = z.infer<typeof checkSchema>;
export type Cell = z.infer<typeof cellSchema>;
export type Task = z.infer<typeof taskSchema>;

export function validateTask(data: unknown): Task {
  return taskSchema.parse(data);
}

export async function loadTask(path: string): Promise<Task> {
  const raw = await readFile(path, "utf8");
  const data = path.endsWith(".json") ? JSON.parse(raw) : parseYaml(raw);
  return validateTask(data);
}
