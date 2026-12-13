# The API

The HTTP contract of `src/server/`, as the code has it: the quiz, and the
map. Every route is `GET`,
answers JSON, reads only the database (CLAUDE.md rule 5) and is never cached
(`cache-control: no-store`). Without a database, each answers
`503 { "error": "no-database" }`.

Only what may be shown leaves the server: confirmed edges with a source of
the fact (`SHOWABLE_EDGE_SQL`), images with their licence
(`SERVABLE_IMAGE_SQL`). A candidate edge is never sent; it only keeps a
fortune it links from being offered as a wrong answer.

## Sources

Every fact sent (a fortune, an estimate, an edge) carries `sources`, in the
order `curation/` lists them, the first cited as [1]:

```json
{
  "url": "https://example.org/article",
  "title": "Le Quotidien",
  "published_on": "2014-05",
  "checked_on": "2026-12-01",
  "establishes": ["fact", "share_pct"]
}
```

`establishes` names `fact` (the fact itself) and the fields of the fact the
source states (`src/shared/sources.js`); `title` and `published_on` are null
when not entered. A value no source establishes is sent as null (`controls`
as false): a share Wikidata gave and nobody sourced never reaches a player.

The draw follows `management/design-donnees.md` § « Tirer une question »; the
code is `src/server/quiz.js`, the walk up the graph `src/shared/ownership.js`.
The map follows `docs/DESIGN.md`; its code is `src/server/map.js`, its
places those `npm run layout` stored (`src/layout/`, `layoutMap` in
`src/shared/layout.js`). Both read the rows through
`src/server/graph.js`.

## References

An entity is named by its `ref`: its Wikidata QID (`Q90`), or its slug for one
Wikidata lacks. Lists in a query string are comma-separated.

## Filters

`/api/questions` and `/api/pool-size` read the same filters. Within a list any
value matches (OR); between the parameters, all must (AND). A missing or empty
parameter filters nothing. An unknown value answers
`400 { "error": "bad-request", "param": "<name>" }`.

| Parameter    | Values                                                     | Default   |
| ------------ | ---------------------------------------------------------- | --------- |
| `guess`      | `fortune` or `possession` (`GUESSES`)                      | `fortune` |
| `clue`       | `all`, `label`, `description`, `logo`, `picture` (`CLUES`) | `all`     |
| `categories` | codes of `CATEGORIES`                                      | all       |
| `fortunes`   | references of fortunes                                     | all       |

- **`guess=fortune`**: a possession is shown, the four choices are fortunes.
  `categories` filters the possessions shown; `fortunes` the right answers,
  and the chosen fortunes come first among the wrong ones (then fortunes with
  a possession of the same category, then any).
- **`guess=possession`**: a fortune is shown (one of `fortunes`), the four
  choices are possessions (of `categories`), one of them the fortune's; the
  wrong ones of the same category as the right one first.
- **`clue`** says what of a possession is sent (`CLUES[clue].shows`), and only
  possessions having what it needs are asked: by `logo`, only those with a
  servable logo. It bears on the possession shown, or on the four offered.

## `GET /api/catalog`

What the database holds, for the page to build its filters: the number of
possessions that can be asked about, by category and by fortune. The labels of
categories, guesses and clues are in `src/shared/`, which the page imports.

```json
{
  "categories": { "media": 4, "retail": 1 },
  "fortunes": [
    {
      "ref": "Q1",
      "label": "Personne Un et sa famille",
      "foreign": false,
      "categories": { "media": 2, "family": 1 }
    }
  ]
}
```

## `GET /api/pool-size`

How many different questions the filters allow: `{ "available": 42 }`.

## `GET /api/questions`

A game's questions, all different. `count` (default 10) is brought between 1
and 50. `exclude` lists the `shown.ref` of earlier games' questions; when too
few would be left, it is dropped and `recycled` is `true`. Fewer questions than
asked is not an error (`delivered < requested`); none answers
`404 { "error": "no-question" }`.

```json
{
  "questions": [
    {
      "guess": "fortune",
      "clue": "all",
      "shown": {
        "ref": "Q11",
        "category": "media",
        "label": "Le Quotidien",
        "description": "quotidien économique de […]",
        "image": {
          "url": "/images/Q11-logo-0123456789ab.png",
          "kind": "logo",
          "license": "Public domain",
          "author": null,
          "commons_url": "https://commons.wikimedia.org/wiki/File:A.svg"
        }
      },
      "choices": [
        { "ref": "Q1", "label": "Personne Un et sa famille", "foreign": false }
      ]
    }
  ],
  "requested": 10,
  "delivered": 7,
  "recycled": false
}
```

- A possession (`shown` when `guess=fortune`, each choice when
  `guess=possession`) is a **card**: `ref`, `category`, and `label`,
  `description`, `image`, each `null` when the clue does not show it or the
  possession lacks it.
- A **description** has the names of the possession's owners masked (`[…]`,
  `MASK` in `src/shared/text.js`), and its own name when the clue hides it.
- A **name that gives the owner away**, one the masking would cut (« Groupe
  Arnault », a relative bearing the family's name), is never sent in a
  question, whichever way it goes: the card's `label` is `null` and its own
  name is masked in its description. With `clue=label`, or with nothing else
  to show, such a possession is not asked. The answer names it.
- An **image** comes with its licence, author and Commons page, to be shown
  with it. Only a logo or a picture is a clue (`CLUES`); the image of a
  Wikipedia article, which may be either, never is.
- A fortune (each choice when `guess=fortune`, `shown` when
  `guess=possession`) is `ref`, `label` (the answer as the ranking words it)
  and `foreign`.
- The right answer is not marked: ask `/api/answer` once the player has
  chosen.

## `GET /api/answer`

The answer to a question, after the player has chosen:

- `?possession=<ref>`, for `guess=fortune`: the possession shown;
- `?fortune=<ref>&among=<ref>,<ref>,…`, for `guess=possession`: the fortune
  shown and the possessions offered; the answer is about the one that is the
  fortune's.

```json
{
  "possession": {
    "ref": "Q11",
    "category": "media",
    "label": "Le Quotidien",
    "description": "quotidien économique de Holdingco",
    "image": null
  },
  "fortune": {
    "ref": "Q1",
    "label": "Personne Un et sa famille",
    "foreign": false,
    "sources": [
      {
        "url": "https://example.org/ranking",
        "title": null,
        "published_on": null,
        "checked_on": "2026-11-01",
        "establishes": ["fact"]
      }
    ]
  },
  "chain": [
    {
      "from": { "ref": "Q10", "label": "Holdingco" },
      "to": { "ref": "Q11", "label": "Le Quotidien" },
      "kind": "owns",
      "share_pct": 100,
      "controls": true,
      "start_on": "2007",
      "price": { "amount": 150000000, "currency": "EUR" },
      "sources": [
        {
          "url": "https://example.org/article",
          "title": null,
          "published_on": null,
          "checked_on": "2026-12-01",
          "establishes": ["fact", "controls", "start_on", "price_amount"]
        },
        {
          "url": "https://example.org/report",
          "title": "Rapport annuel 2025",
          "published_on": "2026-03",
          "checked_on": "2026-12-02",
          "establishes": ["share_pct"]
        }
      ]
    }
  ]
}
```

The possession comes in full, unmasked. `chain` goes from the possession up to
the fortune, each link with its sources. A link's `price` is what the holder
paid, in the currency the source states (never converted), null unless a
source establishes it; the quiz's page does not show it yet. Neither
parameter answers 400; a possession that cannot be asked about (unknown,
without a category of possessions, ambiguous) answers 404.

## `GET /api/map`

The whole map: every fortune and everything the database shows of them,
each node with its place, and every edge between them.

```json
{
  "nodes": [
    {
      "ref": "Q4",
      "label": "Personne Quatre",
      "category": null,
      "fortune": true,
      "fortunes": ["Q4"],
      "level": 0,
      "x": -52.6,
      "y": 118.3,
      "r": 31.2,
      "image": null
    },
    {
      "ref": "Q14",
      "label": "Le Club",
      "category": "sport",
      "fortune": false,
      "fortunes": ["Q4", "Q5"],
      "level": 1,
      "x": -10.4,
      "y": 160.9,
      "r": 7,
      "image": { "url": "/images/Q14-logo-0123456789ab.png", "kind": "logo" }
    }
  ],
  "edges": [
    {
      "from": "Q5",
      "to": "Q14",
      "kind": "owns",
      "share_pct": 49,
      "controls": false,
      "sites": ["example.org"]
    }
  ]
}
```

- **What is on the map**: each fortune's constellation, everything the
  linked walk (`fortunesOf` with `linked`) leads up to it from, over the
  showable edges still current: what it owns at any depth and any share, its
  members and relatives, the companies a member's board seat links it to.
  The quiz's walk read the other way, so the two agree. A node in two
  constellations is there once; `fortunes` names them (a fortune names
  itself). The fortunes come first, in the order of their labels.
- **Edges** are the showable, current ones between two nodes of the map,
  minority shares and board seats included. A candidate, rejected or ended
  edge is never sent. A value no source establishes is null (`controls`
  false); `sites` are the sites of its sources (`sitesOf`), for the filter
  by source. The sources themselves come with the edge's detail.
- **`image`** is the one its disc shows close up: the first of
  `IMAGE_KINDS`' order it has with a licence (a logo, else a picture, else
  the image of its Wikipedia article), without its credit, which comes
  with the node's detail and is shown in the panel; null without one, the
  page then drawing its initials. The page asks for the file only once the
  disc is large enough on screen (`PICTURES`).
- **`level`** is how deep the node sits below the fortunes, which breaks
  ties in the order labels claim their room: the fewest hops down from a fortune (`levelsOf`, the
  linked walk read downward), a hop out of a holding or a group costing
  none. A fortune is 0, what it owns directly or through holdings and its
  members and relatives 1, and so on.
- **`x`, `y`, `r`** are the layout's units: the places `npm run layout`
  stored in the database, so every visitor gets the same map; a node the
  graph gained since is put beside a neighbour (`placesOf`). `x` and `y`
  are **null for a fortune with no line**: the map does not draw it, the
  search and its page `/e/<ref>` still find it. `r` is
  a fortune's by its estimate in euros when every fortune has one, else by
  its count of possessions; any other node's by how many possessions it
  owns at any depth (`holdingsOf`), until companies have figures of their
  own; a holding or a group is a small waypoint.
- The map is read once and kept until the database changes (SQLite's
  `data_version`): the first call after a change takes about 0.2 s on the
  real database, the next ones none. A database never laid out is laid
  out on that first call, a few seconds.

## The page: `/` and `/e/<ref>`

Not JSON: `public/index.html`, sent by `src/server/page.js` with its
`<title>`, its description and its preview tags (Open Graph: `og:title`,
`og:description`, `og:url`, `og:image`) saying what the URL names, read
from the database, never the network. `/e/<ref>` names a node of the map
(`ref` encoded as a path segment, `pathOf` in `src/shared/find.js`); the
page's script then opens it.

- **The words** are `previewOf` (`src/shared/find.js`), which the page
  also uses for the tab's title: « Qui possède Le Quotidien ? » for what
  an ownership leads into (`isOwned`), « Que possède Personne Un ? » for a
  fortune, the name alone for anything else (a relative); the description
  names the fortunes whose map holds it. `/` has the site's own (`SITE`,
  the same words as `index.html`).
- **The image** is the site's, `public/og.png` (1200 × 630), the same for
  every node: a node's Commons thumbnail would be shown without its
  author's credit. `og:url` and `og:image` are absolute, from the host
  asked and the scheme nginx forwards (`X-Forwarded-Proto`).
- A node the map does not show answers 404 with the site's page, which
  still opens the map; without a database, every `/e/<ref>` is the site's
  page, 200. The first `/e/<ref>` after a change of the database waits for
  the map's layout, as `/api/map` does. Sent `cache-control: no-cache`.

## `GET /api/map/node?ref=<ref>`

A node's detail, for the panel.

```json
{
  "ref": "Q1",
  "label": "Personne Un",
  "kind": "person",
  "category": null,
  "description": null,
  "image": null,
  "fortune": {
    "label": "Personne Un et sa famille",
    "foreign": false,
    "possessions": 3,
    "estimate": {
      "ranking": "challenges",
      "year": 2026,
      "amount_eur": 100000000000,
      "amount_usd": null,
      "rank": 1,
      "sources": [
        {
          "url": "https://example.org/2026",
          "title": null,
          "published_on": null,
          "checked_on": "2026-07-01",
          "establishes": ["fact", "amount_eur", "rank"]
        }
      ]
    },
    "sources": [
      {
        "url": "https://example.org/ranking",
        "title": null,
        "published_on": null,
        "checked_on": "2026-11-01",
        "establishes": ["fact"]
      }
    ]
  },
  "figures": [
    {
      "measure": "revenue",
      "period": "2024",
      "amount": 320000000,
      "currency": "EUR",
      "sources": [
        {
          "url": "https://example.org/rapport-2024",
          "title": null,
          "published_on": null,
          "checked_on": "2026-12-06",
          "establishes": ["fact"]
        }
      ]
    }
  ]
}
```

- `description` comes in full (nothing is masked here), `image` is the
  node's, the same as the map's, with its credit (logo first, then the
  picture, then the article's image). `fortune` is null unless the entity
  is one.
- **`possessions`** counts the things with a category of possessions
  (`isPossessionCategory`: neither a holding nor a group) in the fortune's
  constellation, minority shares included.
- **`estimate`** is the fortune's latest (`fortune_estimate`, the highest
  year), with its sources; null when none was entered. Of a year's rankings,
  one with an amount in euros comes first, then one in dollars
  (`amount_usd`, as read, never converted), then one with a rank only.
- **`figures`** are the entity's confirmed figures with a source of the
  fact (`SHOWABLE_FIGURE_SQL`), every period kept: in the order of
  `MEASURES` (`src/shared/measures.js`), the latest period of each measure
  first. `period` is a year, a month or the day the accounts close;
  `currency` is the ISO code the source states for an amount of money
  (never converted), null for a count or a percentage. Empty when none.
- Without `ref`, `400 { "error": "bad-request", "param": "ref" }`; a
  reference the map does not show, `404 { "error": "not-found" }`.

## `GET /api/map/edge?from=<ref>&to=<ref>&kind=<kind>`

An edge's detail, for the panel: the edge of the map with these ends, in
this direction, and this kind.

```json
{
  "from": "Q5",
  "to": "Q14",
  "kind": "owns",
  "share_pct": 49,
  "controls": false,
  "start_on": null,
  "price": null,
  "sources": [
    {
      "url": "https://example.org/article",
      "title": null,
      "published_on": null,
      "checked_on": "2026-12-01",
      "establishes": ["fact", "share_pct"]
    }
  ]
}
```

- `price` is what the holder paid for what it holds, `{ amount, currency }`
  as the source states it, null unless a source establishes it, as in the
  quiz's chain.

- A missing parameter answers 400, `{ "error": "bad-request" }` with its
  `param`, the first missing of `from`, `to`, `kind`; an edge the map does
  not show, `404 { "error": "not-found" }`.
