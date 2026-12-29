/** Browser-side client for this app's own API. */
class ApiError extends Error {
  constructor(status, { code = "UNKNOWN", message = "Something went wrong. Try again.", fields } = {}) {
    super(message);
    Object.assign(this, { status, code, fields });
  }
}

let leaving = false;

/** Signs out and opens the landing page. Requests still under way are answered with 401 from here on and must not open the sign-in page instead. */
export async function signOut() {
  leaving = true;
  try {
    await api("/auth/logout", { method: "POST" });
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/");
  } catch (error) {
    leaving = false;
    throw error;
  }
}

export async function api(path, { method = "GET", body, idempotencyKey, proof, signal } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal,
      headers: {
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
        ...(proof && { "X-Turnstile-Token": proof }),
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
  if (response.status === 401 && !leaving && window.location.pathname.startsWith("/dashboard")) window.location.assign("/login");
  throw new ApiError(response.status, { code: json.error, message: json.message, fields: json.fields });
}

/** Shows server-side validation messages on the matching form fields. Returns false if there were none. */
export function applyFieldErrors(error, form) {
  const entries = Object.entries(error.fields ?? {}).filter(([name]) => name);
  entries.forEach(([name, message]) => form.setError(name, { message }));
  return entries.length > 0;
}
