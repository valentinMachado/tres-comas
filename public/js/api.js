/**
 * The quiz's API as the page calls it (docs/API.md).
 */

/**
 * The query string of a game's filters: lists comma-separated, an empty list
 * left out (it filters nothing).
 *
 * @param {{ guess: string, clue: string, categories: string[],
 *   fortunes: string[] }} filters
 * @param {Record<string, string | number | string[]>} [extra]
 * @returns {string}
 */
export function queryOf(filters, extra = {}) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries({ ...filters, ...extra })) {
    const text = Array.isArray(value) ? value.join(",") : String(value);
    if (text !== "") params.set(name, text);
  }
  return params.toString();
}

/**
 * GETs a route of the API.
 *
 * @param {string} path With its query string.
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ status: number, body: any }>} `status` 0 when the
 *   server could not be reached.
 */
export async function getJson(path, signal) {
  try {
    const res = await fetch(path, { signal });
    return { status: res.status, body: await res.json() };
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    return { status: 0, body: null };
  }
}
