import "server-only";
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { env } from "@/lib/env";

const CALL_MS = 60_000;
const PAUSES = [1500, 4000]; // before the second and third try

export class ModelError extends Error {}

/** One call with a structured answer. Returns the checked answer and the tokens it used. */
export async function askGemini({ system, prompt, schema }, signal) {
  const { GEMINI_API_KEY, GEMINI_MODEL } = env();
  const { $schema, ...jsonSchema } = z.toJSONSchema(schema);
  void $schema;
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: jsonSchema },
  });
  let inputTokens = 0;
  let outputTokens = 0;
  for (let attempt = 0; ; attempt++) {
    const last = attempt === PAUSES.length;
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`, {
        method: "POST", body, cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(CALL_MS)]),
        headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
      });
      const json = await response.json().catch(() => null);
      if (response.ok) {
        const usage = json?.usageMetadata ?? {};
        inputTokens += usage.promptTokenCount ?? 0;
        outputTokens += (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
        const text = json?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "";
        return { answer: schema.parse(JSON.parse(text)), inputTokens, outputTokens };
      }
      console.error("[gemini]", response.status, json?.error?.status);
      if (response.status === 429) throw new ModelError("The free AI limit is used up for now. Try again later.");
      if (response.status < 500) throw new ModelError("The AI provider refused the request.");
    } catch (error) {
      if (error instanceof ModelError) throw error;
      signal.throwIfAborted();
      console.error("[gemini]", error.name); // no message: it may quote the page
    }
    if (last) throw new ModelError("The AI provider is overloaded or not answering. Try again in a few minutes.");
    await wait(PAUSES[attempt], undefined, { signal });
  }
}
