// Measures the map's layout on a copy of the database, with curation/layout.json's
// hints, and draws it: the counters of the success criterion, the worst spots,
// an SVG and, when Chrome is found, a PNG. Writes nothing to the database.
//
//   node .claude/skills/map-layout/measure.mjs <copy.sqlite> <out-dir> [--around <ref>] [--radius <px>] [--no-nudges]
//
// --around crops the drawing round a node (default radius 700), to look at a
// dense spot closely. CHROME names Chrome's executable when it is not at the
// usual place.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { openDatabase } from "../../../src/db/database.js";
import { readHints } from "../../../src/layout/hints.js";
import { createMapReader } from "../../../src/server/map.js";
import { layoutMap, treeOf } from "../../../src/shared/layout.js";
import { foldFamily, strokeOf } from "../../../src/shared/map.js";

const [dbFile, outDir, ...rest] = process.argv.slice(2);
if (!dbFile || !outDir) {
  console.error(
    "usage: measure.mjs <copy.sqlite> <out-dir> [--around <ref>] [--radius <px>] [--no-nudges]",
  );
  process.exit(2);
}
const option = (name) => {
  const i = rest.indexOf(name);
  return i >= 0 ? rest[i + 1] : undefined;
};
const around = option("--around");
const reach = Number(option("--radius") ?? 700);
mkdirSync(outDir, { recursive: true });

const db = openDatabase(dbFile, { readOnly: true });
const { nodes: all, edges: sent } = createMapReader(db)();
db.close();
const read = await readHints();
// --no-nudges keeps the order but not the nudges, to judge the algorithm alone.
const hints = rest.includes("--no-nudges") ? { order: read.order } : read;
const input = all.map(({ ref, r, fortune, fortunes }) => ({
  id: ref,
  r,
  fortune,
  fortunes,
}));
const started = performance.now();
const places = layoutMap(input, sent, { hints });
const ms = Math.round(performance.now() - started);
const parent = treeOf(input, sent);

const byRef = new Map(
  all
    .filter((n) => places.has(n.ref))
    .map((n) => [n.ref, { ...n, ...places.get(n.ref) }]),
);
const nodes = [...byRef.values()];
const typeOf = (e) =>
  strokeOf(e) === "family"
    ? "family"
    : parent.get(e.to) === e.from || parent.get(e.from) === e.to
      ? "tree"
      : "cross";
const edges = foldFamily(sent)
  .filter((e) => byRef.has(e.from) && byRef.has(e.to))
  .map((e) => ({ ...e, type: typeOf(e) }));

const side = (p, q, r) =>
  Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
const crosses = (p, q, r, s) =>
  side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0;
const nearest = (p, q, r) => {
  const dx = q.x - p.x,
    dy = q.y - p.y,
    length = dx * dx + dy * dy || 1;
  const t = Math.max(
    0,
    Math.min(1, ((r.x - p.x) * dx + (r.y - p.y) * dy) / length),
  );
  return Math.hypot(p.x + t * dx - r.x, p.y + t * dy - r.y);
};
const label = (ref) => byRef.get(ref).label;

const crossings = {};
const spots = [];
for (let i = 0; i < edges.length; i++) {
  for (let j = i + 1; j < edges.length; j++) {
    const [e, f] = [edges[i], edges[j]];
    if (new Set([e.from, e.to, f.from, f.to]).size < 4) continue;
    const [a, b, c, d] = [e.from, e.to, f.from, f.to].map((ref) =>
      byRef.get(ref),
    );
    if (!crosses(a, b, c, d)) continue;
    const kind = [e.type, f.type].sort().join(" x ");
    crossings[kind] = (crossings[kind] ?? 0) + 1;
    spots.push({
      kind,
      at: {
        x: Math.round((a.x + b.x + c.x + d.x) / 4),
        y: Math.round((a.y + b.y + c.y + d.y) / 4),
      },
      lines: [
        `${label(e.from)} → ${label(e.to)}`,
        `${label(f.from)} → ${label(f.to)}`,
      ],
      refs: [e.from, e.to, f.from, f.to],
    });
  }
}
// Two lines that hug: nearly parallel and closer than HUG.near over at
// least HUG.length, outside the discs at their ends (two lines leaving the
// same node always meet there). They do not cross, yet read as one.
const HUG = { near: 6, length: 30, angle: (15 * Math.PI) / 180, step: 2 };
const hugs = {};
const hugSpots = [];
const directionOf = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
for (let i = 0; i < edges.length; i++) {
  for (let j = i + 1; j < edges.length; j++) {
    const [e, f] = [edges[i], edges[j]];
    const [a, b, c, d] = [e.from, e.to, f.from, f.to].map((ref) =>
      byRef.get(ref),
    );
    const apart = Math.abs(directionOf(a, b) - directionOf(c, d)) % Math.PI;
    if (Math.min(apart, Math.PI - apart) > HUG.angle) continue;
    const [p, q, r, s] =
      Math.hypot(b.x - a.x, b.y - a.y) <= Math.hypot(d.x - c.x, d.y - c.y)
        ? [a, b, c, d]
        : [c, d, a, b];
    const length = Math.hypot(q.x - p.x, q.y - p.y);
    const ends = [a, b, c, d];
    let close = 0;
    for (let t = 0; t <= length; t += HUG.step) {
      const at = {
        x: p.x + ((q.x - p.x) * t) / (length || 1),
        y: p.y + ((q.y - p.y) * t) / (length || 1),
      };
      if (ends.some((n) => Math.hypot(n.x - at.x, n.y - at.y) < n.r + 12)) {
        continue;
      }
      if (nearest(r, s, at) < HUG.near) close += HUG.step;
    }
    if (close < HUG.length) continue;
    const kind = [e.type, f.type].sort().join(" x ");
    hugs[kind] = (hugs[kind] ?? 0) + 1;
    hugSpots.push({
      kind,
      length: close,
      at: { x: Math.round((p.x + q.x) / 2), y: Math.round((p.y + q.y) / 2) },
      lines: [
        `${label(e.from)} → ${label(e.to)}`,
        `${label(f.from)} → ${label(f.to)}`,
      ],
    });
  }
}
hugSpots.sort((x, y) => y.length - x.length);

const overDisc = [];
for (const e of edges) {
  const [a, b] = [byRef.get(e.from), byRef.get(e.to)];
  for (const n of nodes) {
    if (n.ref === e.from || n.ref === e.to) continue;
    if (nearest(a, b, n) < n.r)
      overDisc.push({
        line: `${label(e.from)} → ${label(e.to)}`,
        disc: n.label,
        ref: n.ref,
      });
  }
}
const overlaps = [];
for (let i = 0; i < nodes.length; i++) {
  for (let j = i + 1; j < nodes.length; j++) {
    const [a, b] = [nodes[i], nodes[j]];
    if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r)
      overlaps.push([a.label, b.label]);
  }
}
const xs = nodes.map((n) => n.x),
  ys = nodes.map((n) => n.y);
const report = {
  ms,
  nodes: nodes.length,
  offMap: all.length - nodes.length,
  edges: edges.length,
  size: {
    width: Math.round(Math.max(...xs) - Math.min(...xs)),
    height: Math.round(Math.max(...ys) - Math.min(...ys)),
  },
  crossings,
  hugs,
  overDisc: overDisc.length,
  overlaps: overlaps.length,
  criterion: {
    treeCrossings: crossings["tree x tree"] ?? 0,
    familyCrossings:
      (crossings["family x family"] ?? 0) + (crossings["family x tree"] ?? 0),
    overDisc: overDisc.length,
    treeHugs: hugs["tree x tree"] ?? 0,
  },
};
// The fortunes round the frame, clockwise on screen from the right: the
// `order` hint as the layout left it.
const order = nodes
  .filter((n) => n.fortune)
  .sort(
    (a, b) =>
      ((Math.atan2(a.y, a.x) + 2 * Math.PI) % (2 * Math.PI)) -
      ((Math.atan2(b.y, b.x) + 2 * Math.PI) % (2 * Math.PI)),
  )
  .map((n) => ({ ref: n.ref, label: n.label }));
writeFileSync(
  path.join(outDir, "report.json"),
  JSON.stringify(
    {
      ...report,
      order,
      spots,
      hugSpots,
      overDiscs: overDisc,
      overlapping: overlaps,
    },
    null,
    1,
  ),
);
console.log(JSON.stringify(report));

// The drawing: tree lines grey, family blue, the others red; fortunes ink,
// every node labelled small, each crossing ringed in red.
const centre = around && byRef.get(around);
if (around && !centre) console.error(`--around ${around}: not on the map`);
const box = centre
  ? [centre.x - reach, centre.y - reach, 2 * reach, 2 * reach]
  : [
      Math.min(...xs) - 80,
      Math.min(...ys) - 80,
      Math.max(...xs) - Math.min(...xs) + 160,
      Math.max(...ys) - Math.min(...ys) + 160,
    ];
const width = 3000;
const height = Math.round((width * box[3]) / box[2]);
const colour = { tree: "#777", family: "#36c", cross: "#d33" };
const esc = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const font = centre ? 9 : 7;
let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(" ")}" width="${width}" height="${height}" style="background:#fff;font-family:sans-serif">`;
for (const e of edges) {
  const [a, b] = [byRef.get(e.from), byRef.get(e.to)];
  svg += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${colour[e.type]}" stroke-width="1.2" opacity="0.75"/>`;
}
for (const n of nodes)
  svg += `<circle cx="${n.x}" cy="${n.y}" r="${n.r}" fill="${n.fortune ? "#222" : "#e8a33d"}" opacity="0.85"/>`;
for (const s of spots)
  svg += `<circle cx="${s.at.x}" cy="${s.at.y}" r="14" fill="none" stroke="#d00" stroke-width="2"/>`;
for (const h of hugSpots)
  svg += `<rect x="${h.at.x - 12}" y="${h.at.y - 12}" width="24" height="24" fill="none" stroke="#a0c" stroke-width="2"/>`;
for (const n of nodes) {
  const size = n.fortune ? font + 3 : font;
  svg += `<text x="${n.x}" y="${n.y - n.r - 2}" font-size="${size}" text-anchor="middle" fill="${n.fortune ? "#000" : "#555"}">${esc(n.label)}</text>`;
}
svg += "</svg>";
const name = centre ? `around-${around}` : "map";
const svgFile = path.resolve(outDir, `${name}.svg`);
writeFileSync(svgFile, svg);

const chrome =
  process.env.CHROME ??
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
  ].find(existsSync);
if (chrome) {
  const png = path.resolve(outDir, `${name}.png`);
  execFileSync(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      `--screenshot=${png}`,
      `--window-size=${width},${height}`,
      pathToFileURL(svgFile).href,
    ],
    { stdio: "ignore" },
  );
  console.log(png);
} else {
  console.log(`${svgFile} (no Chrome found to render it: set CHROME)`);
}
