# curation/

What people decided by hand, versioned. The crawl imports these files into
the database on every pass (`npm run import` does it alone, without the
network), so a database rebuilt from nothing finds every decision again. After
an import the database says exactly what the files say: remove an entry and
its effect goes.

`npm run review` writes `edges.json` (and categories in `entities.json`) for
you. The rest is entered by hand. Keys are English; texts are French, the
texts people read. `npm run import` lists every error with its file and entry.

An entity is named by a **reference**: its Wikidata QID (`"Q90"`), or, for
an entity Wikidata lacks, a slug (`"famille-exemple"`: lowercase letters,
digits, dashes) defined in `entities.json`.

Dates: `checked_on` is a full day, `YYYY-MM-DD`; `start_on`, `end_on` and
`inception` may stop at the year or the month. A `source_url` is http(s), and
never Wikidata: a fact is confirmed by another source.

## fortunes.json

The answers of the game: who the possessions belong to.

| Key          | Required | Meaning                                                    |
| ------------ | -------- | ---------------------------------------------------------- |
| `entity`     | yes      | the person or family, by reference                         |
| `label`      | yes      | the answer as shown, as the ranking words it               |
| `foreign`    |          | `true` for a foreign billionaire kept for assets in France |
| `source_url` | yes      | where its inclusion comes from (the ranking)               |
| `checked_on` | yes      | when it was checked                                        |

The crawl walks Wikidata from each fortune with a QID, and from each member
of a fortune confirmed in `edges.json` (`member_of`): a family's holdings are
its members' on Wikidata, so a family is walked from its members. It walks
down Wikidata's ownerships and the `owns` confirmed in `edges.json` (a link
Wikidata lacks, from a QID or a slug), and never below an `owns` rejected
there: rejecting a subsidiary out of scope removes what it holds from the
next crawl's candidates.

## entities.json

Entities Wikidata lacks (a slug, with `kind` and `label`), and corrections to
those it has (a QID, with only the fields to change).

| Key              | Meaning                                                            |
| ---------------- | ------------------------------------------------------------------ |
| `ref`            | the reference (required)                                           |
| `kind`           | `person`, `family`, `company`, `brand`, `media`, `club`, `estate`… |
| `label`          | the name shown                                                     |
| `description`    | a short description shown                                          |
| `category`       | the game category (`src/shared/categories.js`), or `null` for none |
| `inception`      | when it was founded                                                |
| `exclude_images` | the kinds of image never to show: `["logo"]`, `["picture"]`, both  |

An entity without a category is never asked about (an intermediate holding).
An excluded image is removed by the import and never downloaded again by the
crawl; removing the exclusion brings it back at the next crawl.

## edges.json

Review decisions, and links Wikidata lacks (a `member_of`, a `board_of`, an
ownership it misses). One entry per `from`, `to` and `kind`; for `spouse_of`
and `sibling_of` the order does not matter.

| Key          | Required       | Meaning                                                                 |
| ------------ | -------------- | ----------------------------------------------------------------------- |
| `from`       | yes            | the holder, the member, the parent                                      |
| `to`         | yes            | the held, the family, the child                                         |
| `kind`       | yes            | `owns`, `member_of`, `parent_of`, `spouse_of`, `sibling_of`, `board_of` |
| `status`     | yes            | `confirmed` or `rejected` (a rejected edge is never proposed again)     |
| `controls`   |                | `true` when the holder decides: only then asked (SOURCES.md rule 10)    |
| `share_pct`  |                | the share held, 0 to 100; left out, Wikidata's is kept                  |
| `start_on`   |                | since when; left out, Wikidata's is kept                                |
| `end_on`     |                | until when (`null`: still so)                                           |
| `source_url` | when confirmed | the source                                                              |
| `checked_on` | yes            | when it was checked                                                     |

### The candidates, as JSON

`npm run --silent review -- --json` prints the candidates not yet decided,
and asks nothing and writes nothing (`--silent` keeps npm's banner out of the
JSON). `--fortune <ref>` keeps those leading up to one fortune; it works for
the interactive review too. This is what the `populate` skill
(`.claude/skills/populate/SKILL.md`) reads.

```json
{
  "fortune": "Q10",
  "fortunes": [{ "ref": "Q10", "label": "Autre", "candidates": 3 }],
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
  ]
}
```

| Key                  | Meaning                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------- |
| `fortune`            | the `--fortune` asked, or `null`                                                         |
| `fortunes`           | every fortune, with how many candidates lead up to it (the filter aside)                 |
| `unattached`         | how many candidates lead up to no fortune                                                |
| `from`, `to`, `kind` | the key of the decision `edges.json` awaits                                              |
| `ends`               | both ends as the database has them, with the category decided, if any                    |
| `wikidata`           | what Wikidata says: its share and dates, and the item's page (never a source)            |
| `suggested_category` | for ownership of an entity with no category yet, the one its kind suggests (else `null`) |
| `fortunes`           | the fortunes the candidate leads up to, by the linked walk over every edge not rejected  |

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
| `source_url` | yes      | the source                       |
| `checked_on` | yes      | when it was checked              |
