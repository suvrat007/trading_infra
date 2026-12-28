import { API_BASE_URL, FETCH_TIMEOUT_MS } from '../../constants/api.js';

/** fetch() throws a bare "Failed to fetch" when the request never leaves the
 *  browser. Name the likely cause instead. */
const send = async (url, init) => {
  try {
    return await fetch(url, init);
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') throw err;
    throw new Error(`Could not reach the server at ${API_BASE_URL} - is it running?`);
  }
};

/** JSON in, JSON out. Throws the API's own message, with its code and details. */
export const request = async (
  path,
  { method = 'GET', body, signal, timeoutMs = FETCH_TIMEOUT_MS } = {}
) => {
  const timeout = AbortSignal.timeout(timeoutMs);

  const response = await send(new URL(path, API_BASE_URL), {
    method,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(payload?.error?.message || `Request failed with ${response.status}`);
    error.code = payload?.error?.code;
    error.details = payload?.error?.details ?? [];
    throw error;
  }

  return payload;
};
