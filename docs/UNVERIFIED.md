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
- « Les coulisses » (`js/backstage.js`), never drawn: the constellation's
  first frame and whether `fit` frames it; the force layout's feel (its
  constants in `FORCES` were tuned by numbers, not by eye) and whether ~30
  fortunes, then several unfolded, stay readable; the labels' overlap; the
  arrows touching the rims; the colours by category and the line styles
  against the legend; the dimming of the source filter; the panel and its
  links; pan, wheel zoom, pinch on a real phone (`touch-action: none`),
  and a pan not taken for a click; keyboard focus on SVG nodes and edges;
  the « voir dans les coulisses » link of the end screen and the way back
  to it; `prefers-reduced-motion` (the layout jumps to rest); a fortune's
  card with an amount in dollars (« Estimée à 9,8 Md$ (Forbes 2026, 353e) »).
- `npm run demo` was only queried with curl: its data has no image files, so
  no image is ever drawn, and its few possessions make short games.

## Quiz API

- Called by the page, but no browser has yet run a game against it, nor
  opened « Les coulisses ».
- The constellation's linked walk runs once per entity on every request,
  as the quiz's does: fast on test data, unmeasured on a real crawl.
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
  terminal, Ctrl-C included, nor `--fortune` or `--json` run on a real
  database: how many candidates a large group's batch holds, and how long
  the walk to the fortunes takes, are unknown.
- The `populate` skill (`.claude/skills/populate/SKILL.md`) has never run:
  neither its reading of the web (web-fetch, then Claude in Chrome) nor a
  batch carried to its import.
- The images step has never run against the real Commons: the `imageinfo`
  request and its `extmetadata` (licence, author), title normalisation and
  redirects, the thumbnail URLs and their extensions (an SVG rendered to
  PNG), Commons' rate limits on thumbnails, are checked against fakes only.
- No thumbnail has been looked at in a browser, `/images/…` included, and
  no licence or author text read by a person.

## Deployment

Nothing of it has run on the VM or been seen from the internet:

- `deploy.sh` has only been syntax-checked (`bash -n`) on Windows; no step
  of it has run on Linux: the swap, `npm ci`, pm2 (`pm2 startup systemd`),
  the archive's check and the swap of `data/` folders, the final `curl`.
- `npm run pack` was tested here (archive, hash, a database still in WAL
  mode), with the `tar` of this machine; the VM's `tar` reads the result
  but that has not been tried.
- `deploy/nginx.conf`, the DNS record, and certbot's certificate for
  `les-sources-du-ruissellement.mache.lol` are not set up; whether port 3001
  is free on the VM is the user's word, not checked.
