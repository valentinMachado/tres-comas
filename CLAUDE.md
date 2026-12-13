# CLAUDE.md

Working notes for an AI assistant (or any new contributor) on this repository.
Read it once; then read [docs/CONVENTIONS.md](docs/CONVENTIONS.md), which holds
every rule below with the reason behind it.

## What this is

**Tres Comas** (formerly « Les sources du ruissellement »): a satirical quiz
about what France's billionaires own. The game shows a thing (a newspaper, a
brand, a football club, a vineyard, a foundation, a relative) and the player
guesses whose it is: among four answers, among the whole list, or blind. It
looks like a TV quiz show. The tone is satire; the facts are exact and
sourced. See [README.md](README.md).

## Read before editing

| Area                                         | Document                                     |
| -------------------------------------------- | -------------------------------------------- |
| Anything (start here)                        | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| A screen's look and the site's voice         | [docs/DESIGN.md](docs/DESIGN.md)             |
| **Every rule below, with the reason behind** | [docs/CONVENTIONS.md](docs/CONVENTIONS.md)   |
| What nobody has yet seen in a browser        | [docs/UNVERIFIED.md](docs/UNVERIFIED.md)     |
| What may confirm an edge                     | [docs/SOURCES.md](docs/SOURCES.md)           |
| The quiz's HTTP contract                     | [docs/API.md](docs/API.md)                   |
| Backlog, plans, ideas (French, gitignored)   | `management/README.md`                       |

When code and a document disagree, the code is the truth and the document is a
bug: fix the document in the same change.

## Commands

```bash
npm start              # src/server/index.js on PORT (default 3000): reads only, never the network
npm run demo           # the page over the tests' made-up database, in memory
npm run crawl          # Wikidata + curation/ into data/tres-comas.sqlite: the user runs it, never you
npm run import         # curation/ into the database, no network
npm run review         # the review CLI: candidates one by one, writes curation/ (--fortune <ref>; --json prints them)
npm run layout         # lays the map out with curation/layout.json, stores the places in the database (-- <file> for another)
npm run pack           # data/tres-comas.sqlite + data/images/ into one archive for the VM
npm test               # node --test over test/**/*.test.js
npm run lint           # eslint . — must be clean
npm run format:check   # prettier — must be clean (npm run format to fix)
```

Run one test file while iterating: `node --test test/server/app.test.js`.

## Non-negotiable rules

Language, tone and style

1. Everything tracked by git is in **English**: code, JSDoc, comments, commit
   messages, docs. The user writes in French and every chat reply is in
   French. Exceptions: `management/` (French, gitignored), and the text
   people read: the site's players, the curator in `npm run review`, the
   texts of `curation/`, all **French**.
2. **Satire in the tone, never in the facts.** Labels, feedback and
   commentary are satirical; who owns what, since when, and how much are
   exact. A fact shown carries its source and the date it was checked
   (rule 8). Never a made-up quote, figure or event presented as real.
3. Document with **JSDoc blocks** above declarations. Inside a function body,
   comment only a genuinely non-obvious line, in one line. Explain _why_,
   never restate _what_.
4. Prettier and ESLint are the style guide. Do not reformat files you did not
   otherwise touch. No `debugger`, no leftover `console.log` outside a
   process's entry point.

Code

5. **Two processes, one SQLite file.** The crawl is the only
   process that calls the network; it writes `data/*.sqlite`. The server
   only reads that file: no request it answers ever reaches the network.
   Data a feature needs is added to the crawl, never fetched by the server.
6. Everything is **ESM**, Node 24, no build step: `public/` is served as it
   is. `src/shared/` is pure (no DOM, no `node:` module), so the server, the
   page and the tests all run it.
7. Prefer the general mechanism over the local patch: one source of truth
   over a sync step, a table keyed by kind over a `switch` repeated in
   several places. A knowingly narrow fix is said out loud before it ships.
8. **A class holds the least state it can.** A field is kept for what
   somebody set, a resource to release, or an edge to detect; what can be
   worked out from another field is a method.

Data

9. **Every fact is sourced and dated.** An ownership, a relation or a fortune
   is stored with its source URL and the date it was checked; a row without
   both is not shown. Holdings change hands: the page says when a fact was
   last checked.
10. **The database is never deleted or emptied** to absorb a change. An
    added column is an `ALTER TABLE … ADD COLUMN` in the migration step; a
    rename, drop or type change is a SQL rebuild in one transaction (create
    the new table, `INSERT … SELECT`, drop, rename), never a dump to JSON
    and back. Say so before a change needs one.
11. **Never run the crawl yourself**: the user runs it. Tests and checks use
    an isolated database (a temporary file), never `data/`.

Testing and delivery

12. Tests mirror `src/` under `test/`, use `node:test`, and exercise the
    public API. A feature ships with its tests in the same change. A bug
    starts from a trace: a failing test reproducing it, kept afterwards.
13. What only a browser shows is said explicitly as **not** verified, and
    listed in `docs/UNVERIFIED.md` until a person has seen it.
14. Before reporting done: `npm test`, `npm run lint`, `npm run format:check`
    all clean, docs updated.

Git and workflow

15. **Stage files explicitly.** Never `git add -A` or `git add .`. If
    `git status` shows edits you did not make, ask before including them —
    except a file whose only difference is its line endings
    (`git diff --ignore-cr-at-eol` shows nothing): `git restore` it. Never
    `git stash`: compare with `git show HEAD:<path>`.
16. Commit only when asked. Short imperative English subject; a body
    explaining _why_ for anything non-trivial. Never commit `.env`, `data/`
    or `management/`.
17. Adding a dependency is a decision for the user, not a side effect of a
    fix.
18. **A task in phases follows the `phased-delivery` skill**: one phase per
    session, carried to the commit, then a hand-off prompt for the next,
    unasked.
19. **A change on one item follows the `fix-across` skill**: the same change
    lands on its siblings (other game modes, other kinds of possession, the
    server and the page), unasked.
20. **A done item leaves the backlog.** Delete the entry, never tick it: git
    history is the record of what was done.
21. **The _Current state_ below says what is true now.** Replace a line when
    it stops being true; never append a dated account of a change.

## Where things live

```
src/server/app.js      createApp({ publicDir, db }): the request handler, without listening; src/shared/ under /shared/
src/server/quiz.js     the quiz: questions under filters, pool size, catalog, answers (docs/API.md)
src/server/map.js      the map: the whole graph with its stored places (kept until the database changes), a node's or an edge's detail, a node's preview (docs/API.md)
src/server/page.js     the page at / and /e/<ref>: index.html with its title and Open Graph tags
src/server/graph.js    the rows the quiz and the map read: entities, fortunes, current edges, servable images
src/server/index.js    boots: PORT, listens
src/db/                node:sqlite: the schema's steps, migrate(), openDatabase(), what is showable
src/crawl/             the crawl: http.js (the only network code), Wikidata, Wikipedia and Commons clients, statements to edges and images, the pass
src/layout/            npm run layout: the layout with curation/layout.json's hints, written to the place table
src/deploy/            pack.js: the archive the VM installs (deploy.sh and deploy/nginx.conf at the root)
src/curation/          curation/: validate, import (the only writer of decisions), the review CLI
src/shared/            pure code shared by server and page: categories, edge kinds, measures and currencies, guesses and clues, the walk to an answer, masking, score, the host's lines, French formats, finding and sharing (search, previews, filters), the map (strokes, swatches, sizes, levels, curves, labels), its layout (layout.js) and the force simulation
curation/              hand-kept decisions, versioned: fortunes, entities, edges, estimates, figures, the layout's hints
public/                the page, served as it is: the map, its panel and its search (js/map.js, js/panel.js, js/search.js, css/site.css); the quiz set aside (js/filters.js, js/game.js, css/studio.css)
test/                  mirrors src/
docs/                  ARCHITECTURE, CONVENTIONS, DESIGN, UNVERIFIED
management/            backlog and plans, French, gitignored
```

## Current state

**Where it stands.** The home page is the map (P13a, `docs/DESIGN.md`): the
whole graph from `/api/map`, laid out as the poster of the Monde
diplomatique and Acrimed (P18a: the fortunes on a frame round an empty
centre, each tree outward from it as a tidy tree in layers so its lines
fan out (P18b),
the frame as large as the trees need, the relatives in rows inside, the
fortunes with no line not drawn; `src/shared/layout.js`), the places
worked out offline by `npm run layout` with the hints of
`curation/layout.json` and stored in the `place` table (schema 6), which
the `map-layout` skill measures and touches up; never seen in the page;
the skill's loop run again after P18b, no nudge left, and its places
stored in `data/`, schema 6),
the family drawn as a family tree (`foldFamily`: a sibling or a
membership another line shows is not drawn), a relative kin to two
neighbouring fortunes between them, light and dark
themes, straight edges with every sourced share (a couple's child drawn
from the middle of their line), the panel as a drawer or a
sheet, the folding legend, the source filter, pan and zoom; seen once on
a desktop. P13b: every node and line shows whatever the zoom (no masking
by level), pinned paths whose labels come first, labels placed around
their disc, the lines between fortunes, companies sized by what they
hold; seen once with the masking, « ça va bien », some labels still
overlap, not seen without it (`docs/UNVERIFIED.md`). Finding and
sharing (P13c): the search, `/e/<ref>` with its title and preview tags
served from the database (one fixed preview image, `public/og.png`), the
browser's history, the filters by category, kind of line and source;
seen only in a headless Chrome on the demo. The images in the discs
(P13d): a disc large enough on screen shows its logo, picture or, failing
both, its Wikipedia article's image from Commons (a fallback of the crawl,
not yet run for real), else its initials; seen only in a headless Chrome
on a copy of the real database. The four-choice quiz is set aside, its
code kept, no link to it. The figures of the entities (P14a): revenue,
net income, staff, market capitalisation, equity, share capital, audience
share and circulation (`src/shared/measures.js`), each dated by its
period, reviewed like an edge (`curation/figures.json`, candidates from
Wikidata's latest period), and the price paid on an ownership; shown in
the panel, never seen in a browser; the discs keep their sizes.
Behind it, the API of the map and the quiz
(`docs/API.md`), the Commons thumbnails under `/images/`, the SQLite schema
(`src/db/`), the crawl from Wikidata and Commons, the import of `curation/`
and the review CLI (interactive, or `--json` for the `populate` skill). The
last crawl (schema 5) left about 4,900 entities, 3,870 candidate edges,
1,575 thumbnails and 280 candidate figures in `data/`; the review of the
figures (P14b) is under way: the largest groups' revenue, net income,
equity and staff from their own accounts, the TV channels' 2025 audience
shares, four dailies' circulation, share capitals and Czech registry filings entered (124 confirmed, about 220
left, mostly small subsidiaries), and the price paid for five acquisitions
(Tiffany, Christian Dior Couture, Aesop, Bolloré Logistics, Editis). `curation/` holds 121 of the 153 French billionaires of
Challenges 2026 (P17, under way: rank from each Challenges page, an amount
only where an article of Challenges states it; Forbes in dollars) and four
foreign owners, entered by the `populate` skill (`.claude/skills/populate/`;
about 29 of the new fortunes still lack a sourced link to the company they
hold, the walk's only start where Wikidata has none: step 1.6);
the review of the edges is under way, fortune by fortune (Dassault,
Wertheimer, Mulliez, Saadé, Bolloré, Kretinsky, Arnault, Ladreit de
Lacharrière, Pinault, Bettencourt, Niel, Mittal, Drahi, Bouygues, Besnier,
Hermès, a first batch of the small fortunes, and since the crawl of
2026-12-07 Wendel, Peugeot, Badinter, Seydoux, Oddo, Veyrat, Perrodo,
Castel, Taravella, Bansay, Merceron-Vicat, Madar, Tabary, Edelstenne,
Magrez, Reybier, Rocher, Moulin, Coisne-Roquette, Lescure and Klaba done,
Omidyar under way: 1,202 confirmed, 558 rejected). Since 2026-12-04 nothing is out of scope for its country or its
size (`docs/SOURCES.md` rule 8): the earlier « out of scope » rejections are
undone, the crawl has walked below them, and a second pass over what they
brought back is under way (Courbit, Kretinsky, Bolloré, Saadé, Mittal,
Ladreit de Lacharrière, Dassault, Drahi, Mulliez, Pinault, Bettencourt,
Wertheimer, Niel, Bouygues, Arnault, Ratcliffe and Besnier done as far as a
readable page allows). The media of the Acrimed / Monde diplomatique map
have been compared with the database (P13e): the gaps justified by a page
are entered, 43 entities named that the next crawl fetches; the press held
by endowment funds (Le Monde, Libération) hangs from the fund
(`docs/SOURCES.md` rule 10), and the walk now starts again with the full
depth below every confirmed holding.
Intermediates carry the category `holding` or `group`, which the quiz does
not ask (`src/shared/categories.js`).
Every fact carries a list of sources, each saying what it establishes
(`curation/README.md`, § Sources); a second source was added where the
first was paid, partial or old, or where a primary source gave the share. `npm run demo` still plays on
test data. The plan is in
`management/README.md`, the data model in `management/design-donnees.md`.

**Deployment.** `deploy.sh` (idempotent, pm2 `tres_comas` on port 3001) and
`deploy/nginx.conf` are written for `tres-comas.mache.lol`:
the database travels as the archive of `npm run pack`, sent with scp. The site is
live at `https://tres-comas.mache.lol` since 2026-12-08 (the archive of that
day), seen working once in a browser (`docs/UNVERIFIED.md`).
