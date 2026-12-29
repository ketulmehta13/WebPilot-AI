import "server-only";
import { setTimeout as wait } from "node:timers/promises";
import { z } from "zod";
import { logError } from "@/lib/log";
import { env } from "@/lib/env";

const CALL_MS = 30_000;
const SLOW_MS = 12_000;
const TIMEOUTS = 2; // a service that stays silent twice is not going to answer
/** Before the second and third try. The free limit counts per minute, so it needs more patience than an overload. */
export const PAUSES = { overloaded: [1_500, 4_000], limit: [8_000, 25_000] };

export class ModelError extends Error {}

/** One call with a structured answer. Returns the checked answer and the tokens it used. `say` tells the user what takes so long. */
export async function askGemini({ system, prompt, schema }, signal, say = () => {}) {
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
  let timeouts = 0;
  for (let attempt = 0; ; attempt++) {
    let last = attempt === PAUSES.overloaded.length;
    let pauses = PAUSES.overloaded;
    const slow = setTimeout(say, SLOW_MS, "The AI is slow to answer. Still waiting");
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
      logError("[gemini]", response.status, json?.error?.status);
      const badKey = [401, 403].includes(response.status) || (response.status === 400 && /api key/i.test(json?.error?.message));
      if (badKey) throw new ModelError("The AI service did not accept WebPilot's API key. This has to be fixed on our side, your task is fine.");
      if (response.status === 429) {
        if (last) throw new ModelError("The free AI limit is used up for now. Try again in a few minutes.");
        pauses = PAUSES.limit;
        say("The AI limit is reached. Trying again in a moment");
      } else if (response.status < 500) throw new ModelError("The AI provider refused the request.");
    } catch (error) {
      if (error instanceof ModelError) throw error;
      signal.throwIfAborted();
      logError("[gemini]", error.name); // no message: it may quote the page
      if (error.name === "TimeoutError" && ++timeouts === TIMEOUTS) last = true;
    } finally {
      clearTimeout(slow);
    }
    if (last) throw new ModelError("The AI provider is overloaded or not answering. Try again in a few minutes.");
    await wait(pauses[attempt], undefined, { signal });
  }
}
