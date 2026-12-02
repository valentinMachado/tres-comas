# Never seen in a browser

What only the test suite has vouched for, and no person has yet looked at.
Read an area's entry before relying on it. A feature added without being seen
gets its entry here; one a person has checked leaves it.

## Page

- The placeholder page (`public/index.html`): served and matched by a test,
  never opened in a browser.

## Quiz API

- No page calls it yet: `docs/API.md` is checked by the tests only.
- Never run on a database a real crawl filled: drawn from test data only.
  How many possessions are askable once `OWNS_DEPTH` reaches deep groups, how
  many are left out as ambiguous, and whether the wrong answers feel fair,
  are unknown.
- The masking of descriptions (`redact`) has met test sentences only, never
  Wikidata's real descriptions: a name written another way (an acronym, a
  former name) is not masked.

## Crawl and review

Not a browser matter, but the same gap: what only a simulated network and a
scripted curator have exercised.

- The crawl (`npm run crawl`) has never run against the real Wikidata: the
  request shapes (`wbgetentities`, the SPARQL query), the classes of
  `KIND_BY_CLASS`, and how many entities `OWNS_DEPTH` reaches from a large
  group are checked against fakes only.
- The review (`npm run review`) has never been used by a person in a
  terminal, Ctrl-C included.
- The images step has never run against the real Commons: the `imageinfo`
  request and its `extmetadata` (licence, author), title normalisation and
  redirects, the thumbnail URLs and their extensions (an SVG rendered to
  PNG), Commons' rate limits on thumbnails, are checked against fakes only.
- No thumbnail has been looked at in a browser, `/images/…` included, and
  no licence or author text read by a person.
