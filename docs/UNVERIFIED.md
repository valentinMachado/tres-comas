# Never seen in a browser

What only the test suite has vouched for, and no person has yet looked at.
Read an area's entry before relying on it. A feature added without being seen
gets its entry here; one a person has checked leaves it.

## Page

- The placeholder page (`public/index.html`): served and matched by a test,
  never opened in a browser.

## Crawl and review

Not a browser matter, but the same gap: what only a simulated network and a
scripted curator have exercised.

- The crawl (`npm run crawl`) has never run against the real Wikidata: the
  request shapes (`wbgetentities`, the SPARQL query), the classes of
  `KIND_BY_CLASS`, and how many entities `OWNS_DEPTH` reaches from a large
  group are checked against fakes only.
- The review (`npm run review`) has never been used by a person in a
  terminal, Ctrl-C included.
