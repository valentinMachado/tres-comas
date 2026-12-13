import { readFile } from "node:fs/promises";
import path from "node:path";
import { CURATION_DIR } from "../curation/files.js";

/**
 * The curator's hints for the map's layout, `curation/layout.json`
 * (`LayoutHints`, src/shared/layout.js): versioned with the other
 * decisions, read by `npm run layout`, never by the server, which only
 * reads the places the layout stored.
 *
 * ```json
 * {
 *   "order": ["Q123", "famille-x"],
 *   "nudges": [{ "ref": "Q456", "dx": 40, "dy": -20, "why": "…" }]
 * }
 * ```
 *
 * `why`, optional, says in French what the nudge undoes, for the next
 * curator.
 */

/** The hints' file name in the curation folder. */
export const HINTS_FILE = "layout.json";

/**
 * Reads the hints of a curation folder, checked (`validateHints`); a
 * missing file is no hint.
 *
 * @param {string} [dir]
 * @returns {Promise<import("../shared/layout.js").LayoutHints>}
 */
export async function readHints(dir = CURATION_DIR) {
  let text;
  try {
    text = await readFile(path.join(dir, HINTS_FILE), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
  const hints = JSON.parse(text);
  const errors = validateHints(hints);
  if (errors.length > 0) {
    throw new Error(`${HINTS_FILE}:\n${errors.join("\n")}`);
  }
  return hints;
}

/**
 * What is wrong with hints, one line each; none when they are well formed.
 * A ref the graph does not know is not an error: the layout skips it, as
 * the graph changes between runs.
 *
 * @param {unknown} hints
 * @returns {string[]}
 */
export function validateHints(hints) {
  const errors = [];
  if (hints === null || typeof hints !== "object" || Array.isArray(hints)) {
    return ["the hints are an object"];
  }
  for (const key of Object.keys(hints)) {
    if (key !== "order" && key !== "nudges") errors.push(`unknown key ${key}`);
  }
  const { order = [], nudges = [] } = /** @type {any} */ (hints);
  if (!Array.isArray(order) || !order.every(isRef)) {
    errors.push("order is a list of refs");
  } else if (new Set(order).size !== order.length) {
    errors.push("order names a fortune twice");
  }
  if (!Array.isArray(nudges)) {
    errors.push("nudges is a list");
  } else {
    nudges.forEach((nudge, i) => {
      const fields = Object.keys(nudge ?? {});
      const wellFormed =
        isRef(nudge?.ref) &&
        Number.isFinite(nudge.dx) &&
        Number.isFinite(nudge.dy) &&
        (nudge.why === undefined || typeof nudge.why === "string") &&
        fields.every((field) => ["ref", "dx", "dy", "why"].includes(field));
      if (!wellFormed) {
        errors.push(`nudges[${i}] is { ref, dx, dy, why? }`);
      }
    });
  }
  return errors;
}

/** Whether a value can be an entity's ref. */
function isRef(value) {
  return typeof value === "string" && value.trim() !== "";
}
