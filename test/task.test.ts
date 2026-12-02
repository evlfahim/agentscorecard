import { describe, it, expect } from "vitest";
import { validateTask, loadTask } from "../src/task.js";

const good = {
  name: "t",
  prompt: "do it",
  matrix: [{ harness: "shell", model: "default" }],
  check: { type: "command", command: "true" },
};

describe("task schema", () => {
  it("validates a good task", () => {
    const t = validateTask(good);
    expect(t.name).toBe("t");
    expect(t.check.type).toBe("command");
  });

  it("rejects a bad task", () => {
    expect(() => validateTask({ name: "", prompt: "x", matrix: [], check: { type: "bogus" } })).toThrow();
  });

  it("loads the sample task file", async () => {
    const t = await loadTask("tasks/sample.yaml");
    expect(t.name).toBe("hello-world");
    expect(t.check.type).toBe("file");
  });
});

describe("judge alias", () => {
  it("accepts 'judge' and normalizes to llm-judge", () => {
    const t = validateTask({ name: "t", prompt: "p", matrix: [{ harness: "h", model: "m" }], check: { type: "judge", criteria: "looks good" } });
    expect(t.check).toEqual({ type: "llm-judge", criteria: "looks good" });
  });
});
