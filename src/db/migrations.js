/**
 * The schema, as the ordered list of steps that build it. Step `n` (counted
 * from 1) brings a database from version `n - 1` to `n`; `migrate()` runs the
 * steps a database has not had yet, each in a transaction of its own.
 *
 * A shipped step is never edited: a change is a new step at the end
 * (CLAUDE.md rule 10). An added column is `ALTER TABLE … ADD COLUMN`; a
 * rename, drop or type change rebuilds the table inside the step (create
 * `x_new`, `INSERT … SELECT`, drop `x`, rename `x_new` to `x`). Foreign keys
 * are off while a step runs and checked before it commits, so a rebuild may
 * drop a table others point at.
 *
 * The model is `management/design-donnees.md`'s: a graph of entities and
 * edges, from which the answer to a question is worked out, never stored.
 * Dates are ISO 8601 text; `start_on`, `end_on` and `inception` may stop at
 * the year or the month, as Wikidata often does, while `checked_on` and
 * `retrieved_on` are full days.
 *
 * A step is SQL text, or a function given the database for a change SQL alone
 * cannot express.
 *
 * @type {ReadonlyArray<string | ((db: import("node:sqlite").DatabaseSync) => void)>}
 */
export const MIGRATIONS = Object.freeze([
  `
  -- Anything that can be shown or can own: a person, a family, a company, a
  -- brand, a media outlet, a club, an estate, a foundation… An entity with a
  -- category can be asked about; one without (an intermediate holding) cannot.
  CREATE TABLE entity (
    id          INTEGER PRIMARY KEY,
    qid         TEXT UNIQUE CHECK (qid GLOB 'Q[0-9]*'),
    slug        TEXT UNIQUE,
    kind        TEXT NOT NULL,
    category    TEXT,
    label       TEXT NOT NULL,
    description TEXT,
    inception   TEXT,
    -- curation/ names an entity by its QID or, without one, by its slug.
    CHECK (qid IS NOT NULL OR slug IS NOT NULL)
  ) STRICT;

  -- An entity (a family or a person) that can be an answer.
  -- is_foreign: a foreign billionaire kept for key assets in France.
  CREATE TABLE fortune (
    entity_id  INTEGER PRIMARY KEY REFERENCES entity (id),
    label      TEXT NOT NULL,
    is_foreign INTEGER NOT NULL DEFAULT 0 CHECK (is_foreign IN (0, 1)),
    source_url TEXT NOT NULL,
    checked_on TEXT NOT NULL CHECK (checked_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
  ) STRICT;

  -- A link between two entities: holder to held for owns and board_of, person
  -- to family for member_of, person to person for kinship. A rejected edge is
  -- kept so the crawl does not propose it again.
  CREATE TABLE edge (
    id                 INTEGER PRIMARY KEY,
    from_id            INTEGER NOT NULL REFERENCES entity (id),
    to_id              INTEGER NOT NULL REFERENCES entity (id),
    kind               TEXT NOT NULL,
    share_pct          REAL CHECK (share_pct BETWEEN 0 AND 100),
    controls           INTEGER NOT NULL DEFAULT 0 CHECK (controls IN (0, 1)),
    start_on           TEXT,
    end_on             TEXT,
    status             TEXT NOT NULL DEFAULT 'candidate'
                       CHECK (status IN ('candidate', 'confirmed', 'rejected')),
    origin             TEXT NOT NULL CHECK (origin IN ('wikidata', 'curation')),
    wikidata_statement TEXT,
    source_url         TEXT,
    checked_on         TEXT CHECK (checked_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    CHECK (from_id <> to_id),
    -- A review confirms with a source other than Wikidata, and its date.
    CHECK (status <> 'confirmed' OR (source_url IS NOT NULL AND checked_on IS NOT NULL)),
    -- curation/edges.json keys a decision by from, to and kind.
    UNIQUE (from_id, to_id, kind)
  ) STRICT;
  CREATE INDEX edge_to ON edge (to_id);

  -- What a fortune is worth in a ranking, by year: entered by hand.
  CREATE TABLE fortune_estimate (
    id         INTEGER PRIMARY KEY,
    fortune_id INTEGER NOT NULL REFERENCES fortune (entity_id),
    ranking    TEXT NOT NULL,
    year       INTEGER NOT NULL,
    amount_eur INTEGER,
    rank       INTEGER,
    source_url TEXT NOT NULL,
    checked_on TEXT NOT NULL CHECK (checked_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    UNIQUE (fortune_id, ranking, year)
  ) STRICT;

  -- A thumbnail downloaded from Commons, stored next to the database.
  CREATE TABLE image (
    id           INTEGER PRIMARY KEY,
    entity_id    INTEGER NOT NULL REFERENCES entity (id),
    file         TEXT NOT NULL UNIQUE,
    kind         TEXT NOT NULL CHECK (kind IN ('logo', 'picture')),
    commons_url  TEXT NOT NULL,
    license      TEXT,
    author       TEXT,
    retrieved_on TEXT NOT NULL CHECK (retrieved_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    UNIQUE (entity_id, kind)
  ) STRICT;

  -- Where each step of the crawl stopped, so an interrupted run resumes.
  CREATE TABLE crawl_checkpoint (
    step       TEXT PRIMARY KEY,
    cursor     TEXT,
    updated_at TEXT NOT NULL
  ) STRICT;
  `,
  `
  -- An amount read only in dollars (Forbes), kept as read rather than
  -- converted: a converted figure would be one no source states.
  ALTER TABLE fortune_estimate ADD COLUMN amount_usd INTEGER;
  `,
  `
  -- Several sources per fact, each saying what it establishes: the one
  -- source_url of an edge, a fortune and an estimate moves to its own table.
  -- An edge keeps checked_on only for a rejection, dated without a source.
  CREATE TABLE source (
    id           INTEGER PRIMARY KEY,
    edge_id      INTEGER REFERENCES edge (id),
    fortune_id   INTEGER REFERENCES fortune (entity_id),
    estimate_id  INTEGER REFERENCES fortune_estimate (id),
    -- The citation's number, from 1, in the order curation/ lists them.
    position     INTEGER NOT NULL CHECK (position >= 1),
    url          TEXT NOT NULL,
    title        TEXT,
    published_on TEXT,
    checked_on   TEXT NOT NULL CHECK (checked_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    -- A JSON list: 'fact' and the names of the fields the source states.
    establishes  TEXT NOT NULL
                 CHECK (json_valid(establishes) AND json_type(establishes) = 'array'),
    CHECK ((edge_id IS NOT NULL) + (fortune_id IS NOT NULL) + (estimate_id IS NOT NULL) = 1),
    UNIQUE (edge_id, position),
    UNIQUE (fortune_id, position),
    UNIQUE (estimate_id, position)
  ) STRICT;

  -- The one source each fact had establishes the fact; the import, run next,
  -- writes what each source establishes from curation/.
  INSERT INTO source (edge_id, position, url, checked_on, establishes)
    SELECT id, 1, source_url, checked_on, '["fact"]' FROM edge
    WHERE status = 'confirmed' AND source_url IS NOT NULL AND checked_on IS NOT NULL;
  INSERT INTO source (fortune_id, position, url, checked_on, establishes)
    SELECT entity_id, 1, source_url, checked_on, '["fact"]' FROM fortune;
  INSERT INTO source (estimate_id, position, url, checked_on, establishes)
    SELECT id, 1, source_url, checked_on, '["fact"]' FROM fortune_estimate;

  CREATE TABLE edge_new (
    id                 INTEGER PRIMARY KEY,
    from_id            INTEGER NOT NULL REFERENCES entity (id),
    to_id              INTEGER NOT NULL REFERENCES entity (id),
    kind               TEXT NOT NULL,
    share_pct          REAL CHECK (share_pct BETWEEN 0 AND 100),
    controls           INTEGER NOT NULL DEFAULT 0 CHECK (controls IN (0, 1)),
    start_on           TEXT,
    end_on             TEXT,
    status             TEXT NOT NULL DEFAULT 'candidate'
                       CHECK (status IN ('candidate', 'confirmed', 'rejected')),
    origin             TEXT NOT NULL CHECK (origin IN ('wikidata', 'curation')),
    wikidata_statement TEXT,
    -- The day a rejection was decided: it needs no source, only a date.
    checked_on         TEXT CHECK (checked_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    CHECK (from_id <> to_id),
    CHECK (status <> 'rejected' OR checked_on IS NOT NULL),
    UNIQUE (from_id, to_id, kind)
  ) STRICT;
  INSERT INTO edge_new (id, from_id, to_id, kind, share_pct, controls, start_on,
                        end_on, status, origin, wikidata_statement, checked_on)
    SELECT id, from_id, to_id, kind, share_pct, controls, start_on, end_on,
           status, origin, wikidata_statement,
           CASE WHEN status = 'rejected' THEN checked_on END
    FROM edge;
  DROP TABLE edge;
  ALTER TABLE edge_new RENAME TO edge;
  CREATE INDEX edge_to ON edge (to_id);

  CREATE TABLE fortune_new (
    entity_id  INTEGER PRIMARY KEY REFERENCES entity (id),
    label      TEXT NOT NULL,
    is_foreign INTEGER NOT NULL DEFAULT 0 CHECK (is_foreign IN (0, 1))
  ) STRICT;
  INSERT INTO fortune_new (entity_id, label, is_foreign)
    SELECT entity_id, label, is_foreign FROM fortune;
  DROP TABLE fortune;
  ALTER TABLE fortune_new RENAME TO fortune;

  CREATE TABLE fortune_estimate_new (
    id         INTEGER PRIMARY KEY,
    fortune_id INTEGER NOT NULL REFERENCES fortune (entity_id),
    ranking    TEXT NOT NULL,
    year       INTEGER NOT NULL,
    amount_eur INTEGER,
    amount_usd INTEGER,
    rank       INTEGER,
    UNIQUE (fortune_id, ranking, year)
  ) STRICT;
  INSERT INTO fortune_estimate_new (id, fortune_id, ranking, year, amount_eur,
                                    amount_usd, rank)
    SELECT id, fortune_id, ranking, year, amount_eur, amount_usd, rank
    FROM fortune_estimate;
  DROP TABLE fortune_estimate;
  ALTER TABLE fortune_estimate_new RENAME TO fortune_estimate;
  `,
  `
  -- The main image of the French Wikipedia article, a kind of its own
  -- (src/shared/image-kinds.js): the kind's CHECK is rebuilt.
  CREATE TABLE image_new (
    id           INTEGER PRIMARY KEY,
    entity_id    INTEGER NOT NULL REFERENCES entity (id),
    file         TEXT NOT NULL UNIQUE,
    kind         TEXT NOT NULL CHECK (kind IN ('logo', 'picture', 'article')),
    commons_url  TEXT NOT NULL,
    license      TEXT,
    author       TEXT,
    retrieved_on TEXT NOT NULL CHECK (retrieved_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    UNIQUE (entity_id, kind)
  ) STRICT;
  INSERT INTO image_new (id, entity_id, file, kind, commons_url, license,
                         author, retrieved_on)
    SELECT id, entity_id, file, kind, commons_url, license, author, retrieved_on
    FROM image;
  DROP TABLE image;
  ALTER TABLE image_new RENAME TO image;
  `,
  `
  -- A figure of an entity (its revenue, its staff, a medium's circulation…)
  -- for one period: the year or the day it stands for (Wikidata's "point in
  -- time"). The measure is a code of src/shared/measures.js; the currency,
  -- for an amount of money, its ISO code as the source states it, never
  -- converted. Reviewed like an edge: a candidate from Wikidata, confirmed
  -- or rejected by curation/figures.json. reference_url is the page
  -- Wikidata's statement cites: a lead for the review, never a source.
  CREATE TABLE figure (
    id                 INTEGER PRIMARY KEY,
    entity_id          INTEGER NOT NULL REFERENCES entity (id),
    measure            TEXT NOT NULL,
    period             TEXT NOT NULL CHECK (period GLOB '[0-9][0-9][0-9][0-9]*'),
    amount             REAL NOT NULL,
    currency           TEXT,
    status             TEXT NOT NULL DEFAULT 'candidate'
                       CHECK (status IN ('candidate', 'confirmed', 'rejected')),
    origin             TEXT NOT NULL CHECK (origin IN ('wikidata', 'curation')),
    wikidata_statement TEXT,
    reference_url      TEXT,
    -- The day a rejection was decided: it needs no source, only a date.
    checked_on         TEXT CHECK (checked_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    CHECK (status <> 'rejected' OR checked_on IS NOT NULL),
    UNIQUE (entity_id, measure, period)
  ) STRICT;

  -- What the holder paid for what it holds, as a source states it.
  ALTER TABLE edge ADD COLUMN price_amount INTEGER;
  ALTER TABLE edge ADD COLUMN price_currency TEXT;

  -- A source may back a figure: the CHECK naming the one fact a source
  -- belongs to changes, so the table is rebuilt.
  CREATE TABLE source_new (
    id           INTEGER PRIMARY KEY,
    edge_id      INTEGER REFERENCES edge (id),
    fortune_id   INTEGER REFERENCES fortune (entity_id),
    estimate_id  INTEGER REFERENCES fortune_estimate (id),
    figure_id    INTEGER REFERENCES figure (id),
    position     INTEGER NOT NULL CHECK (position >= 1),
    url          TEXT NOT NULL,
    title        TEXT,
    published_on TEXT,
    checked_on   TEXT NOT NULL CHECK (checked_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    establishes  TEXT NOT NULL
                 CHECK (json_valid(establishes) AND json_type(establishes) = 'array'),
    CHECK ((edge_id IS NOT NULL) + (fortune_id IS NOT NULL)
           + (estimate_id IS NOT NULL) + (figure_id IS NOT NULL) = 1),
    UNIQUE (edge_id, position),
    UNIQUE (fortune_id, position),
    UNIQUE (estimate_id, position),
    UNIQUE (figure_id, position)
  ) STRICT;
  INSERT INTO source_new (id, edge_id, fortune_id, estimate_id, position, url,
                          title, published_on, checked_on, establishes)
    SELECT id, edge_id, fortune_id, estimate_id, position, url, title,
           published_on, checked_on, establishes
    FROM source;
  DROP TABLE source;
  ALTER TABLE source_new RENAME TO source;
  `,
  `
  -- Where a node of the map sits, as \`npm run layout\` last laid it out
  -- (src/layout/): worked out from the graph and curation/layout.json,
  -- kept so the server only reads it. Replaced whole at each run; a node
  -- the graph gained since is placed by the server near a neighbour.
  CREATE TABLE place (
    entity_id INTEGER PRIMARY KEY REFERENCES entity (id),
    x         REAL NOT NULL,
    y         REAL NOT NULL
  ) STRICT;
  `,
]);
