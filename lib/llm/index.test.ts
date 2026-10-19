import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { generateJson, LlmError } from './index';
import { DEFAULT_GEMINI_MODEL } from './providers';

// Mocked fetch only: no real network, no real keys. The values below are fakes the tests look for in errors.
const GEMINI_KEY = 'test-gemini-key-SECRET';
const PROMPT = 'Public ACS rows for Weber County: poverty 11.2% (synthetic)';
const schema = z.object({ summary: z.string(), citations: z.array(z.string()) });
const good = { summary: 'Need is above the state median.', citations: ['acs5:2024:row-1'] };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const gemini = (text: string) =>
  json({ candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 7 } });

const fetchMock = vi.fn<typeof fetch>();
const urls = () => fetchMock.mock.calls.map(([u]) => String(u));
const input = { system: 'Cite stored rows only.', prompt: PROMPT, schema };

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('GEMINI_API_KEY', GEMINI_KEY);
  vi.stubEnv('GEMINI_MODEL', '');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('generateJson (F-508a)', () => {
  it('returns Gemini output validated, with meta, using JSON mode and a response schema', async () => {
    fetchMock.mockResolvedValueOnce(gemini(JSON.stringify(good)));
    const { data, meta } = await generateJson(input);
    expect(data).toEqual(good);
    expect(meta).toMatchObject({ provider: 'gemini', model: DEFAULT_GEMINI_MODEL, attempts: 1, input_tokens: 12, output_tokens: 7 });
    expect(meta.latency_ms).toBeGreaterThanOrEqual(0);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain(`models/${DEFAULT_GEMINI_MODEL}:generateContent`);
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe(GEMINI_KEY);
    const body = JSON.parse(String(init?.body));
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseJsonSchema).toMatchObject({ type: 'object', required: ['summary', 'citations'] });
  });

  it('defaults to a model that is still served (gemini-2.5-flash was retired, 2026-10-17)', () => {
    expect(DEFAULT_GEMINI_MODEL).toBe('gemini-3.8-flash');
  });

  it('honours GEMINI_MODEL', async () => {
    vi.stubEnv('GEMINI_MODEL', 'gemini-2.5-pro');
    fetchMock.mockResolvedValueOnce(gemini(JSON.stringify(good)));
    expect((await generateJson(input)).meta.model).toBe('gemini-2.5-pro');
    expect(urls()[0]).toContain('models/gemini-2.5-pro:generateContent');
  });

  it('accepts JSON wrapped in a ```json fence', async () => {
    fetchMock.mockResolvedValueOnce(gemini('```json\n' + JSON.stringify(good) + '\n```'));
    expect((await generateJson(input)).data).toEqual(good);
  });

  // D-003 (2026-10-18): Gemini only. Every failure is one clean LlmError after one call; nothing else is called.
  it.each([429, 500, 503])('a Gemini %i throws LlmError after one call, with no fallback', async (status) => {
    fetchMock.mockResolvedValueOnce(json({}, status));
    await expect(generateJson(input)).rejects.toMatchObject({ name: 'LlmError', attempts: [{ provider: 'gemini', status }] });
    expect(urls()).toHaveLength(1);
    expect(console.warn).toHaveBeenCalledWith(`[llm] gemini failed: ${status}`);
  });

  it.each([
    ['invalid JSON', '{"summary": "cut off', 'invalid_json'],
    ['JSON that fails the schema', JSON.stringify({ summary: 1 }), 'invalid_schema'],
  ])('%s throws LlmError', async (_label, text, status) => {
    fetchMock.mockResolvedValueOnce(gemini(text));
    await expect(generateJson(input)).rejects.toMatchObject({ attempts: [{ provider: 'gemini', status }] });
    expect(urls()).toHaveLength(1);
  });

  it('a network error throws LlmError', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(generateJson(input)).rejects.toMatchObject({ attempts: [{ provider: 'gemini', status: 'network' }] });
  });

  it.each([400, 401, 403])('treats a Gemini %i as a config error: logged by status, not retried', async (status) => {
    fetchMock.mockResolvedValueOnce(json({ error: { message: `bad key ${GEMINI_KEY}` } }, status));
    await expect(generateJson(input)).rejects.toBeInstanceOf(LlmError);
    expect(urls()).toHaveLength(1);
    expect(console.warn).toHaveBeenCalledWith(`[llm] gemini config error: ${status}`);
  });

  it('times out a hung Gemini call with LlmError', async () => {
    fetchMock.mockImplementationOnce(
      (_url, init) => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
    );
    await expect(generateJson({ ...input, timeoutMs: 20 })).rejects.toMatchObject({ attempts: [{ provider: 'gemini', status: 'timeout' }] });
    expect(console.warn).toHaveBeenCalledWith('[llm] gemini failed: timeout');
  });

  it('the LlmError carries no key, prompt or response body', async () => {
    fetchMock.mockResolvedValueOnce(json({ echo: PROMPT, key: GEMINI_KEY }, 429));
    const err = await generateJson(input).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmError);
    expect((err as LlmError).attempts).toEqual([{ provider: 'gemini', status: 429 }]);
    const exposed = [String(err), JSON.stringify(err), (err as Error).stack, JSON.stringify(vi.mocked(console.warn).mock.calls)].join('\n');
    for (const secret of [GEMINI_KEY, PROMPT, 'echo']) expect(exposed).not.toContain(secret);
  });

  it('throws LlmError without calling anything when GEMINI_API_KEY is missing', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const err = await generateJson(input).catch((e: unknown) => e);
    expect((err as LlmError).attempts).toEqual([{ provider: 'gemini', status: 'missing_key' }]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
