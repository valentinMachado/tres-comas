# Architecture

What exists, and the shape the rest is meant to take. The target parts are
marked _planned_; their design is settled in `management/` before they are
built, and this document follows the code once they are.

## The game

A **question** shows one thing and asks whose it is. The thing is a
**possession**: a media outlet, a brand, a company, a football club, a vineyard
or château, a foundation or art collection, a residence, a yacht… or a
**relation** (a relative, an heir, a board seat). The answer is a
**billionaire**, or a family when the fortune is held as one.

How the player answers is the **mode**:

- **Choices**: four answers, one right.
- **Whole list**: every billionaire, searched as the player types.
- **Blind**: the name typed with no help.

Other modes under discussion (the reverse question, the odd one out, the
ownership chain, richer-than, the date of a purchase) are in
`management/README.md`.

## Processes

```
            network                                 no network
 Wikidata ─────────▶ crawl ─────────────▶ data/*.sqlite ──▶ server ──▶ page
 Commons ──────────▶ src/crawl/           data/images/      reads only   public/
 fr.wikipedia ─────▶
 curation/*.json ──▶ writes, resumes  ▲                     src/server/
 (hand-kept, git)
                                      │
                     review CLI ──────┘ writes curation/, then imports
```

- **Server** (`src/server/`): `createApp({ publicDir })` builds the request
  handler without listening, so the tests drive it on a free port.
  `index.js` only boots: it opens the database read-only when the file
  exists. It serves `public/`, the page at `/` and at `/e/<ref>` with its
  title and preview tags naming the node (`src/server/page.js`, words of
  `previewOf` in `src/shared/find.js`, read from the map), `src/shared/` under `/shared/` (for the page
  to import), `GET /api/health`, the quiz's API, the map's, and the
  thumbnails under `/images/<image.file>`: only a file an `image` row names
  and gives a licence (`SERVABLE_IMAGE_SQL`), read from the disk and cached
  for good (a new upload gets a new name). Without a database, no image is
  served and the API answers 503.
- **Quiz** (`src/server/quiz.js`, contract in [API.md](API.md)): draws a
  game's questions under the player's filters (which way the question goes,
  the clue, categories, fortunes), counts what the filters allow, and gives
  the answer with its chain of sourced edges. It reads the database on every
  call. The answer is the walk up the graph of `src/shared/ownership.js`
  (`fortunesOf`): through the edges whose kind makes a thing belong
  (`holder` and `belongs` in `EDGE_KINDS`), stopping at the first fortune;
  a possession reaching two is ambiguous and never asked. A shown
  description has its owners' names masked (`redact`, `src/shared/text.js`),
  and a name that would itself be masked (« Groupe Arnault », a relative
  bearing the family's name) is never shown in a question, either way.
- **Map** (`src/server/map.js`, same contract): the whole graph, every
  fortune's constellation together (everything the linked walk,
  `fortunesOf` with `linked`, leads up to it from over the showable,
  current edges, minority shares and board seats included), each node with
  its place, and the detail of a node or an edge. The places are worked out
  offline and stored, never by the page and no longer by the server:
  **Layout** below. The server reads them from the `place` table; a node
  the graph gained since the last layout is put beside a neighbour
  already placed, a fortune with no line gets none (`x`, `y` null: not
  drawn, still found by the search), and a database never laid out is
  laid out whole on the spot (`placesOf`, `src/shared/layout.js`: the
  demo, the tests, a database just migrated). Each node also
  gets its level, how deep it sits below the fortunes (`levelsOf` in
  `src/shared/ownership.js`, the linked walk read downward, a holding or a
  group adding none), and a company its size by what it holds at any depth
  (`holdingsOf`). The graph and its places (about 0.2 s on the real
  database) are
  kept until the database changes (`PRAGMA data_version`). The quiz and
  the map read the rows through one module, `src/server/graph.js` (the
  entities, fortunes, current edges with their price, showable figures,
  servable images, and the image a node shows). A node's detail carries
  its figures, an edge's its price.
- **Layout** (`src/layout/`, `npm run layout`, no network): lays the map
  out and writes every place to the `place` table in one transaction,
  replacing the last run's. `layoutMap` (`src/shared/layout.js`) draws it
  as the Acrimed / Monde diplomatique poster does: the fortunes on a frame
  round an empty centre (a superellipse wider than tall, `frameOf`),
  their order round it the one that keeps fortunes sharing nodes or
  edges closest, each with a stretch of the frame as wide as its tree;
  each tree a tidy tree (Reingold–Tilford) going outward from its
  fortune along the frame's rays, in layers: a node's children all on
  one layer beyond it, each layer as far from the last as its widest
  bubble needs, each node centred over its children, each subtree pushed
  against the last only as far as their bubbles on a common layer need;
  children reaching further to the side than `LAYOUT.spread` on an arc
  round their parent, with what hangs from them; the frame grows until
  every tree fits round it; the
  relatives (subtrees of family lines only) in rows just inside the frame,
  a row per generation, one kin to the next fortune as well between the
  two; a light run of the force simulation of
  `src/shared/forces.js` over the bubbles, the fortunes held on the frame,
  undoes their overlaps; each leaf takes the seat round its parent that
  touches, crosses and hides least (`seatLeaves`), a fan of many leaves
  looser (`crowd`). The family is read as a family tree first, as the page
  draws it (`foldFamily`): a sibling line another line already shows, a
  membership shown through a parent, are left out of the drawing, the
  facts still sent. The curator's hints, `curation/layout.json`
  (`src/layout/hints.js`: the fortunes' order round the frame, nudges of a
  node with what hangs from it), are applied; the `map-layout` skill
  (`.claude/skills/map-layout/`) measures the result on a copy of the
  database and writes them. About 4 s on the real database.
- **Crawl** (`src/crawl/`, `npm run crawl`): the only process calling the
  network. See below.
- **Curation** (`src/curation/`, `curation/`): what people decided, kept in
  git and imported into the database; `npm run review` adds to it. See below.
- **Database** (`src/db/`): SQLite in `data/` (gitignored), through Node's
  built-in `node:sqlite`. See below.
- **Page** (`public/`): served as it is, ES modules, no build. See below.

## Database

`src/db/` is used by the crawl, the review and the server alike, never by the page (it
imports `node:sqlite`).

- **The model** is a graph (`management/design-donnees.md`): `entity`
  (anything shown or owning), `edge` (owns, member_of, kinship, board_of;
  each with its status and origin, a rejection with its date, an ownership
  with the price paid when a source states it), `figure` (an entity's
  figure for one period: revenue, staff, circulation…, reviewed like an
  edge), `fortune` (an entity that can be an answer), `fortune_estimate`
  (hand-entered amounts), `source` (the sources of an edge, a fortune, an
  estimate or a figure, numbered, each with what it establishes:
  `src/shared/sources.js`), `image` (Commons thumbnails),
  `crawl_checkpoint`, and `place` (where each node of the map sits, as
  `npm run layout` last laid it out: derived, replaced whole at each run).
  The answer to a question is
  worked out by walking the edges, never stored.
- **The schema** is `MIGRATIONS` in `migrations.js`: an ordered list of steps,
  never edited once shipped. `migrate(db)` runs the steps a file has not had,
  each in one transaction with the version it reaches (SQLite's
  `user_version`), foreign keys off during the step and checked before it
  commits, so a step may rebuild a table (CLAUDE.md rule 10).
- **`openDatabase(file)`** migrates (the crawl); with `{ readOnly: true }` (the
  server) it refuses a file that is not at the code's `SCHEMA_VERSION`.
- **What may be shown** is `showable.js`: `isShowableFact` (an edge or a
  figure confirmed, with a source of the fact itself, dated) and
  `isServableImage` (with its licence), each beside the SQL conditions
  selecting the same rows (`SHOWABLE_EDGE_SQL`, `SHOWABLE_FIGURE_SQL`,
  `SERVABLE_IMAGE_SQL`); a test holds each pair to agreement.
- **Categories** of possession are a fixed table keyed by code,
  `src/shared/categories.js`, not a database table: the page reads it too.
  The schema does not check `entity.category`; whatever writes it asks
  `isCategory` first. Two of them, `holding` and `group`, name a link of a
  chain rather than a possession (`possession: false`): the mindmap draws
  them, but the quiz never asks them, the rules screen never offers them
  and a fortune's count leaves them out (`isPossessionCategory`), as it
  does an entity with no category yet.

- **Edge kinds** (owns, member_of, parent_of, spouse_of, sibling_of,
  board_of) are a fixed table too, `src/shared/edge-kinds.js`, with
  `isEdgeKind`. A symmetric kind (spouses, siblings) is stored once, its ends
  in a fixed order (`canonicalEnds`). Each kind also says which end the other
  belongs to and whether it makes the answer to a question.
- **Measures**, the figures an entity may carry (revenue, net income,
  staff, market capitalisation, equity, share capital, audience share,
  circulation), are a fixed table too, `src/shared/measures.js`: each with
  its words, its unit (an amount of money in the currency the source
  states, never converted; a count; a percentage) and the Wikidata
  property the crawl reads it from, or none when only the curation enters
  it. `CURRENCIES` lists the currencies an amount may be in.
- **Guesses and clues**, the ways a question goes and what of a possession it
  shows, are fixed tables in `src/shared/questions.js`, read by the server
  and the page.
- **The file** is `data/tres-comas.sqlite` (`DATABASE_FILE`), or the one
  the `DATABASE` environment variable names. Its thumbnails are in `images/`
  next to it (`imagesDirOf`), so the two travel together.

## Crawl

`runCrawl` in `src/crawl/crawl.js`: one pass in four steps, each resumable
from `crawl_checkpoint` when a run is interrupted. A finished step clears its
cursor and gives the next one its starting cursor, so a run resumes at the
last step with a cursor and never redoes a finished step of the same pass;
once images is done, no step has a cursor and the next pass starts over from
discover, refreshing everything.

1. **discover**: breadth first from the fortunes of `curation/fortunes.json`
   and their members confirmed in `edges.json` (Wikidata has no statement
   from a family to its members to follow),
   down what they own (`OWNS_DEPTH` levels: P1830 and P355 on the holder,
   P127 and P749 pointing at it, found by SPARQL; current holdings only; and
   the `owns` confirmed in `edges.json`, a link Wikidata lacks included, such
   as a person over the holding at the top of their group; below every
   confirmed holding the walk starts again with the full depth, so a
   confirmed chain reaches a group's titles however deep they sit; never an
   `owns` it
   rejects, so rejecting an out-of-scope subsidiary prunes what it holds) and
   to their relatives (`KIN_DEPTH`: P22, P25, P40, P26, P3373). Every other
   QID the curation names is fetched too, without walking from it. Writes
   each entity's identity (`claims.js`: label and description in French,
   else `mul`, else English, kind from P31 (`KIND_BY_CLASS`; a kind in
   `IGNORED_KINDS`, a patent, is stored but never proposed for review),
   inception), with `curation/entities.json`'s corrections applied.
2. **edges**: the statements of every entity in the database read again, and
   the candidate edges whose two ends are both there written
   (`EDGE_PROPERTIES`, keyed by property). A candidate takes Wikidata's latest
   share and dates; a decided edge is never touched, so a rejected one is
   never proposed again. The same statements give the candidate figures
   (`figuresOf`): for each measure with a property, the latest period only
   (its point in time, P585; the preferred statements first), with its
   currency (`CURRENCY_BY_UNIT`) and the page the statement cites, a lead
   for the review; a candidate of an older period is deleted when a later
   one comes, a decided figure never touched.
3. **images**: the logo (P154) and picture (P18) of every entity read again
   (`imagesOf`: one per kind, the preferred statement first, the kinds in
   `src/shared/image-kinds.js`); for an entity Wikidata gives neither, the
   main image of its French Wikipedia article (the `article` kind, by its
   sitelink, `articleOf`), asked of `wikipedia.js` only when it is free
   (`pilicense=free`, which leaves out the logos kept there under fair use)
   and on Commons (`imagerepository` shared); their licence, author and
   Commons page asked of Commons (`commons.js`), and a thumbnail `THUMB_WIDTH` pixels wide
   downloaded into `images/`, written whole or not at all. The stored name is
   `<QID>-<kind>-<hash>.<ext>`, the hash of the thumbnail's URL and upload
   time: a thumbnail is downloaded again only when it changed or its file is
   missing, while licence and author are refreshed on every pass. An image
   without a licence is stored, never served. An image gone from Wikidata or
   Commons, or excluded by `curation/entities.json`, loses its row; a failed
   download keeps the one it had. The finished step deletes the files no row
   names (only files named as it names them).
4. **import** `curation/` (below).

`src/crawl/http.js` is the only module that calls the network, and
`wikidata.js`, `wikipedia.js` and `commons.js` share one client of it: `fetch` and `sleep`
are injected (the tests simulate Wikidata, Wikipedia and Commons), one request at a time
with a pause, `maxlag`, retries with back-off on 429, 5xx and network errors,
thumbnails from `upload.wikimedia.org` and `thumb.wikimedia.org` only and
5 MiB at most.
The user agent names a contact, as Wikimedia asks: the project's GitHub
repository by default, replaced by the `CRAWL_USER_AGENT` environment
variable when set.

## Curation

`curation/*.json`, versioned, its format in `curation/README.md`. An entity
is named by its QID, or by a slug for one Wikidata lacks.

- **`importCuration`** (`src/curation/import.js`) is the only writer of edge
  and figure decisions, of `entity.category`, of `fortune` and
  `fortune_estimate`. A confirmed figure takes the amount the curation read,
  never Wikidata's. It
  validates first (`validateCuration`: every error with its file and entry),
  then writes in one transaction, and leaves the database saying exactly what
  the files say: a decision removed from `edges.json` puts its edge back
  among the candidates (or removes it, if it was added by hand), and an image
  `exclude_images` names loses its row at once (the next crawl deletes its
  file). The crawl
  runs it at the end of every pass; `npm run import` runs it alone.
- **The review** (`src/curation/review.js`, `npm run review`) shows the
  candidates one at a time: `o` asks, for ownership, whether it gives
  control, the share, and the held entity's category, then the sources
  (http, not Wikidata), each with what it establishes, until every value
  entered is established; `n` rejects. Then the candidate figures: `o`
  asks the amount the page states (Wikidata's by default), its currency
  for an amount of money, then the sources. A price paid is entered by
  hand, never asked. Each answer is written to `curation/` at once; the
  database changes only through the import at the end. Its prompts are
  French, read by the curator.
- **The candidates** (`src/curation/candidates.js`) are those still
  `candidate` in the database and not yet decided in `edges.json` (or
  `figures.json`, `listFigureCandidates`, a figure leading up to its
  entity's fortunes), each with the fortunes it leads up to: the linked walk (`fortunesOf`) over every edge
  not rejected, so a candidate counts towards the fortune it would link a
  possession to. `--fortune <ref>` keeps one fortune's batch, in the review
  as in `--json`, which prints them (`candidatesReport`, its shape in
  `curation/README.md`) from a database opened read-only, asking nothing.
- **The `populate` skill** (`.claude/skills/populate/SKILL.md`) is how Claude
  fills `curation/`: the fortunes and their estimates, then, after the user
  has run the crawl, the candidates one fortune at a time from `--json`,
  each confirmed only by a page read that states it
  ([SOURCES.md](SOURCES.md)), then `npm run import`. The user validates
  each batch by reading `git diff`.

## Page

`public/`, served as it is (`index.html`, `css/site.css`, `js/main.js`). It
imports the shared tables and rules from `/shared/`, the same files the
server runs, and calls the API (`js/api.js`).

- **The map** (`js/map.js`), full screen from the home page: an SVG drawn by
  hand from `/api/map`, every node where the server put it. A disc's
  colour is its swatch (`SWATCHES`, `swatchOf`: a fortune in ink, eight
  categories with a hue of their own, the others sharing one, holdings and
  groups small grey waypoints); a line is straight, a second one between
  the same pair a quadratic Bézier curve bent apart (`curveOf`,
  `bendsOf`); the family is read as a family tree (`foldFamily`), a
  couple's child drawn once from the middle of their line (`couplesOf`);
  each line styled
  by what it means (`STROKES`: control, minority share, family, board
  seat), with an arrow towards what is held and its share when one is
  sourced. Every node and every line shows whatever the zoom. A thin line
  joins two fortunes whose constellations share nodes, with how many, a
  node the lines drawn already lead up to both not counted
  (`fortuneLinksOf`, the walk of `fortunesOf` over the lines drawn); a
  click lists them in the panel. What is chosen pins
  its path up to its fortunes (`fortunesOf`, the same walk) and its
  neighbours, whose labels claim their room first. Labels, shares and counts keep
  their size on screen whatever the zoom (`--k`), and at each frame claim
  their room by importance (`byImportance`: fortunes, then size, then
  depth): a node's label goes under its disc, else above, right or left,
  wherever it overlaps no label placed before it and no disc, and
  waits when none is free (`placeLabels`). Close up, a disc shows the
  image the map sends with its node, filling it as its kind asks
  (`IMAGE_KINDS`' `fit`: a photo cropped to the disc, a logo whole on a
  white backdrop), or its initials until the image has loaded, or for good
  without one (`initialsOf`), both fading in by the disc's radius on
  screen (`PICTURES`, `pictureOf`). An image is asked for only the first
  time its disc is shown, on screen and that large, so the far view
  downloads none. The
  view pans and zooms with the mouse, the wheel, one finger or two, and
  three buttons; the legend folds away.
- **Finding and sharing** (`src/shared/find.js`, pure): the search box
  (`js/search.js`) matches the names of the graph loaded, ignoring accents
  and case (`searchNodes`), each result with its category and fortunes; a
  choice opens the node and centres the view on it (`focusOn`, at least
  `FOCUS.framed` times the zoom that frames the whole map), beside the
  panel. A node open
  is at `/e/<ref>` (`pathOf`, `refOfPath`): each item opened is pushed to
  the browser's history with the tab's title (`previewOf`), and the back
  button opens again what was open. The filters, folded under their
  button in the bar (a category, a kind of line, a source site), light
  what they let through (`litOf`: a line of the kind and site asked
  touching a node lit, a node of the category asked touching a line lit)
  and dim the rest.
- **The panel** (`js/panel.js`): a click on a node or an edge asks for its
  detail (`/api/map/node`, `/api/map/edge`, once each) and shows it in a
  drawer on the right, a sheet from the bottom on a phone: name, category,
  description, image and credit, a fortune's facts, its fortunes, its
  links; an edge's fact, since when, each value with the numbers of its
  sources (`citeView`, `js/dom.js`), the sources and their dates
  (`sourcesView`), the price paid when a source states it; a
  node's figures under « En chiffres », each measure's latest with its
  period and sources, the earlier periods folded below it; a link between
  fortunes, the nodes that carry it, worked
  out from the graph already loaded. Escape closes it.
- **Look**: `css/site.css`, every colour, size and duration a custom
  property of `:root`, defined for the light theme and again for the dark
  one (docs/DESIGN.md).

**The quiz, set aside.** No link leads to it while the map is built; its
code stays, with its own look (`css/studio.css`), until its redesign:

- **Rules** (`js/filters.js`): which way the question goes, the clue, the
  categories and the fortunes, from `/api/catalog`, with the count of
  `/api/pool-size` as they change; the last rules are kept in
  `localStorage`.
- **Game** (`js/game.js`): `GAME.questions` questions of `GAME.seconds` each
  (`src/shared/score.js`). What differs with the way a question goes (what is
  shown, what a tile holds, how the answer is asked) is the table `BY_GUESS`.
  A pick holds a beat (`--suspense`), then `/api/answer` says which tile is
  right. The reveal shows the host's line (`src/shared/host.js`: lines by
  category and outcome, filled only with the answer's facts) and the answer:
  the chain of ownership from the fortune down, each value followed by the
  numbers of its sources and each link by its sources, the image with its
  licence, author and Commons page. The score is worked out from the
  answers (`tally`), never kept beside them. The refs asked are kept in
  `localStorage` and sent as `exclude`.
- **End** (`showEnd`): the score, the host's verdict, each answer again,
  each with a link that will lead to the map once the quiz returns.
- **Sound** (`js/sound.js`): tones made with the Web Audio API, switchable
  off.

`npm run demo` serves the page over the tests' database (`quizDatabase`,
made-up data) before a real crawl has filled `data/`.

## Deployment

`tres-comas.mache.lol`, on the VM that serves the author's other apps
(movie_quizz is the model): nginx and certbot in front, one pm2 process
behind. The VM never crawls (rule 5): the database is built on the
developer's machine, and the server there only reads it.

```
developer's machine                                   VM (~/tres-comas)
npm run crawl → data/tres-comas.sqlite
                data/images/
npm run pack  → data/tres-comas-data.tar.gz        ──scp──▶  incoming/
                data/tres-comas-data.tar.gz.sha256           ./deploy.sh
                                                                └ data/ (installed), pm2 « tres_comas » on :3001
                                                                nginx :443 ─▶ 127.0.0.1:3001
```

- **Pack** (`src/deploy/pack.js`): `tres-comas.sqlite` and `images/` in one
  archive, so a database and its thumbnails (`imagesDirOf`) travel together.
  The database is copied with `VACUUM INTO`, one self-contained file even
  when the crawl left pages in its WAL.
- **`deploy.sh`**, idempotent: `git pull --ff-only` (and a restart on its own
  new version if it changed), the swap (2 GB, swappiness 10) for the ~1 GB
  VM, `npm ci --omit=dev`, the archive in `incoming/` checked against its
  `.sha256` and unpacked into `data.next/`, checked, then swapped for
  `data/` (the old one kept in `data.previous/`); the same archive is not
  installed twice (`--force-db` to). The server restarts as the only pm2
  process, with a bounded V8 heap, and `/api/map` is asked once (which lays the map out before any visitor). The
  server opens the database read-only and refuses another schema version, so
  an archive built by older code shows as a failed check.
- **nginx and TLS** are not touched by the script: `deploy/nginx.conf` is
  copied by hand, then `certbot --nginx -d <subdomain>` once the DNS record
  points at the VM.

What has not run on the VM: `docs/UNVERIFIED.md`.
