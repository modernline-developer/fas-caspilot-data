import { describe, expect, it } from 'vitest';
import { loginRefusal } from './login-guard';

const req = (headers: Record<string, string>, url = 'https://fas.example.test/api/auth/login') =>
  ({ url, headers: { get: (n: string) => headers[n.toLowerCase()] ?? null } });
const JSON_TYPE = { 'content-type': 'application/json' };

describe('loginRefusal (#84 login CSRF)', () => {
  it('accepts a same-origin JSON post, with or without a charset and with or without an Origin header', () => {
    expect(loginRefusal(req({ ...JSON_TYPE, origin: 'https://fas.example.test', host: 'fas.example.test' }))).toBeNull();
    expect(loginRefusal(req({ 'content-type': 'application/json; charset=utf-8', origin: 'https://FAS.example.test', host: 'fas.example.test' }))).toBeNull();
    expect(loginRefusal(req({ ...JSON_TYPE, host: 'fas.example.test' }))).toBeNull();
    expect(loginRefusal(req({ ...JSON_TYPE, origin: 'https://fas.example.test', 'x-forwarded-host': 'fas.example.test', host: 'internal:3000' }))).toBeNull();
    expect(loginRefusal(req({ ...JSON_TYPE, origin: 'http://127.0.0.1:3000' }, 'http://127.0.0.1:3000/api/auth/login'))).toBeNull();
  });

  it('refuses form and text bodies a cross-site page can send without a preflight (415)', () => {
    for (const t of ['application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'text/plain', '']) {
      expect(loginRefusal(req({ 'content-type': t, origin: 'https://fas.example.test', host: 'fas.example.test' })), t).toBe(415);
    }
    expect(loginRefusal(req({ origin: 'https://fas.example.test', host: 'fas.example.test' }))).toBe(415);
  });

  it('refuses a JSON post from another origin, a look-alike host, or an opaque origin (403)', () => {
    for (const origin of ['https://evil.example', 'https://fas.example.test.evil.example', 'http://fas.example.test:8080', 'null']) {
      expect(loginRefusal(req({ ...JSON_TYPE, origin, host: 'fas.example.test' })), origin).toBe(403);
    }
  });
});
