import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// F-505 (#457): the weekly grant digest stays switched off in the repo export until George approves sending
// (human_gate: george-before-send). Reads the JSON only; nothing is imported into n8n and nothing is sent.
type Node = { type: string; parameters?: Record<string, unknown>; credentials?: Record<string, Record<string, unknown>> };
const PATH = 'n8n/grants-digest-weekly.json';
const text = readFileSync(PATH, 'utf8');
const wf = JSON.parse(text) as { active: unknown; nodes: Node[] };

const strings = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];

describe(`${PATH} (F-505)`, () => {
  it('is exported inactive', () => {
    expect(wf.active).toBe(false);
  });

  it('starts only on a schedule: no webhook trigger and no webhook URL anywhere', () => {
    expect(wf.nodes.filter((n) => /trigger/i.test(n.type)).map((n) => n.type)).toEqual(['n8n-nodes-base.scheduleTrigger']);
    expect(wf.nodes.some((n) => /webhook/i.test(n.type))).toBe(false);
    expect(text).not.toMatch(/\/webhook(-test)?\//i);
    expect(text).not.toMatch(/hooks\.|webhookId/i);
  });

  it('carries no secret: credentials by reference only, no inline auth headers, tokens or $env', () => {
    for (const node of wf.nodes) {
      for (const ref of Object.values(node.credentials ?? {})) expect(Object.keys(ref).sort()).toEqual(['id', 'name']);
      const params = JSON.stringify(node.parameters ?? {});
      expect(params, node.type).not.toMatch(/authorization|bearer|password|api[_-]?key|secret|token/i);
    }
    expect(text).not.toContain('$env');
    expect(text).not.toMatch(/\b(?:sk|pk|ghp|gho|eyJ)[A-Za-z0-9_-]{16,}/);
    const urls = strings(wf.nodes.map((n) => n.parameters)).filter((s) => /^https?:\/\//.test(s));
    for (const url of urls) expect(new URL(url).search, url).toBe('');
  });
});
