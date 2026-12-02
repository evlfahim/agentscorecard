import { describe, it, expect } from "vitest";
import { hello, VERSION } from "../src/index.js";

describe("smoke", () => {
  it("exports hello and VERSION", () => {
    expect(hello()).toBe("agentscorecard");
    expect(VERSION).toBe("0.1.0");
  });
});
