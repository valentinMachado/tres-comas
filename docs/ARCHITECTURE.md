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
- **Database** _(planned)_: SQLite in `data/` (gitignored), most likely through
  Node's built-in `node:sqlite`, which needs no dependency.
- **Page** (`public/`): served as it is, ES modules, no build.

## Deployment _(planned)_

A subdomain of `mache.lol`, on the VM that already serves the author's other
apps. As for movie_quizz, the database would be built on the developer's
machine and travel to the VM, which runs the server only.
