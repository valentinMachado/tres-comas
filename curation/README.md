# curation/

What people decided by hand, versioned. The crawl imports these files into
the database on every pass (`npm run import` does it alone, without the
network), so a database rebuilt from nothing finds every decision again. After
an import the database says exactly what the files say: remove an entry and
its effect goes.

`npm run review` writes `edges.json` and `figures.json` (and categories in
`entities.json`) for you, asking the sources one at a time until each value entered is
established. The rest is entered by hand, a source added to a decision
already taken included. Keys are English; texts are French, the
texts people read. `npm run import` lists every error with its file and entry.

An entity is named by a **reference**: its Wikidata QID (`"Q90"`), or, for
an entity Wikidata lacks, a slug (`"famille-exemple"`: lowercase letters,
digits, dashes) defined in `entities.json`.

Dates: `checked_on` is a full day, `YYYY-MM-DD`; `start_on`, `end_on`,
`inception` and `published_on` may stop at the year or the month.

## Sources

A fact (a fortune, an edge, an estimate, a figure) carries `sources`, a list, as on
Wikipedia: one page often states the holding and another the share. Each
source says what it **establishes**: `"fact"`, the fact itself, and the
names of the entry's fields it states.

```json
"sources": [
  {
    "url": "https://www.lemonde.fr/…",
    "title": "Le Monde",
    "published_on": "2014-05-03",
    "checked_on": "2026-12-03",
    "establishes": ["fact", "controls", "start_on"]
  },
  {
    "url": "https://www.amf-france.org/…",
    "checked_on": "2026-12-03",
    "establishes": ["share_pct"]
  }
]
```

| Key            | Required | Meaning                                                                     |
| -------------- | -------- | --------------------------------------------------------------------------- |
| `url`          | yes      | the page read: http(s), never Wikidata (a fact is confirmed elsewhere)      |
| `checked_on`   | yes      | when it was read                                                            |
| `establishes`  | yes      | `"fact"` and the fields it states, each once                                |
| `title`        |          | how a reader names it (« Le Monde », « DEU 2025 de Kering »); else its site |
| `published_on` |          | when it was published                                                       |

What a source may establish, by file:

| File             | `establishes`                                                         |
| ---------------- | --------------------------------------------------------------------- |
| `edges.json`     | `fact`, `controls`, `share_pct`, `start_on`, `end_on`, `price_amount` |
| `fortunes.json`  | `fact` (the fortune is in the ranking)                                |
| `estimates.json` | `fact`, `amount_eur`, `amount_usd`, `rank`                            |
| `figures.json`   | `fact` (the amount, for its period)                                   |

The import refuses an entry whose sources do not establish exactly what it
states: some source establishes the fact, and each value it gives
(`controls: true`, a share, a date, an amount, a rank); no source names a
value the entry does not give. The order of the list is the number the page
cites a value by: the first source is [1]. A value no source establishes (a
share Wikidata gave, which the entry leaves out) is never shown to a player.

## fortunes.json

The answers of the game: who the possessions belong to.

| Key       | Required | Meaning                                                    |
| --------- | -------- | ---------------------------------------------------------- |
| `entity`  | yes      | the person or family, by reference                         |
| `label`   | yes      | the answer as shown, as the ranking words it               |
| `foreign` |          | `true` for a foreign billionaire kept for assets in France |
| `sources` | yes      | where its inclusion comes from (the ranking)               |

The crawl walks Wikidata from each fortune with a QID, and from each member
of a fortune confirmed in `edges.json` (`member_of`): a family's holdings are
its members' on Wikidata, so a family is walked from its members. It walks
down Wikidata's ownerships and the `owns` confirmed in `edges.json` (a link
Wikidata lacks, from a QID or a slug), and never below an `owns` rejected
there: rejecting a holding removes what it holds from the next crawl's
candidates.

## entities.json

Entities Wikidata lacks (a slug, with `kind` and `label`), and corrections to
those it has (a QID, with only the fields to change).

| Key              | Meaning                                                            |
| ---------------- | ------------------------------------------------------------------ |
| `ref`            | the reference (required)                                           |
| `kind`           | `person`, `family`, `company`, `brand`, `media`, `club`, `estate`… |
| `label`          | the name shown                                                     |
| `description`    | a short description shown                                          |
| `category`       | a code of `src/shared/categories.js`, or `null` for none           |
| `inception`      | when it was founded                                                |
| `exclude_images` | the kinds of image never to show: `logo`, `picture`, `article`     |

A holding that only carries shares is `holding`, the head of a group above
its companies `group`: the mindmap names them, the quiz never asks them. An
entity without a category (a division, a brand that repeats another) is never
asked either.
An excluded image is removed by the import and never downloaded again by the
crawl; removing the exclusion brings it back at the next crawl.

## edges.json

Review decisions, and links Wikidata lacks (a `member_of`, a `board_of`, an
ownership it misses). One entry per `from`, `to` and `kind`; for `spouse_of`
and `sibling_of` the order does not matter.

| Key              | Required       | Meaning                                                                 |
| ---------------- | -------------- | ----------------------------------------------------------------------- |
| `from`           | yes            | the holder, the member, the parent                                      |
| `to`             | yes            | the held, the family, the child                                         |
| `kind`           | yes            | `owns`, `member_of`, `parent_of`, `spouse_of`, `sibling_of`, `board_of` |
| `status`         | yes            | `confirmed` or `rejected` (a rejected edge is never proposed again)     |
| `controls`       |                | `true` when the holder decides: only then asked (SOURCES.md rule 10)    |
| `share_pct`      |                | the share held, 0 to 100; left out, Wikidata's is kept                  |
| `start_on`       |                | since when; left out, Wikidata's is kept                                |
| `end_on`         |                | until when (`null`: still so)                                           |
| `price_amount`   |                | for `owns`, what the holder paid for what it holds, a whole number      |
| `price_currency` |                | with `price_amount`, its currency as the source states it (`EUR`…)      |
| `sources`        | when confirmed | what establishes the fact and each value given; never on a rejection    |
| `checked_on`     | when rejected  | when it was rejected (a rejection needs no source)                      |

### The candidates, as JSON

`npm run --silent review -- --json` prints the candidates not yet decided,
and asks nothing and writes nothing (`--silent` keeps npm's banner out of the
JSON). `--fortune <ref>` keeps those leading up to one fortune; it works for
the interactive review too. This is what the `populate` skill
(`.claude/skills/populate/SKILL.md`) reads.

```json
{
  "fortune": "Q10",
  "fortunes": [
    { "ref": "Q10", "label": "Autre", "candidates": 3, "figures": 0 }
  ],
  "unattached": 1,
  "candidates": [
    {
      "from": "Q10",
      "to": "Q11",
      "kind": "owns",
      "says": "Autre — possède → Le Club",
      "ends": {
        "from": {
          "label": "Autre",
          "kind": "person",
          "description": null,
          "category": null
        },
        "to": {
          "label": "Le Club",
          "kind": "club",
          "description": null,
          "category": null
        }
      },
      "wikidata": {
        "share_pct": null,
        "start_on": null,
        "end_on": null,
        "url": "https://www.wikidata.org/wiki/Q11"
      },
      "suggested_category": "sport",
      "fortunes": ["Q10"]
    }
  ],
  "figures": []
}
```

| Key                  | Meaning                                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `fortune`            | the `--fortune` asked, or `null`                                                                                     |
| `fortunes`           | every fortune, with how many candidate edges (`candidates`) and figures (`figures`) lead up to it (the filter aside) |
| `unattached`         | how many candidates lead up to no fortune                                                                            |
| `from`, `to`, `kind` | the key of the decision `edges.json` awaits                                                                          |
| `ends`               | both ends as the database has them, with the category decided, if any                                                |
| `wikidata`           | what Wikidata says: its share and dates, and the item's page (never a source)                                        |
| `suggested_category` | for ownership of an entity with no category yet, the one its kind suggests (else `null`)                             |
| `fortunes`           | the fortunes the candidate leads up to, by the linked walk over every edge not rejected                              |

A candidate may lead up to several fortunes (a paper two of them hold
shares in): it is in each one's batch, and decided once.

## estimates.json

What a fortune is worth in a ranking, for "richer than?" later. An amount is
written as the ranking states it: `amount_usd` when it gives dollars only
(Forbes), never converted, since a converted figure is one no source states.

| Key          | Required | Meaning                          |
| ------------ | -------- | -------------------------------- |
| `fortune`    | yes      | a reference from `fortunes.json` |
| `ranking`    | yes      | `challenges`, `forbes`…          |
| `year`       | yes      | the ranking's year               |
| `amount_eur` |          | the amount, in euros             |
| `amount_usd` |          | the amount, in dollars           |
| `rank`       |          | the rank                         |
| `sources`    | yes      | the ranking's page               |

## figures.json

The figures of an entity, one entry per entity, measure and period: what
the crawl proposed from Wikidata, confirmed or rejected, and figures
Wikidata lacks (share capital, audience share, circulation, an older
year). The measures and their units are `src/shared/measures.js`.

| Key          | Required       | Meaning                                                                                                        |
| ------------ | -------------- | -------------------------------------------------------------------------------------------------------------- |
| `entity`     | yes            | the entity, by reference                                                                                       |
| `measure`    | yes            | `revenue`, `net_income`, `employees`, `market_cap`, `equity`, `share_capital`, `audience_share`, `circulation` |
| `period`     | yes            | the year, month or day it stands for (a financial year's closing day)                                          |
| `status`     | yes            | `confirmed` or `rejected` (a rejected figure is never proposed again)                                          |
| `amount`     | when confirmed | as the page read states it: never Wikidata's by default, never converted                                       |
| `currency`   | for money      | the ISO code the page states it in (`EUR`, `USD`…), only for an amount of money                                |
| `sources`    | when confirmed | what establishes the amount (`fact`); never on a rejection                                                     |
| `checked_on` | when rejected  | when it was rejected                                                                                           |

An amount fits its measure: any number for money (a loss is negative), a
whole number for a count (`employees`, `circulation`), 0 to 100 for a
percentage (`audience_share`). A rejection states no amount.

### The figures, as JSON

`review --json` lists the candidate figures beside the edges, under
`figures`, and each fortune counts both (`candidates`, `figures`):

```json
{
  "entity": "Q3",
  "measure": "revenue",
  "period": "2024",
  "says": "Le Journal — Chiffre d'affaires (2024) : 310 M€",
  "about": {
    "label": "Le Journal",
    "kind": "media",
    "description": "quotidien",
    "category": "media"
  },
  "wikidata": {
    "amount": 310000000,
    "currency": "EUR",
    "url": "https://www.wikidata.org/wiki/Q3",
    "reference_url": "https://example.org/rapport.pdf"
  },
  "fortunes": ["Q1"]
}
```

`wikidata.reference_url` is the page Wikidata's statement cites: where to
read the amount first, never a source by itself (docs/SOURCES.md).

## layout.json

Not a fact, a decision about the drawing: how the map's layout is touched
up by hand (the `map-layout` skill writes it). `npm run import` does not
read it; `npm run layout` does, lays the map out with it and stores the
places in the database. A missing file is no hint.

```json
{
  "order": ["Q191311", "famille-wertheimer", "Q16216719"],
  "nudges": [
    {
      "ref": "Q32846",
      "dx": 60,
      "dy": -40,
      "why": "dégage son arbre de celui de Bolloré"
    }
  ]
}
```

- `order`: the fortunes round the frame, clockwise from the right as the
  map is seen; a fortune it does not name is put where it ties best, a
  ref the map no longer has is skipped.
- `nudges`: a node moved by `dx`, `dy` (the layout's units) from where the
  layout puts it, with everything that hangs from it; `why`, optional,
  says what it undoes.
