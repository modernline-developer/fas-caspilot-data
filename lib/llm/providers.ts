import 'server-only';

/** The provider call behind `generateJson` (lib/llm/index.ts). Callers never import this file (D-003). */
export type Provider = 'gemini';

export type ProviderRequest = {
  system: string;
  prompt: string;
  jsonSchema: Record<string, unknown>;
  signal: AbortSignal;
};

export type ProviderResult = { model: string; text: string; inputTokens: number | null; outputTokens: number | null };

/** A provider HTTP failure. Carries the status only: never the key, the prompt or the response body. */
export class ProviderHttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
};

export async function callGemini(key: string, req: ProviderRequest): Promise<ProviderResult> {
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: req.system }] },
      contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: req.jsonSchema },
    }),
    signal: req.signal,
  });
  if (!res.ok) throw new ProviderHttpError(res.status);
  const body = (await res.json()) as GeminiResponse;
  const text = (body.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
  const usage = body.usageMetadata;
  return { model, text, inputTokens: usage?.promptTokenCount ?? null, outputTokens: usage?.candidatesTokenCount ?? null };
}
