import { after, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../../src/db/database.js";
import { SERVABLE_IMAGE_SQL } from "../../src/db/showable.js";
import { importCuration } from "../../src/curation/import.js";
import {
  KIN_DEPTH,
  OWNS_DEPTH,
  collectEdges,
  collectImages,
  discover,
  runCrawl,
  seedsOf,
  thumbName,
} from "../../src/crawl/crawl.js";
import {
  entity,
  fakeCommons,
  fakeWikidata,
  fakeWikipedia,
  fileStatement,
  quantityStatement,
  statement,
} from "../helpers/wikidata.js";

const SOURCE = "https://www.example.org/article";
const DAY = "2026-12-02";

/**
 * A small world: Q1 holds Q2 (owner of), which holds Q3 (Q3 says owned by
 * Q2), which holds Q4 (parent organization), which holds Q5; Q1 has a child
 * Q6, married to Q7; Q8 owns Q1; Q9 was sold by Q2.
 */
function world() {
  return [
    entity("Q1", "Fortune", {
      P31: [statement("Q5")],
      P1830: [statement("Q2", { id: "Q1$owns2" })],
      P40: [statement("Q6")],
      P127: [statement("Q8")],
    }),
    entity("Q2", "Holding"),
    entity("Q3", "Le Journal", {
      P31: [statement("Q11032")],
      P127: [statement("Q2", { share: 0.6, start: "2010-01-01" })],
    }),
    entity("Q4", "Marque", { P749: [statement("Q3")] }),
    entity("Q5", "Trop loin", { P127: [statement("Q4")] }),
    entity("Q6", "Enfant", { P26: [statement("Q7")] }),
    entity("Q7", "Conjoint"),
    entity("Q8", "Actionnaire"),
    entity("Q9", "Vendu", {
      P127: [statement("Q2", { end: "2015-01-01" })],
    }),
  ];
}

/**
 * What a decision of that status carries: a source when confirmed, a date
 * when rejected.
 *
 * @param {string} status
 */
function decided(status) {
  return status === "confirmed"
    ? { sources: [{ url: SOURCE, checked_on: DAY, establishes: ["fact"] }] }
    : { checked_on: DAY };
}

function curation(overrides = {}) {
  return {
    fortunes: [
      {
        entity: "Q1",
        label: "Famille Fortune",
        sources: [{ url: SOURCE, checked_on: DAY, establishes: ["fact"] }],
      },
    ],
    entities: [],
    edges: [],
    estimates: [],
    figures: [],
    ...overrides,
  };
}

/** Temporary image folders, removed once the tests are done. */
const folders = [];
after(() =>
  Promise.all(folders.map((dir) => rm(dir, { recursive: true, force: true }))),
);

/** A new, empty images folder in the system's temporary directory. */
async function imagesDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "tres-comas-images-"));
  folders.push(dir);
  return dir;
}

const qids = (db) =>
  db
    .prepare("SELECT qid FROM entity ORDER BY qid")
    .all()
    .map((row) => row.qid);

const edges = (db) =>
  db
    .prepare(
      `SELECT f.qid || ' ' || e.kind || ' ' || t.qid AS edge, e.status
       FROM edge e JOIN entity f ON f.id = e.from_id JOIN entity t ON t.id = e.to_id
       ORDER BY edge`,
    )
    .all()
    .map((row) => `${row.edge} (${row.status})`);

test("a fortune seeds the full depth, any other named QID none", () => {
  const seeds = seedsOf(
    curation({
      entities: [
        { ref: "Q20", category: "media" },
        { ref: "famille-x", kind: "family", label: "X" },
      ],
      edges: [
        {
          from: "Q1",
          to: "Q21",
          kind: "owns",
          status: "rejected",
          checked_on: DAY,
        },
      ],
    }),
  );
  assert.deepEqual(seeds, [
    { qid: "Q1", owns: OWNS_DEPTH, kin: KIN_DEPTH },
    { qid: "Q20", owns: 0, kin: 0 },
    { qid: "Q21", owns: 0, kin: 0 },
  ]);
});

test("a confirmed member of a fortune seeds the full depth, as the fortune does", () => {
  const member = (from, to, status = "confirmed") => ({
    from,
    to,
    kind: "member_of",
    status,
    ...decided(status),
  });
  const seeds = seedsOf(
    curation({
      fortunes: [
        {
          entity: "famille-x",
          label: "Famille X",
          sources: [{ url: SOURCE, checked_on: DAY, establishes: ["fact"] }],
        },
      ],
      entities: [{ ref: "famille-x", kind: "family", label: "X" }],
      edges: [
        member("Q30", "famille-x"),
        member("Q31", "famille-x", "rejected"),
        member("Q32", "Q99"),
      ],
    }),
  );
  assert.deepEqual(seeds, [
    { qid: "Q30", owns: OWNS_DEPTH, kin: KIN_DEPTH },
    { qid: "Q31", owns: 0, kin: 0 },
    { qid: "Q32", owns: 0, kin: 0 },
    { qid: "Q99", owns: 0, kin: 0 },
  ]);
});

test("a confirmed ownership seeds its holding with the full depth, from a slug too", () => {
  const owns = (from, to, status = "confirmed") => ({
    from,
    to,
    kind: "owns",
    status,
    ...decided(status),
  });
  const seeds = seedsOf(
    curation({
      fortunes: [
        {
          entity: "famille-x",
          label: "Famille X",
          sources: [{ url: SOURCE, checked_on: DAY, establishes: ["fact"] }],
        },
      ],
      entities: [
        { ref: "famille-x", kind: "family", label: "X" },
        { ref: "holding-x", kind: "company", label: "Holding X" },
      ],
      edges: [
        owns("famille-x", "holding-x"),
        owns("holding-x", "Q40"),
        owns("Q40", "Q41", "rejected"),
      ],
    }),
  );
  assert.deepEqual(seeds, [
    { qid: "Q40", owns: OWNS_DEPTH, kin: 0 },
    { qid: "Q41", owns: 0, kin: 0 },
  ]);
});

test("discover follows an ownership confirmed by hand, never a rejected one", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata([
    ...world(),
    entity("Q50", "Holding sans lien", { P1830: [statement("Q51")] }),
    entity("Q51", "Groupe"),
  ]);
  await discover(
    db,
    wikidata,
    curation({
      edges: [
        {
          from: "Q2",
          to: "Q50",
          kind: "owns",
          status: "confirmed",
          sources: [{ url: SOURCE, checked_on: DAY, establishes: ["fact"] }],
        },
        {
          from: "Q2",
          to: "Q3",
          kind: "owns",
          status: "rejected",
          checked_on: DAY,
        },
      ],
    }),
  );
  assert.deepEqual(qids(db), ["Q1", "Q2", "Q3", "Q50", "Q51", "Q6"]);
  db.close();
});

test("discover walks below a confirmed ownership with the full depth again", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata(world());
  await discover(
    db,
    wikidata,
    curation({
      edges: [
        {
          from: "Q2",
          to: "Q3",
          kind: "owns",
          status: "confirmed",
          ...decided("confirmed"),
        },
      ],
    }),
  );
  assert.ok(qids(db).includes("Q5"), "Q5, four levels down, is reached");
  db.close();
});

test("discover walks down ownership and to relatives, within their depths", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata(world());
  await discover(db, wikidata, curation());
  assert.deepEqual(qids(db), ["Q1", "Q2", "Q3", "Q4", "Q6"]);
  const fortune = db.prepare("SELECT * FROM entity WHERE qid = 'Q3'").get();
  assert.equal(fortune.kind, "media");
  assert.equal(fortune.label, "Le Journal");
  assert.equal(fortune.category, null, "the crawl never sets a category");
  const checkpoint = db.prepare("SELECT cursor FROM crawl_checkpoint").get();
  assert.equal(checkpoint.cursor, null, "a finished walk leaves no cursor");
  db.close();
});

test("an edge is written once both ends are known, as a candidate", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata(world());
  await discover(db, wikidata, curation());
  await collectEdges(db, wikidata);
  assert.deepEqual(edges(db), [
    "Q1 owns Q2 (candidate)",
    "Q1 parent_of Q6 (candidate)",
    "Q2 owns Q3 (candidate)",
    "Q3 owns Q4 (candidate)",
  ]);
  const share = db
    .prepare(
      "SELECT share_pct, start_on, origin FROM edge WHERE share_pct IS NOT NULL",
    )
    .get();
  assert.deepEqual(
    { ...share },
    { share_pct: 60, start_on: "2010-01-01", origin: "wikidata" },
  );
  db.close();
});

/**
 * The figures of a database, one line each.
 *
 * @param {import("node:sqlite").DatabaseSync} db
 */
function figures(db) {
  return db
    .prepare(
      `SELECT e.qid, f.measure, f.period, f.amount, f.currency, f.status,
              f.reference_url
       FROM figure f JOIN entity e ON e.id = f.entity_id
       ORDER BY e.qid, f.measure, f.period`,
    )
    .all()
    .map(
      (f) =>
        `${f.qid} ${f.measure} ${f.period} ${f.amount} ${f.currency} (${f.status})` +
        (f.reference_url ? ` ${f.reference_url}` : ""),
    );
}

test("the edges step proposes each entity's latest figures, and only those", async () => {
  const db = openDatabase(":memory:");
  const items = world();
  const company = items.find((item) => item.id === "Q2");
  company.claims.P2139 = [
    quantityStatement(8e8, { at: "2023-01-01" }),
    quantityStatement(9e8, {
      at: "2024-01-01",
      reference: "https://example.org/rapport-2024.pdf",
    }),
  ];
  company.claims.P1128 = [
    quantityStatement(1200, { unit: "1", at: "2024-01-01" }),
  ];
  const wikidata = fakeWikidata(items);
  await discover(db, wikidata, curation());
  await collectEdges(db, wikidata);
  assert.deepEqual(figures(db), [
    "Q2 employees 2024 1200 null (candidate)",
    "Q2 revenue 2024 900000000 EUR (candidate) https://example.org/rapport-2024.pdf",
  ]);

  company.claims.P2139.push(quantityStatement(1e9, { at: "2025-01-01" }));
  await collectEdges(db, wikidata);
  assert.deepEqual(figures(db), [
    "Q2 employees 2024 1200 null (candidate)",
    "Q2 revenue 2025 1000000000 EUR (candidate)",
  ]);
  db.close();
});

test("a decided figure is never changed by the crawl", async () => {
  const db = openDatabase(":memory:");
  const items = world();
  const company = items.find((item) => item.id === "Q2");
  company.claims.P2139 = [quantityStatement(9e8, { at: "2024-01-01" })];
  const wikidata = fakeWikidata(items);
  const decided = curation({
    figures: [
      {
        entity: "Q2",
        measure: "revenue",
        period: "2024",
        status: "confirmed",
        amount: 899_000_000,
        currency: "EUR",
        sources: [{ url: SOURCE, checked_on: DAY, establishes: ["fact"] }],
      },
    ],
  });
  await discover(db, wikidata, decided);
  await collectEdges(db, wikidata);
  importCuration(db, decided);
  company.claims.P2139 = [
    quantityStatement(9.5e8, { at: "2024-01-01" }),
    quantityStatement(1e9, { at: "2025-01-01" }),
  ];
  await collectEdges(db, wikidata);
  assert.deepEqual(figures(db), [
    "Q2 revenue 2024 899000000 EUR (confirmed)",
    "Q2 revenue 2025 1000000000 EUR (candidate)",
  ]);
  db.close();
});

test("an interrupted walk resumes from its checkpoint", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata(world());
  wikidata.failAfter = 1;
  await assert.rejects(discover(db, wikidata, curation()), /network down/);
  assert.deepEqual(qids(db), ["Q1"], "the first batch was kept");
  const cursor = JSON.parse(
    db
      .prepare("SELECT cursor FROM crawl_checkpoint WHERE step = 'discover'")
      .get().cursor,
  );
  assert.deepEqual(cursor.queue.map((seed) => seed.qid).sort(), ["Q2", "Q6"]);

  wikidata.failAfter = Infinity;
  wikidata.asked.length = 0;
  await discover(db, wikidata, curation());
  assert.equal(wikidata.asked.includes("Q1"), false, "Q1 is not fetched again");
  assert.deepEqual(qids(db), ["Q1", "Q2", "Q3", "Q4", "Q6"]);
  db.close();
});

test("a decided edge is never changed by the crawl, nor proposed again", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata(world());
  const decided = curation({
    edges: [
      {
        from: "Q2",
        to: "Q3",
        kind: "owns",
        status: "rejected",
        checked_on: DAY,
      },
      {
        from: "Q1",
        to: "Q2",
        kind: "owns",
        status: "confirmed",
        controls: true,
        share_pct: 100,
        sources: [
          {
            url: SOURCE,
            checked_on: DAY,
            establishes: ["fact", "controls", "share_pct"],
          },
        ],
      },
    ],
  });
  const sources = {
    wikidata,
    commons: fakeCommons({}),
    wikipedia: fakeWikipedia(),
  };
  const options = { imagesDir: await imagesDir() };
  await runCrawl(db, sources, decided, options);
  await runCrawl(db, sources, decided, options);
  assert.deepEqual(edges(db), [
    "Q1 owns Q2 (confirmed)",
    "Q1 parent_of Q6 (candidate)",
    "Q2 owns Q3 (rejected)",
  ]);
  const confirmed = db
    .prepare("SELECT * FROM edge WHERE status = 'confirmed'")
    .get();
  assert.equal(confirmed.share_pct, 100);
  assert.equal(confirmed.controls, 1);
  assert.equal(db.prepare("SELECT count(*) AS n FROM fortune").get().n, 1);
  db.close();
});

test("an interrupted pass resumes at its step, without redoing the finished ones", async () => {
  const sources = {
    wikidata: fakeWikidata(world()),
    commons: fakeCommons({}),
    wikipedia: fakeWikipedia(),
  };
  const options = { imagesDir: await imagesDir() };
  const walked = openDatabase(":memory:");
  await discover(walked, sources.wikidata, curation());
  const walk = sources.wikidata.asked.length;
  const known = qids(walked).length;
  walked.close();

  const db = openDatabase(":memory:");
  sources.wikidata.asked.length = 0;
  sources.wikidata.failAfter = walk + known;
  await assert.rejects(
    runCrawl(db, sources, curation(), options),
    /network down/,
    "stopped at the images step's first request",
  );

  sources.wikidata.failAfter = Infinity;
  sources.wikidata.asked.length = 0;
  await runCrawl(db, sources, curation(), options);
  assert.equal(sources.wikidata.asked.length, known, "the images step only");

  sources.wikidata.asked.length = 0;
  await runCrawl(db, sources, curation(), options);
  assert.equal(
    sources.wikidata.asked.length,
    walk + 2 * known,
    "a finished pass is followed by a whole new one",
  );
  db.close();
});

test("an identity corrected by hand survives the fetch", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata(world());
  const corrected = curation({
    entities: [{ ref: "Q3", label: "Le Journal du soir", category: "media" }],
  });
  await discover(db, wikidata, corrected);
  const row = db.prepare("SELECT label FROM entity WHERE qid = 'Q3'").get();
  assert.equal(row.label, "Le Journal du soir");
  db.close();
});

test("an invalid curation stops the crawl before any request", async () => {
  const db = openDatabase(":memory:");
  const wikidata = fakeWikidata(world());
  const broken = curation({ edges: [{ from: "Q1", to: "Q2", kind: "owns" }] });
  await assert.rejects(
    runCrawl(
      db,
      { wikidata, commons: fakeCommons({}), wikipedia: fakeWikipedia() },
      broken,
      {
        imagesDir: await imagesDir(),
      },
    ),
    /status: missing/,
  );
  assert.deepEqual(wikidata.asked, []);
  db.close();
});

/**
 * A world with images: Q1 has a picture, Q2 a logo (preferred over an older
 * one) and a picture without a licence, Q3 a logo Commons lacks.
 */
function illustrated() {
  return [
    entity("Q1", "Fortune", { P18: [fileStatement("Portrait.jpg")] }),
    entity("Q2", "Holding", {
      P154: [
        fileStatement("Old logo.svg"),
        fileStatement("Logo.svg", { rank: "preferred" }),
      ],
      P18: [fileStatement("Siege.jpg")],
    }),
    entity("Q3", "Le Journal", { P154: [fileStatement("Missing.png")] }),
  ];
}

/** What Commons holds for `illustrated()`. */
function commonsFiles() {
  return {
    "Portrait.jpg": { license: "CC BY-SA 4.0", author: "Jean Dupont" },
    "Logo.svg": { license: "Public domain" },
    "Old logo.svg": { license: "Public domain" },
    "Siege.jpg": { license: null, author: "Inconnu" },
  };
}

/** A database holding the entities of `illustrated()`. */
function withEntities() {
  const db = openDatabase(":memory:");
  db.exec(`INSERT INTO entity (id, qid, kind, label) VALUES
    (1, 'Q1', 'person', 'Fortune'), (2, 'Q2', 'company', 'Holding'),
    (3, 'Q3', 'media', 'Le Journal')`);
  return db;
}

const images = (db) =>
  db
    .prepare(
      `SELECT e.qid || ' ' || i.kind AS image, i.file, i.commons_url, i.license,
         i.author, i.retrieved_on
       FROM image i JOIN entity e ON e.id = i.entity_id ORDER BY image`,
    )
    .all()
    .map((row) => ({ ...row }));

test("the images step stores each thumbnail with its licence and author", async () => {
  const db = withEntities();
  const dir = await imagesDir();
  const files = commonsFiles();
  const commons = fakeCommons(files);
  const sources = {
    wikidata: fakeWikidata(illustrated()),
    commons,
    wikipedia: fakeWikipedia(),
  };
  await collectImages(db, sources, curation(), {
    imagesDir: dir,
    now: () => "2026-12-02T10:00:00Z",
  });

  const rows = images(db);
  assert.deepEqual(
    rows.map((row) => row.image),
    ["Q1 picture", "Q2 logo", "Q2 picture"],
    "a file Commons lacks gives no image",
  );
  const [portrait, logo, siege] = rows;
  assert.equal(portrait.license, "CC BY-SA 4.0");
  assert.equal(portrait.author, "Jean Dupont");
  assert.equal(portrait.retrieved_on, "2026-12-02");
  assert.match(portrait.commons_url, /^https:\/\/commons\.wikimedia\.org\//);
  assert.match(portrait.file, /^Q1-picture-[0-9a-f]{12}\.jpg$/);
  assert.match(logo.file, /^Q2-logo-[0-9a-f]{12}\.png$/, "an SVG comes as PNG");
  assert.match(logo.commons_url, /File:Logo\.svg$/, "the preferred one wins");
  assert.equal(siege.license, null, "stored without a licence…");
  const servable = db
    .prepare(`SELECT count(*) AS n FROM image WHERE ${SERVABLE_IMAGE_SQL}`)
    .get().n;
  assert.equal(servable, 2, "…and never served");

  assert.deepEqual(
    (await readdir(dir)).sort(),
    rows.map((row) => row.file).sort(),
  );
  assert.equal(
    await readFile(path.join(dir, portrait.file), "utf8"),
    "bytes of Portrait.jpg",
  );
  const checkpoint = db
    .prepare("SELECT cursor FROM crawl_checkpoint WHERE step = 'images'")
    .get();
  assert.equal(checkpoint.cursor, null, "a finished step leaves no cursor");

  commons.downloads.length = 0;
  files["Portrait.jpg"].author = "Jean Dupont-Durand";
  await collectImages(db, sources, curation(), { imagesDir: dir });
  assert.deepEqual(commons.downloads, [], "an unchanged file is not fetched");
  assert.equal(images(db)[0].author, "Jean Dupont-Durand", "its author is");
  db.close();
});

test("a new upload replaces the file; an image gone from Wikidata goes", async () => {
  const db = withEntities();
  const dir = await imagesDir();
  const world = illustrated();
  const files = commonsFiles();
  const sources = {
    wikidata: fakeWikidata(world),
    commons: fakeCommons(files),
    wikipedia: fakeWikipedia(),
  };
  await collectImages(db, sources, curation(), { imagesDir: dir });
  const [portrait, logo] = images(db);

  files["Logo.svg"].uploaded_at = "2026-01-01T00:00:00Z";
  delete world[0].claims.P18;
  await collectImages(db, sources, curation(), { imagesDir: dir });
  const rows = images(db);
  assert.deepEqual(
    rows.map((row) => row.image),
    ["Q2 logo", "Q2 picture"],
  );
  assert.notEqual(rows[0].file, logo.file, "a new upload, a new name");
  const onDisk = await readdir(dir);
  assert.equal(onDisk.includes(logo.file), false, "the old upload is deleted");
  assert.equal(onDisk.includes(portrait.file), false, "the removed image too");
  assert.equal(onDisk.length, 2);
  db.close();
});

test("a missing file is fetched again, a failed download keeps the image", async () => {
  const db = withEntities();
  const dir = await imagesDir();
  const commons = fakeCommons(commonsFiles());
  const sources = {
    wikidata: fakeWikidata(illustrated()),
    commons,
    wikipedia: fakeWikipedia(),
  };
  await collectImages(db, sources, curation(), { imagesDir: dir });
  const [portrait] = images(db);

  await rm(path.join(dir, portrait.file));
  commons.downloads.length = 0;
  await collectImages(db, sources, curation(), { imagesDir: dir });
  assert.deepEqual(commons.downloads, ["Portrait.jpg"]);

  await rm(path.join(dir, portrait.file));
  commons.failing.add("Portrait.jpg");
  const lines = [];
  await collectImages(db, sources, curation(), {
    imagesDir: dir,
    log: (line) => lines.push(line),
    now: () => "2027-01-01T00:00:00Z",
  });
  assert.deepEqual(images(db)[0], portrait, "the row is kept as it was");
  assert.ok(lines.some((line) => /Q1 picture .*skipped: HTTP 404/.test(line)));
  db.close();
});

test("an image the curation excludes is never fetched, and the import removes it", async () => {
  const db = withEntities();
  const dir = await imagesDir();
  const commons = fakeCommons(commonsFiles());
  const sources = {
    wikidata: fakeWikidata(illustrated()),
    commons,
    wikipedia: fakeWikipedia(),
  };
  await collectImages(db, sources, curation(), { imagesDir: dir });
  assert.equal(images(db).length, 3);

  const excluding = curation({
    entities: [{ ref: "Q2", exclude_images: ["picture"] }],
  });
  importCuration(db, excluding);
  assert.deepEqual(
    images(db).map((row) => row.image),
    ["Q1 picture", "Q2 logo"],
    "the import removes the row at once",
  );

  commons.downloads.length = 0;
  await collectImages(db, sources, excluding, { imagesDir: dir });
  assert.deepEqual(commons.downloads, []);
  assert.deepEqual(
    images(db).map((row) => row.image),
    ["Q1 picture", "Q2 logo"],
  );
  assert.equal((await readdir(dir)).length, 2, "the crawl deletes its file");
  db.close();
});

test("an interrupted images step resumes from its checkpoint", async () => {
  const db = withEntities();
  const dir = await imagesDir();
  const insert = db.prepare(
    "INSERT INTO entity (id, qid, kind, label) VALUES (?, ?, 'other', 'x')",
  );
  for (let id = 4; id <= 60; id++) insert.run(id, `Q${id}`);
  const wikidata = fakeWikidata(illustrated());
  const sources = {
    wikidata,
    commons: fakeCommons(commonsFiles()),
    wikipedia: fakeWikipedia(),
  };
  wikidata.failAfter = 50;
  await assert.rejects(
    collectImages(db, sources, curation(), { imagesDir: dir }),
    /network down/,
  );
  const { cursor } = db
    .prepare("SELECT cursor FROM crawl_checkpoint WHERE step = 'images'")
    .get();
  assert.equal(cursor, "50", "the first page is done");
  assert.equal(images(db).length, 3);

  wikidata.failAfter = Infinity;
  wikidata.asked.length = 0;
  await collectImages(db, sources, curation(), { imagesDir: dir });
  assert.equal(wikidata.asked[0], "Q51", "the next pass starts after it");
  db.close();
});

test("only the files the images step names are ever deleted", async () => {
  const db = withEntities();
  const dir = await imagesDir();
  await writeFile(path.join(dir, "README.txt"), "kept");
  await writeFile(path.join(dir, "Q9-logo-0123456789ab.png"), "stale");
  await collectImages(
    db,
    {
      wikidata: fakeWikidata([]),
      commons: fakeCommons({}),
      wikipedia: fakeWikipedia(),
    },
    curation(),
    { imagesDir: dir },
  );
  assert.ok(existsSync(path.join(dir, "README.txt")));
  assert.equal(existsSync(path.join(dir, "Q9-logo-0123456789ab.png")), false);
  db.close();
});

test("a thumbnail of a type the server does not serve gets no name", () => {
  const info = {
    commons_url: "https://commons.wikimedia.org/wiki/File:A.tif",
    thumb_url: "https://upload.wikimedia.org/a/A.tif",
    uploaded_at: null,
    license: "CC0",
    author: null,
  };
  assert.equal(thumbName("Q1", "logo", info), null);
  const jpeg = { ...info, thumb_url: "https://upload.wikimedia.org/a/A.JPEG" };
  assert.match(thumbName("Q1", "logo", jpeg), /^Q1-logo-[0-9a-f]{12}\.jpg$/);
});

test("an entity without a Wikidata image falls back on its article's", async () => {
  const db = withEntities();
  db.exec(
    "INSERT INTO entity (id, qid, kind, label) VALUES (4, 'Q4', 'media', 'La Revue'), (5, 'Q5', 'media', 'Le Mensuel')",
  );
  const dir = await imagesDir();
  const world = [
    ...illustrated(),
    entity("Q4", "La Revue", {}, { article: "La Revue (magazine)" }),
    entity("Q5", "Le Mensuel", {}, { article: "Le Mensuel" }),
  ];
  world[0].sitelinks = { frwiki: { site: "frwiki", title: "Fortune" } };
  const wikipedia = fakeWikipedia({
    "La Revue (magazine)": "Revue logo.svg",
    "Le Mensuel": "Mensuel couverture.jpg",
    Fortune: "Autre portrait.jpg",
  });
  const files = {
    ...commonsFiles(),
    "Revue logo.svg": { license: "CC BY-SA 4.0", author: "Marie Curie" },
  };
  const sources = {
    wikidata: fakeWikidata(world),
    commons: fakeCommons(files),
    wikipedia,
  };
  await collectImages(db, sources, curation(), { imagesDir: dir });

  assert.deepEqual(
    wikipedia.asked,
    ["La Revue (magazine)", "Le Mensuel"],
    "an entity Wikidata gives an image of is not looked up",
  );
  const article = images(db).find((row) => row.image === "Q4 article");
  assert.ok(article, "the article's image, Commons knowing its licence");
  assert.match(article.file, /^Q4-article-[0-9a-f]{12}\.png$/);
  assert.equal(article.license, "CC BY-SA 4.0");
  assert.equal(article.author, "Marie Curie");
  assert.equal(
    images(db).some((row) => row.image === "Q5 article"),
    false,
    "a file Commons lacks gives no image",
  );

  const excluding = curation({
    entities: [{ ref: "Q4", exclude_images: ["article"] }],
  });
  importCuration(db, excluding);
  assert.equal(
    images(db).some((row) => row.image === "Q4 article"),
    false,
    "the curation can exclude it like any other",
  );
  wikipedia.asked.length = 0;
  await collectImages(db, sources, excluding, { imagesDir: dir });
  assert.deepEqual(wikipedia.asked, ["Le Mensuel"]);
  assert.equal(
    (await readdir(dir)).some((file) => file.startsWith("Q4-")),
    false,
    "and its file is deleted",
  );
  db.close();
});
