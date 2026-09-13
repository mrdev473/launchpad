import { describe, expect, it, vi } from "vitest";
import { explainSimulationError } from "../lib/simulation-error";

describe("explainSimulationError", () => {
  it("explains an unfunded wallet", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(explainSimulationError("AccountNotFound", [])).toMatch(/no SOL/);
  });

  it("computes the shortfall from insufficient-lamports logs", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const msg = explainSimulationError({ InstructionError: [0, "Custom"] }, [
      "Transfer: insufficient lamports 500000000, need 1500000000",
    ]);
    expect(msg).toMatch(/1\.000 SOL short/);
  });
});
