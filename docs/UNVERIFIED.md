# Never seen in a browser

What only the test suite has vouched for, and no person has yet looked at.
Read an area's entry before relying on it. A feature added without being seen
gets its entry here; one a person has checked leaves it.

## Page

The whole page (`public/`) has never been opened in a browser: the tests
check that it is served and that every module it imports is, nothing it
draws. In particular:

- The rules screen: the chips, the legends changing with the way the question
  goes, the count of `/api/pool-size` as the rules change, the start button
  disabled at zero, the rules remembered from one visit to the next.
- The board: the tiles in two rows, one column on a phone; the clock's bar,
  its red last seconds, and the keys A–D and 1–4; the suspense beat, the
  right and wrong colours; the score's bump and the streak.
- The reveal: the host's lines read in context, the chain of ownership and
  its links, the Commons credit under an image, the scroll to the next
  button.
- The end screen, « Rejouer » drawing questions not yet seen, and
  « Quitter » mid-question.
- The sounds (Web Audio), and the switch that turns them off.
- `prefers-reduced-motion`: fades instead of motion.
- `npm run demo` was only queried with curl: its data has no image files, so
  no image is ever drawn, and its few possessions make short games.

## Quiz API

- Called by the page, but no browser has yet run a game against it.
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
