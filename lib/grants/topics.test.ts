import { describe, expect, it } from "vitest";
import { isMentalHealth, parseTopic } from "@/lib/grants/topics";

describe("grant topics", () => {
  it("marks mental-health grants from the title or the description", () => {
    expect(isMentalHealth("Family Therapy Access Grants", null)).toBe(true);
    expect(isMentalHealth("Community Safety Fund", "Supports behavioral health services for children.")).toBe(true);
    expect(isMentalHealth("Youth Programs", "Trauma-informed counseling for foster families")).toBe(true);
  });
  it("leaves unrelated grants and the medical or legal senses of the same words out", () => {
    expect(isMentalHealth("Road Repair Fund", "Funds bridges and culverts.")).toBe(false);
    expect(isMentalHealth("Rehab Equipment", "Physical therapy clinics and trauma center upgrades.")).toBe(false);
    expect(isMentalHealth("Debt Help", "Financial counseling for adults.")).toBe(false);
  });
  it("reads the topic from the query value and ignores everything else", () => {
    expect(parseTopic("mental-health")).toBe("mental-health");
    expect(parseTopic("nope")).toBeNull();
    expect(parseTopic(["mental-health", "x"])).toBeNull();
    expect(parseTopic(undefined)).toBeNull();
    for (const key of ["constructor", "toString", "__proto__", "hasOwnProperty"]) expect(parseTopic(key)).toBeNull();
  });
});
