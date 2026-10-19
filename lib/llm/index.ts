import 'server-only';
import { z } from 'zod';
import { callGemini, ProviderHttpError, type Provider, type ProviderResult } from './providers';

/** The one in-app LLM entry point (D-003): Gemini only, no fallback (George, 2026-10-18). Server-only.
 * Prompts carry public data and suppressed aggregates only, never FAS client rows (golden rules 2 and 5). */
export type { Provider } from './providers';

/** Why the attempt failed: the HTTP status, or a word. Never a key, a prompt or a response body. */
export type AttemptStatus = number | 'missing_key' | 'timeout' | 'network' | 'invalid_json' | 'invalid_schema';
export type LlmAttempt = { provider: Provider; status: AttemptStatus };

export type LlmMeta = {
  provider: Provider;
  model: string;
  /** Provider calls made, including the one that succeeded (a missing key makes no call). */
  attempts: number;
  input_tokens: number | null;
  output_tokens: number | null;
  latency_ms: number;
};

export class LlmError extends Error {
  readonly name = 'LlmError';
  constructor(readonly attempts: LlmAttempt[]) {
    super(`LLM call failed: ${attempts.map((a) => `${a.provider} ${a.status}`).join(', ')}`);
  }
}

export type GenerateJsonInput<T extends z.ZodType> = { system: string; prompt: string; schema: T; timeoutMs?: number };

export const DEFAULT_TIMEOUT_MS = 30_000;
/** Gemini answers these when the key, model or request is wrong: retrying cannot help. */
const CONFIG_STATUSES = new Set([400, 401, 403]);

export async function generateJson<T extends z.ZodType>(input: GenerateJsonInput<T>): Promise<{ data: z.infer<T>; meta: LlmMeta }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new LlmError([{ provider: 'gemini', status: 'missing_key' }]);
  const started = Date.now();
  const jsonSchema = z.toJSONSchema(input.schema) as Record<string, unknown>;
  delete jsonSchema.$schema; // Gemini's response schema takes the body only
  const outcome = await attempt(key, input, jsonSchema);
  if ('data' in outcome) {
    const { result, data } = outcome;
    const meta: LlmMeta = {
      provider: 'gemini',
      model: result.model,
      attempts: 1,
      input_tokens: result.inputTokens,
      output_tokens: result.outputTokens,
      latency_ms: Date.now() - started,
    };
    return { data, meta };
  }
  const kind = CONFIG_STATUSES.has(outcome.status as number) ? 'config error' : 'failed';
  console.warn(`[llm] gemini ${kind}: ${outcome.status}`);
  throw new LlmError([{ provider: 'gemini', status: outcome.status }]);
}

async function attempt<T extends z.ZodType>(
  key: string,
  input: GenerateJsonInput<T>,
  jsonSchema: Record<string, unknown>,
): Promise<{ result: ProviderResult; data: z.infer<T> } | { status: AttemptStatus }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  let result: ProviderResult;
  try {
    result = await callGemini(key, { system: input.system, prompt: input.prompt, jsonSchema, signal: controller.signal });
  } catch (err) {
    if (err instanceof ProviderHttpError) return { status: err.status };
    if (err instanceof SyntaxError) return { status: 'invalid_json' };
    return { status: controller.signal.aborted ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripFence(result.text));
  } catch {
    return { status: 'invalid_json' };
  }
  const checked = input.schema.safeParse(parsed);
  return checked.success ? { result, data: checked.data } : { status: 'invalid_schema' };
}

/** A model can wrap JSON in a ```json fence even in JSON mode. */
function stripFence(text: string): string {
  const m = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/.exec(text);
  return m ? m[1] : text;
}
