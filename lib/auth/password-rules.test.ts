import { describe, expect, it } from 'vitest';
import { MIN_PASSWORD_LENGTH, PASSWORD_RULES, PASSWORD_SYMBOLS, validatePassword } from './password-rules';

describe('validatePassword', () => {
  it('accepts a password that meets every rule, and lists the rules in checklist order', () => {
    expect(validatePassword('Abcdefgh1!xy')).toEqual({ valid: true, failed: [] });
    expect(MIN_PASSWORD_LENGTH).toBe(12);
    expect(PASSWORD_RULES.map((r) => r.id)).toEqual(['length', 'lowercase', 'uppercase', 'digit', 'symbol']);
  });

  it('fails length at 11 characters and passes at 12', () => {
    expect(validatePassword('Abcdefg1!xy')).toEqual({ valid: false, failed: ['length'] });
    expect(validatePassword('Abcdefg1!xyz').valid).toBe(true);
  });

  it('flags each missing character class on its own, and all five for an empty password', () => {
    expect(validatePassword('ABCDEFGH1!XY').failed).toEqual(['lowercase']);
    expect(validatePassword('abcdefgh1!xy').failed).toEqual(['uppercase']);
    expect(validatePassword('Abcdefghi!xy').failed).toEqual(['digit']);
    expect(validatePassword('Abcdefgh12xy').failed).toEqual(['symbol']);
    expect(validatePassword('').failed).toEqual(['length', 'lowercase', 'uppercase', 'digit', 'symbol']);
  });

  it("accepts each character of Supabase's symbol set", () => {
    expect([...PASSWORD_SYMBOLS]).toHaveLength(32);
    for (const symbol of PASSWORD_SYMBOLS) expect(validatePassword(`Abcdefgh12${symbol}x`).valid, symbol).toBe(true);
  });

  it('does not count spaces or non-ASCII characters as symbols or letters', () => {
    for (const other of [' ', 'é', '€']) expect(validatePassword(`Abcdefgh12${other}x`).failed, other).toEqual(['symbol']);
    expect(validatePassword('ÀBCDEFGH1!XY').failed).toEqual(['lowercase']);
  });
});
