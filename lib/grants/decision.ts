/** Decisions FAS records on a grant's own page. A low fit score does not remove these: the program can be adjusted for a fund. */
export const GRANT_DECISIONS = [
  { status: "Reviewing", label: "Keep reviewing" },
  { status: "Pursuing", label: "Pursue" },
  { status: "Passed", label: "Pass" },
] as const;

export type GrantDecision = (typeof GRANT_DECISIONS)[number]["status"];

export const isGrantDecision = (v: string): v is GrantDecision => GRANT_DECISIONS.some((d) => d.status === v);
