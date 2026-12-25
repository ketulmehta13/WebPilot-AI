let pending = { signature: null, key: null };

/**
 * Sends a create request under a key that stays the same while the same request is retried
 * (double click, lost response) and changes as soon as its content does.
 */
export async function submitOnce(signature, send) {
  if (pending.signature !== signature) pending = { signature, key: crypto.randomUUID() };
  const { key } = pending;
  try {
    const result = await send(key);
    pending = { signature: null, key: null };
    return result;
  } catch (error) {
    // The server answered, so nothing is in doubt and the next attempt is a new request.
    if (error.status >= 400 && error.status < 500) pending = { signature: null, key: null };
    throw error;
  }
}
