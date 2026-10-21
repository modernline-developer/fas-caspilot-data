import { describe, expect, it } from "vitest";
import { GRANT_DECISIONS, isGrantDecision } from "./decision";

describe("grant decisions", () => {
  it("accepts the three decisions and rejects anything else", () => {
    expect(GRANT_DECISIONS.map((d) => d.status)).toEqual(["Reviewing", "Pursuing", "Passed"]);
    for (const d of GRANT_DECISIONS) expect(isGrantDecision(d.status)).toBe(true);
    for (const v of ["", "pursuing", "Awarded", "Submitted", "New"]) expect(isGrantDecision(v)).toBe(false);
  });
});
