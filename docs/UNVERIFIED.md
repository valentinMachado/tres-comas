# Never seen in a browser

What only the test suite has vouched for, and no person has yet looked at.
Read an area's entry before relying on it. A feature added without being seen
gets its entry here; one a person has checked leaves it.

## Page

Of the page (`public/`), only « Les coulisses » has been looked at in a
browser, on a desktop, over the real database (2026-12-06). The tests check
that the rest is served and that every module it imports is, nothing it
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
- « Les coulisses » (`js/backstage.js`), seen on a desktop: the first
  frame, unfolding, the layout, labels, arrows, colours and legend, the
  panel and its sources, the source filter, pan and zoom. Not seen: pinch
  on a real phone (`touch-action: none`), keyboard focus on SVG nodes and
  edges, the « voir dans les coulisses » link of the end screen and the way
  back to it, `prefers-reduced-motion` (the layout jumps to rest).
- Several sources per fact on the answer screen (`sourcesView`,
  `citeView` in `js/dom.js`): the « [1][2] » after a value and the list
  « Sources : [1] … ; [2] … » wrapping on a phone; only the panel of
  « Les coulisses » has been seen.
- `npm run demo` was only queried with curl: its data has no image files, so
  no image is ever drawn, and its few possessions make short games.

## Quiz API

- Called by the page, but no browser has yet run a game against it.
- The quiz's linked walk runs once per entity on every request: fast on
  test data, unmeasured on a real crawl. (The constellation's, on the real
  database of 2026-12-06: 0.13 s for the fortunes, 85–145 ms per fortune.)
- The quiz has never run on a database a real crawl filled: drawn from test
  data only.
  How many possessions are askable once `OWNS_DEPTH` reaches deep groups, how
  many are left out as ambiguous, and whether the wrong answers feel fair,
  are unknown.
- The masking of descriptions (`redact`) has met test sentences only, never
  Wikidata's real descriptions: a name written another way (an acronym, a
  former name) is not masked.

## Crawl and review

Not a browser matter, but the same gap: what only a simulated network and a
scripted curator have exercised.

- The crawl ran once against the real Wikidata (2026-12-02), before the walk
  followed the `owns` confirmed by hand and stopped at rejected ones, and
  before patents were ignored: those three are checked against fakes only,
  until the next crawl.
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
- Thumbnails and their credits have been seen in the panel of « Les
  coulisses » only; no licence or author text has been compared with its
  Commons page.

## Deployment

Nothing of it has run on the VM or been seen from the internet:

- `deploy.sh` has only been syntax-checked (`bash -n`) on Windows; no step
  of it has run on Linux: the swap, `npm ci`, pm2 (`pm2 startup systemd`),
  the archive's check and the swap of `data/` folders, the final `curl`.
- `npm run pack` was tested here (archive, hash, a database still in WAL
  mode), with the `tar` of this machine; the VM's `tar` reads the result
  but that has not been tried.
- `deploy/nginx.conf`, the DNS record, and certbot's certificate for
  `tres-comas.mache.lol` are not set up; whether port 3001
  is free on the VM is the user's word, not checked.
