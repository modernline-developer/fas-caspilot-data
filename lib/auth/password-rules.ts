/** Mirrors the fas-dev Supabase Auth password policy (George, 2026-10-18): 12+ characters with lower, upper, digit and symbol. */
export const MIN_PASSWORD_LENGTH = 12;

/** Supabase's symbol set for the "symbol required" policy. */
export const PASSWORD_SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";

export type PasswordRuleId = 'length' | 'lowercase' | 'uppercase' | 'digit' | 'symbol';
export type PasswordRule = { id: PasswordRuleId; label: string; test: (p: string) => boolean };

const has = (p: string, chars: string) => [...p].some((c) => chars.includes(c));

export const PASSWORD_RULES: readonly PasswordRule[] = [
  { id: 'length', label: `At least ${MIN_PASSWORD_LENGTH} characters`, test: (p) => [...p].length >= MIN_PASSWORD_LENGTH },
  { id: 'lowercase', label: 'A lowercase letter (a–z)', test: (p) => has(p, 'abcdefghijklmnopqrstuvwxyz') },
  { id: 'uppercase', label: 'An uppercase letter (A–Z)', test: (p) => has(p, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') },
  { id: 'digit', label: 'A number (0–9)', test: (p) => has(p, '0123456789') },
  { id: 'symbol', label: 'A symbol, such as ! @ # $ or ?', test: (p) => has(p, PASSWORD_SYMBOLS) },
];

export function validatePassword(p: string): { valid: boolean; failed: PasswordRuleId[] } {
  const failed = PASSWORD_RULES.filter((rule) => !rule.test(p)).map((rule) => rule.id);
  return { valid: failed.length === 0, failed };
}
