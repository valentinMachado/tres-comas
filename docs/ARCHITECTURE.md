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
 sources ──────────▶ crawl (planned) ──▶ data/*.sqlite ──▶ server ──▶ page
 Wikidata, Wikipedia,  writes, resumes      one file         reads only   public/
 rankings, hand-kept   can run for hours                     src/server/
```

- **Server** (`src/server/`): `createApp({ publicDir })` builds the request
  handler without listening, so the tests drive it on a free port.
  `index.js` only boots. Today it serves `public/` and `GET /api/health`.
- **Crawl** _(planned)_: the only process calling the network. Writes
  possessions, owners and relations, each with its source and the date it was
  checked (CONVENTIONS §9).
- **Database** (`src/db/`): SQLite in `data/` (gitignored), through Node's
  built-in `node:sqlite`. See below.
- **Page** (`public/`): served as it is, ES modules, no build.

## Database

`src/db/` is used by the crawl and the server alike, never by the page (it
imports `node:sqlite`).

- **The model** is a graph (`management/design-donnees.md`): `entity`
  (anything shown or owning), `edge` (owns, member_of, kinship, board_of;
  each with its status, origin, source and date), `fortune` (an entity that
  can be an answer), `fortune_estimate` (hand-entered amounts), `image`
  (Commons thumbnails) and `crawl_checkpoint`. The answer to a question is
  worked out by walking the edges, never stored.
- **The schema** is `MIGRATIONS` in `migrations.js`: an ordered list of steps,
  never edited once shipped. `migrate(db)` runs the steps a file has not had,
  each in one transaction with the version it reaches (SQLite's
  `user_version`), foreign keys off during the step and checked before it
  commits, so a step may rebuild a table (CLAUDE.md rule 10).
- **`openDatabase(file)`** migrates (the crawl); with `{ readOnly: true }` (the
  server) it refuses a file that is not at the code's `SCHEMA_VERSION`.
- **What may be shown** is `showable.js`: `isShowableEdge` (confirmed, with a
  source and the date it was checked) and `isServableImage` (with its
  licence), each beside the SQL condition selecting the same rows; a test
  holds each pair to agreement.
- **Categories** of possession are a fixed table keyed by code,
  `src/shared/categories.js`, not a database table: the page reads it too.
  The schema does not check `entity.category`; whatever writes it asks
  `isCategory` first.

## Deployment _(planned)_

A subdomain of `mache.lol`, on the VM that already serves the author's other
apps. As for movie_quizz, the database would be built on the developer's
machine and travel to the VM, which runs the server only.
