// Stand-ins for the outside world: Gemini, websites that misbehave, a mail server and the tunnel to the engine.
// A marker in the task text, such as [ai=429], chooses what happens, so many tests can run at the same time.
import { createServer, request as httpRequest } from "node:http";
import { createServer as createTcpServer } from "node:net";
import { PORTS, SITE } from "./env.mjs";

export const state = { tunnel: "pass", smtp: "ok", calls: {}, mails: [], engineOf: new Map() };
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const PASSED = { status: "passed", summary: "Both prices match the page.", issues: [], more_work: "" };

function answer(kind, prompt) {
  const has = (marker) => prompt.includes(marker);
  if (kind === "QuickPlan") {
    const needsBrowser = has("[click]");
    return { needsBrowser, reason: needsBrowser ? "A button has to be pressed." : "", objective: "Read the page", steps: ["Open the page"], successCriteria: ["Answer found"], urls: ["https://example.com/"] };
  }
  if (kind === "QuickAnswer") return { status: "done", reason: "", readNext: [], report: "The page is called Example Domain.", columns: [], rows: [], usedPages: [1] };
  if (kind === "QuickVerdict") return { status: "passed", summary: "The title matches the page.", issues: [] };
  if (kind === "Plan") return { objective: "List the bikes", steps: ["Open the shop", "Read the prices"], success_criteria: ["Every bike has a price"], fields: has("[loop]") || has("[obstacle]") ? [] : ["name", "price"] };
  if (kind === "Extraction") return { records: [["Alpha", "499 EUR"], ["Beta", "899 EUR"]].map(([name, price]) => ({ values: [{ name: "name", value: name }, { name: "price", value: price }] })), note: "Found them." };
  if (kind === "Report") return { markdown: has("[obstacle]") ? "The site did not let the agent in." : "The shop lists **two bikes**." };
  if (kind === "Verdict") {
    if (has("[obstacle]")) return { status: "failed", summary: "The site showed a CAPTCHA or refused access, so the task could not be done.", issues: ["Access refused"], more_work: "" };
    if (has("[loop]")) return { status: "partial", summary: "Only part of the task was done.", issues: ["Stopped early"], more_work: "" };
    return PASSED;
  }
  const step = { reasoning: "because", action: "finish", element: null, text: null, url: null, submit: false, consequential: false, description: "Finish" };
  if (has("[loop]")) return { ...step, action: "wait", description: "Wait for the page" };
  if (has("No data has been extracted yet") && !has("[obstacle]")) return { ...step, action: "extract", description: "Copy the prices" };
  return step;
}

function kindOf(config) {
  const text = JSON.stringify(config);
  const found = [["needsBrowser", "QuickPlan"], ["readNext", "QuickAnswer"], ["success_criteria", "Plan"], ["consequential", "Decision"], ["records", "Extraction"], ["more_work", "Verdict"], ["markdown", "Report"]].find(([key]) => text.includes(`"${key}"`));
  return found?.[1] ?? "QuickVerdict";
}

async function gemini(body, response) {
  const { contents, generationConfig } = JSON.parse(body);
  const prompt = contents.flatMap((c) => c.parts.map((p) => p.text ?? "")).join("\n");
  const kind = kindOf(generationConfig);
  const id = prompt.match(/\[id=([\w-]+)\]/)?.[1] ?? "none";
  (state.calls[id] ??= []).push({ at: Date.now(), kind });
  const mode = prompt.match(/\[ai=(\w+)\]/)?.[1];
  const send = (status, json) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(json));
  const fail = (code, status, message) => send(code, { error: { code, message, status } });
  if (mode === "429") return fail(429, "RESOURCE_EXHAUSTED", "You exceeded your current quota.");
  if (mode === "once429" && state.calls[id].length === 1) return fail(429, "RESOURCE_EXHAUSTED", "You exceeded your current quota.");
  if (mode === "401") return fail(401, "UNAUTHENTICATED", "Request had invalid authentication credentials.");
  if (mode === "badkey") return fail(400, "INVALID_ARGUMENT", "API key not valid. Please pass a valid API key."); // what Gemini really sends for a wrong key
  if (mode === "500") return fail(500, "INTERNAL", "An internal error has occurred.");
  if (mode === "hang") return; // never answers
  const slow = Number(prompt.match(/\[slow=(\d+)\]/)?.[1] ?? 0);
  if (slow && ["Decision", "QuickAnswer"].includes(kind)) await pause(slow * 1000);
  send(200, { candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(answer(kind, prompt)) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, totalTokenCount: 120 } });
}

function website(path, response) {
  const page = (html, status = 200) => response.writeHead(status, { "content-type": "text/html" }).end(`<!doctype html>${html}`);
  if (path === "/captcha") return page("<title>Are you human?</title><h1>Verify you are human</h1><p>Complete the CAPTCHA to continue.</p>");
  if (path === "/blocked") return page("<title>Access denied</title><h1>403 Forbidden</h1><p>Automated access is not allowed.</p>", 403);
  if (path === "/never") return; // accepts the connection and never answers
  if (path === "/drip") return void response.writeHead(200, { "content-type": "text/html" }).write("<!doctype html><title>Slow</title><h1>Loading</h1>"); // starts, never ends
  return page("<title>Bikes</title><h1>Bikes</h1><ul><li>Alpha 499 EUR</li><li>Beta 899 EUR</li></ul>");
}

async function read(request) {
  let body = "";
  for await (const chunk of request) body += chunk;
  return body;
}

/** The tunnel in front of the engine, like ngrok: "pass", "offline" (ngrok's own 404 page), "refuse", "hang" or "asleep" (a free host that takes 12 seconds to wake up). Tasks marked [engine=b] go to the second engine. */
async function tunnel(request, response) {
  const body = await read(request);
  if (state.tunnel === "hang") return;
  if (state.tunnel === "asleep") {
    setTimeout(() => { state.tunnel = "pass"; }, 12_000);
    state.tunnel = "waking";
  }
  if (state.tunnel === "waking") return response.writeHead(502, { "content-type": "text/html" }).end("<!doctype html><title>Bad Gateway</title>");
  if (state.tunnel === "refuse") return request.socket.destroy();
  if (state.tunnel === "offline") return response.writeHead(404, { "content-type": "text/html" }).end("<!doctype html><title>ngrok</title>The endpoint is offline. ERR_NGROK_3200");
  const id = request.url.match(/[a-f0-9]{24}/)?.[0] ?? (body.startsWith("{") ? JSON.parse(body).taskId : null);
  if (body.includes("[engine=b]")) state.engineOf.set(id, PORTS.engineB);
  const upstream = httpRequest({ host: "127.0.0.1", port: state.engineOf.get(id) ?? PORTS.engineA, path: request.url, method: request.method, headers: request.headers }, (r) => {
    response.writeHead(r.statusCode, r.headers);
    r.pipe(response);
  });
  upstream.on("error", () => !response.headersSent && response.writeHead(404, { "content-type": "text/html" }).end("ERR_NGROK_8012")); // the tunnel is up, the engine is not
  upstream.end(body);
}

function mailServer(socket) {
  if (state.smtp === "down") return socket.destroy();
  let data = null;
  socket.on("error", () => {});
  socket.write("220 test\r\n");
  socket.on("data", (chunk) => {
    for (const line of chunk.toString().split("\r\n").slice(0, -1)) {
      if (data !== null) {
        if (line === ".") { state.mails.push(data); data = null; socket.write("250 ok\r\n"); } else data += `${line}\n`;
      } else if (/^DATA/i.test(line)) { data = ""; socket.write("354 go\r\n"); }
      else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
      else if (line) socket.write("250 ok\r\n");
    }
  });
}

export function startMocks() {
  createServer(async (request, response) => {
    if (request.method === "POST" && request.url.includes(":generateContent")) await gemini(await read(request), response);
    else website(new URL(request.url, SITE).pathname, response);
  }).listen(PORTS.mock, "127.0.0.1");
  createServer(tunnel).listen(PORTS.tunnel, "127.0.0.1");
  createTcpServer(mailServer).listen(PORTS.smtp, "127.0.0.1");
}
