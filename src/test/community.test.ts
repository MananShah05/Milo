import { describe, expect, it } from "vitest";

import { handleProblem } from "@/community/shared";

describe("community handles", () => {
  it("accepts safe handles and refuses reserved, short, long or contact-like ones", () => {
    expect(handleProblem("ria_goes_out")).toBeNull();
    expect(handleProblem("ab")).not.toBeNull();
    expect(handleProblem("a".repeat(21))).not.toBeNull();
    expect(handleProblem("ria@example.com")).not.toBeNull();
    expect(handleProblem("ria goes")).not.toBeNull();
    expect(handleProblem("9876543210")).not.toBeNull();
    expect(handleProblem("admin")).not.toBeNull();
    expect(handleProblem("support")).not.toBeNull();
  });
});
