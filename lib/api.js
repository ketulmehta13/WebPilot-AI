/** Browser-side client for this app's own API. */
export class ApiError extends Error {
  constructor(status, { code = "UNKNOWN", message = "Something went wrong. Try again.", fields } = {}) {
    super(message);
    Object.assign(this, { status, code, fields });
  }
}

export async function api(path, { method = "GET", body, idempotencyKey, signal } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal,
      headers: {
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError(0, { code: "OFFLINE", message: "Can't reach the server. Check your connection." });
  }
  const json = await response.json().catch(() => ({}));
  if (response.ok) return json.data;
  // A full page load on purpose: it drops all client state of the expired session.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  if (response.status === 401 && window.location.pathname.startsWith("/dashboard")) window.location.assign("/login");
  throw new ApiError(response.status, json.error);
}

/** Shows server-side validation messages on the matching form fields. Returns false if there were none. */
export function applyFieldErrors(error, form) {
  const entries = Object.entries(error.fields ?? {}).filter(([name]) => name);
  entries.forEach(([name, message]) => form.setError(name, { message }));
  return entries.length > 0;
}
