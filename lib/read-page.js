import "server-only";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import { parse } from "parse5";
import { blockedReason } from "./blocked-sites";

// Reads a public page without a browser. The address rules match python-agent/app/browser/policy.py.
const PORTS = new Set(["", "80", "443", "8080", "8443"]);
const MAX_BYTES = 3_000_000;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 15_000;

/** `browser`: a real browser might still manage this page. */
export class PageError extends Error {
  constructor(message, { browser = false } = {}) {
    super(message);
    this.browser = browser;
  }
}

const closed = new net.BlockList();
for (const [address, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24],
  ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 4], ["240.0.0.0", 4], ["168.63.129.16", 32],
]) closed.addSubnet(address, bits, "ipv4");
// The last three embed other addresses or are not in public use.
for (const [address, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]]) closed.addSubnet(address, bits, "ipv6");
const global6 = new net.BlockList();
global6.addSubnet("2000::", 3, "ipv6");

export function isPublicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return !closed.check(address, "ipv4");
  return family === 6 && global6.check(address, "ipv6") && !closed.check(address, "ipv6");
}

/** Resolves a host for the connection itself, so the checked address is the one that is used. */
function publicLookup(host, options, done) {
  dns.lookup(host, { all: true }, (error, found) => {
    if (error) return done(error);
    if (!found.length || !found.every((a) => isPublicAddress(a.address))) return done(new PageError(`${host} points to a private network address.`));
    const pick = found.find((a) => a.family === 4) ?? found[0]; // many hosts have no IPv6 route
    return options.all ? done(null, [pick]) : done(null, pick.address, pick.family);
  });
}

const matches = (host, domains) => domains.some((d) => host === d || host.endsWith(`.${d}`));

export function checkUrl(value, { allowedDomains = [], blockedDomains = [] } = {}) {
  const url = URL.parse(value);
  if (!url || !["http:", "https:"].includes(url.protocol)) throw new PageError("Only http and https pages can be opened.");
  if (url.username || url.password) throw new PageError("Addresses with a user name or password in them are not allowed.");
  if (!PORTS.has(url.port)) throw new PageError(`Port ${url.port} is not allowed.`);
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (net.isIP(host) && !isPublicAddress(host)) throw new PageError(`${host} is a private network address.`);
  const blocked = blockedReason(host);
  if (blocked) throw new PageError(blocked);
  if (matches(host, blockedDomains)) throw new PageError(`${host} is on your blocklist.`);
  if (allowedDomains.length && !matches(host, allowedDomains)) throw new PageError(`${host} is not on this task's list of allowed websites.`);
  return url;
}

function request(url, signal) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.get(url, {
      lookup: publicLookup, signal, agent: false,
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; WebPilot/1.0)", Accept: "text/html,application/xhtml+xml,text/plain,application/json;q=0.9",
        "Accept-Language": "en;q=0.9,*;q=0.5", "Accept-Encoding": "gzip, deflate, br",
      },
    }, resolve);
    req.on("error", reject);
  });
}

const DECODERS = { gzip: zlib.createGunzip, "x-gzip": zlib.createGunzip, deflate: zlib.createInflate, br: zlib.createBrotliDecompress };

/** Counts the unpacked size, so a small compressed answer cannot fill the memory. */
async function readBody(response) {
  const unpack = DECODERS[response.headers["content-encoding"]]?.();
  if (unpack) response.on("error", (e) => unpack.destroy(e)).pipe(unpack);
  const chunks = [];
  let size = 0;
  for await (const chunk of unpack ?? response) {
    chunks.push(chunk);
    size += chunk.length;
    if (size > MAX_BYTES) break; // the start of a very long page is enough
  }
  response.destroy();
  return Buffer.concat(chunks).subarray(0, MAX_BYTES);
}

function decode(bytes, type) {
  const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(bytes.subarray(0, 2048).toString("latin1"))?.[1];
  try {
    return new TextDecoder(charset ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

const SKIP = new Set(["script", "style", "noscript", "template", "svg", "iframe", "object", "select", "head"]);
const BLOCK = new Set("address article aside blockquote br caption dd details div dl dt figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section summary table tbody tfoot thead tr ul".split(" "));
const attribute = (node, name) => node.attrs?.find((a) => a.name === name)?.value;

/** The text of a page with its links as [text](address). */
export function htmlToText(html, base) {
  const links = new Set();
  let title = "";
  let text = "";
  const inner = (node) => (node.childNodes ?? []).map((c) => (c.nodeName === "#text" ? c.value : inner(c))).join("");
  // An explicit stack: a page can be nested deeper than the call stack allows.
  const stack = [parse(html)];
  while (stack.length) {
    const node = stack.pop();
    if (typeof node === "string") { text += node; continue; }
    if (node.nodeName === "#text") { text += node.value.replace(/\s+/g, " "); continue; }
    if (node.nodeName === "head") {
      const found = node.childNodes.find((c) => c.nodeName === "title");
      if (found) title = inner(found).replace(/\s+/g, " ").trim();
      continue;
    }
    if (SKIP.has(node.nodeName) || attribute(node, "hidden") !== undefined || attribute(node, "aria-hidden") === "true") continue;
    if (node.nodeName === "img") { text += ` ${attribute(node, "alt") ?? ""} `; continue; }
    let [before, behind] = BLOCK.has(node.nodeName) ? ["\n", "\n"] : ["td", "th"].includes(node.nodeName) ? ["", " | "] : ["", ""];
    if (node.nodeName === "a" && attribute(node, "href")) {
      const url = URL.parse(attribute(node, "href"), base);
      if (url && /^https?:$/.test(url.protocol) && url.href.length <= 300) {
        url.hash = "";
        links.add(url.href);
        [before, behind] = ["[", `](${url.href})`];
      }
    }
    text += before;
    stack.push(behind, ...(node.childNodes ?? []).toReversed());
  }
  // Star ratings and similar facts are often only in a title attribute or class; those stay out on purpose.
  text = text.replace(/\[\s*\]\([^)]*\)/g, "").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{2,}/g, "\n").trim();
  return { title: title.slice(0, 300), text, links };
}

const withoutLinks = (text) => text.replace(/\]\([^)]*\)/g, "").replace(/\[/g, "");

/** Returns { url, title, text, links }. Every redirect is checked like the first address. */
export async function readPage(address, policy, outer) {
  const signal = AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), ...(outer ? [outer] : [])]);
  let url = checkUrl(address, policy);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await request(url, signal);
      const { statusCode: status, headers } = response;
      if ([301, 302, 303, 307, 308].includes(status) && headers.location) {
        response.destroy();
        url = checkUrl(URL.parse(headers.location, url)?.href, policy);
        continue;
      }
      if (status !== 200) {
        response.destroy();
        if ([404, 410].includes(status)) throw new PageError(`${url.hostname} has no page at this address.`);
        throw new PageError(`${url.hostname} did not let the page be read automatically (${status}).`, { browser: true });
      }
      const type = headers["content-type"] ?? "text/html";
      if (!/^(text\/|application\/(xhtml\+xml|xml|json|ld\+json))/i.test(type)) {
        response.destroy();
        throw new PageError(`${url.hostname} sent a file instead of a page.`, { browser: true });
      }
      const body = decode(await readBody(response), type);
      if (!/html/i.test(type)) return { url: url.href, title: url.hostname, text: body, links: new Set() };
      const page = htmlToText(body, url.href);
      if (withoutLinks(page.text).length < 200 && /<script/i.test(body)) {
        throw new PageError(`${url.hostname} only shows its content in a real browser.`, { browser: true });
      }
      return { url: url.href, ...page };
    }
    throw new PageError(`${url.hostname} redirects too often.`, { browser: true });
  } catch (error) {
    if (error instanceof PageError) throw error;
    outer?.throwIfAborted();
    if (error.code === "ENOTFOUND") throw new PageError(`There is no website at ${url.hostname}.`);
    throw new PageError(`${url.hostname} did not answer in time or closed the connection.`, { browser: true });
  }
}
