import { POST as register } from "@/app/api/auth/register/route";

const ORIGIN = "http://localhost:3000";

export async function call(handler, { method = "GET", path = "/", body, headers = {}, params = {} } = {}) {
  const request = new Request(`${ORIGIN}${path}`, {
    method,
    headers: { ...(method === "GET" ? {} : { origin: ORIGIN }), host: "localhost:3000", ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const response = await handler(request, { params: Promise.resolve(params) });
  const json = response.headers.get("content-type")?.includes("json") ? await response.json() : null;
  return { status: response.status, headers: response.headers, data: json?.data, error: json?.error && { code: json.error, message: json.message, fields: json.fields }, json };
}

export async function signUp(email = "pilot@example.com") {
  globalThis.cookieJar.clear();
  const { data } = await call(register, { method: "POST", body: { name: "Pilot", email, password: "correct-horse-1" } });
  return data;
}

/** Waits for everything passed to after(). */
export async function settled() {
  while (globalThis.afterWork.length) await globalThis.afterWork.shift();
}
