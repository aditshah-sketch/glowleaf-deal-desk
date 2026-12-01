// Thin Gemini wrapper. Structured JSON output, hard timeout, one retry on a
// fallback model, and `null` on any failure so callers fall back to code.
import { config } from "./config";

type GenAI = import("@google/genai").GoogleGenAI;
let client: GenAI | null = null;

/** Test hook: replace the model call entirely. */
export type AiImpl = (req: AiRequest) => Promise<unknown>;
let override: AiImpl | null = null;
export function setAiImpl(fn: AiImpl | null) {
  override = fn;
}

export interface AiRequest {
  task: "classify" | "compose";
  system: string;
  user: string;
  schema: Record<string, unknown>;
  temperature: number;
  timeoutMs: number;
  retries: number;
}

async function getClient(): Promise<GenAI> {
  if (!client) {
    const { GoogleGenAI } = await import("@google/genai");
    client = new GoogleGenAI({ apiKey: config.geminiApiKey });
  }
  return client;
}

async function callOnce(model: string, req: AiRequest): Promise<unknown> {
  const ai = await getClient();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), req.timeoutMs);
  try {
    const res = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text: req.user }] }],
      config: {
        systemInstruction: req.system,
        temperature: req.temperature,
        responseMimeType: "application/json",
        responseJsonSchema: req.schema,
        abortSignal: ctrl.signal,
        maxOutputTokens: 2048,
      },
    });
    const text = res.text ?? "";
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

export async function generateJson(req: AiRequest): Promise<unknown | null> {
  if (override) {
    try {
      return await override(req);
    } catch {
      return null;
    }
  }
  if (config.aiDisabled) return null;
  const models = [config.geminiModel, config.geminiFallbackModel].slice(0, 1 + Math.max(0, req.retries));
  for (const model of models) {
    try {
      return await callOnce(model, req);
    } catch (e) {
      // Log only the error class, never content.
      console.warn(`[ai] ${req.task} failed on ${model}: ${(e as Error)?.name ?? "Error"} ${(e as { status?: number })?.status ?? ""}`);
    }
  }
  return null;
}
