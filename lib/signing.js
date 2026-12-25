import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export const TIMESTAMP_HEADER = "x-webpilot-timestamp";
export const SIGNATURE_HEADER = "x-webpilot-signature";
const MAX_SKEW_SECONDS = 300;

// Method and path are signed too, so a signature for one endpoint is useless on another.
const digest = (secret, timestamp, method, path, body) =>
  createHmac("sha256", secret).update(`${timestamp}.${method.toUpperCase()}.${path}.${body}`).digest();

export function signatureHeaders(secret, method, path, body = "") {
  const timestamp = String(Math.floor(Date.now() / 1000));
  return {
    [TIMESTAMP_HEADER]: timestamp,
    [SIGNATURE_HEADER]: digest(secret, timestamp, method, path, body).toString("hex"),
  };
}

export function verifySignature(secret, headers, method, path, body = "") {
  const timestamp = headers.get(TIMESTAMP_HEADER) ?? "";
  const signature = headers.get(SIGNATURE_HEADER) ?? "";
  if (!/^\d{1,12}$/.test(timestamp) || !/^[a-f0-9]{64}$/.test(signature)) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > MAX_SKEW_SECONDS) return false;
  return timingSafeEqual(Buffer.from(signature, "hex"), digest(secret, timestamp, method, path, body));
}
