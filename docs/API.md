# The API

The HTTP contract of `src/server/`, as the code has it: the quiz, and the
constellation of « Les coulisses ». Every route is `GET`,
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
The constellation follows § « Mode exploration »; its code is
`src/server/constellation.js`. Both read the rows through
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
  with it.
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
      "sources": [
        {
          "url": "https://example.org/article",
          "title": null,
          "published_on": null,
          "checked_on": "2026-12-01",
          "establishes": ["fact", "controls", "start_on"]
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
the fortune, each link with its sources. Neither
parameter answers 400; a possession that cannot be asked about (unknown,
without a category of possessions, ambiguous) answers 404.

## `GET /api/constellation`

The starting view of « Les coulisses »: every fortune, as a node, in the
order of their labels.

```json
{
  "nodes": [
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
      }
    }
  ]
}
```

- A **node** is an entity: `label` is its own name, `description` comes in
  full (nothing is masked here), `image` is a card's (logo first, with its
  credit). `fortune` is null unless the entity is one.
- **`possessions`** counts the things with a category of possessions
  (`isPossessionCategory`: neither a holding nor a group) in the fortune's
  constellation (below), minority shares included.
- **`estimate`** is the fortune's latest (`fortune_estimate`, the highest
  year), with its sources; null when none was entered. Of a year's rankings,
  one with an amount in euros comes first, then one in dollars
  (`amount_usd`, as read, never converted), then one with a rank only.

## `GET /api/constellation/fortune?ref=<ref>`

A fortune's constellation: its nodes (the fortune first) and the edges
between them.

```json
{
  "fortune": "Q4",
  "nodes": [{ "ref": "Q4", "label": "Personne Quatre", "fortune": {} }],
  "edges": [
    {
      "from": "Q5",
      "to": "Q14",
      "kind": "owns",
      "share_pct": 49,
      "controls": false,
      "start_on": null,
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
  ]
}
```

- **What belongs** to a fortune's constellation: everything the linked walk
  (`fortunesOf` with `linked`) leads up to it from, over the showable edges
  still current: what it owns at any depth and any share, its members and
  relatives, the companies a member's board seat links it to. The quiz's
  walk read the other way, so the two agree.
- **Edges** are the showable, current ones touching it, minority shares and
  board seats included; an edge from another fortune comes too (a minority
  share it holds in one of these possessions), with that fortune among the
  nodes, so the page links the two constellations. A candidate, rejected or
  ended edge is never sent.
- Without `ref`, `400 { "error": "bad-request", "param": "ref" }`; a
  reference naming no fortune, `404 { "error": "not-found" }`.
