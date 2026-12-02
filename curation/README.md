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

The crawl walks Wikidata from each fortune with a QID.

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
| `controls`   |                | `true` when the holder controls (majority or declared control)          |
| `share_pct`  |                | the share held, 0 to 100; left out, Wikidata's is kept                  |
| `start_on`   |                | since when; left out, Wikidata's is kept                                |
| `end_on`     |                | until when (`null`: still so)                                           |
| `source_url` | when confirmed | the source                                                              |
| `checked_on` | yes            | when it was checked                                                     |

## estimates.json

What a fortune is worth in a ranking, for "richer than?" later.

| Key          | Required | Meaning                          |
| ------------ | -------- | -------------------------------- |
| `fortune`    | yes      | a reference from `fortunes.json` |
| `ranking`    | yes      | `challenges`, `forbes`…          |
| `year`       | yes      | the ranking's year               |
| `amount_eur` |          | the amount, in euros             |
| `rank`       |          | the rank                         |
| `source_url` | yes      | the source                       |
| `checked_on` | yes      | when it was checked              |
