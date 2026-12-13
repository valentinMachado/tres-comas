# Never seen in a browser

What only the test suite has vouched for, and no person has yet looked at.
Read an area's entry before relying on it. A feature added without being seen
gets its entry here; one a person has checked leaves it.

## Page

The map of P13a (`js/map.js`, `js/panel.js`, `css/site.css`) was opened
once by the user in a desktop browser on the real database (2026-12-06):
it draws, « not too bad, still illegible », which the semantic zoom (P13b)
is for; the legend, then the source filter, were empty (an array handed
whole to `replaceChildren`, which writes it as text): `show` now flattens
what it is given, and the user saw the filter filled since (2026-12-06).
The semantic zoom of P13b was seen once by the user on a desktop
(2026-12-06): « ça va bien », labels still overlapping in places, to be
taken up later; the points below were not looked at one by one. The tests check that the page, its style and every module
it imports are served, and the server's map and layout, nothing it draws.
Its layout is now the poster's frame (P18a, `src/shared/layout.js`),
stored by `npm run layout`; nobody has seen it in the page. It was
measured and drawn as a static picture of straight lines, on a copy of
the real database of 2026-12-12 (1,153 nodes drawn, 49 fortunes with no
line left off): 64 pairs of lines crossing instead of 132 for the disc
with the sibling lines folded the same way; with the family read as a
family tree and the hints of `curation/layout.json` (2026-12-13), 6
between two tree edges, 14 within the families (mostly the Seydoux and
the Bouygues), 43 lines over a disc they do not touch instead of 105,
about 4 s to lay out, 0.2 s for the server to read. Since P18b
(2026-12-13) each tree is a tidy tree in layers: on the same copy, one
between two tree edges (Maya → iliad Holding and Xavier Niel → NJJ
Presse), 9 within the families, 22 lines over a disc, 85 pairs of tree
lines running alongside each other instead of 143 (most in the fans of
leaves round LVMH, L'Oréal, Banijay and Canal+), the map about 8,600 by
8,400 instead of 4,100 by 3,250 (Křetínský's tree reaching far out on
top), its centre empty; seen
as the skill's static drawing and once in a headless Chrome (the whole
map at 1600 by 1000, `/e/Q27893`), by no person: whether the trees read
at the zoom that shows the map whole, and on a phone. The disc
before it was seen by the user in the page (2026-12-07): « bonne
direction », some parts too dense; its bubbles were looked at only as a
static drawing of straight lines. Not looked at closely:

- The first frame: the whole map framed under the bar on top, how the 33
  constellations sit, whether the layout reads (`LAYOUT`, `STROKES`'
  lengths), whether it crowds the labels of the fortunes on their ring,
  the lines between fortunes now curved, and how
  long the 225 KB of `/api/map` and ~5,000 SVG elements
  take to draw, on a computer and on a phone.
- The light and dark themes (`prefers-color-scheme`): the swatches against
  the paper, the ring around light discs, the labels' halo, the accent of
  what is selected.
- The masking by zoom level removed (2026-12-12): every node and line
  shown whatever the zoom; whether the far view, every disc and line at
  once, still reads, and how fast it pans and zooms.
- What a choice pins: a node, its path to its fortunes and its neighbours,
  an edge with its ends, a link between fortunes with the nodes that carry
  it, their labels placed first.
- The labels placed without overlap at each frame (`placeLabels`), their
  widths measured on a canvas with the page's font, the fortunes' first,
  each under its disc or else above, right or left, clear of the discs: the first version, under the disc only and blind to discs, was
  seen overlapping (2026-12-06); this one is not seen. Whether they jump
  about or flicker while panning; the shares and the counts competing with
  them.
- The links between fortunes: their thin line and count, the panel
  listing what carries them. Since 2026-12-13 a node the lines drawn lead
  up to both fortunes carries none, and the real map has none left (9
  before, Courbit and Bolloré through Banijay among them): the line and its
  panel are seen only in the tests.
- Companies sized by what they hold (LVMH the largest, 15 units, below the
  smallest fortune); labels and shares at a constant size on screen (`--k`
  in a `calc()` of an SVG `font-size`); the arrows, now 7 pixels whatever
  the zoom (`markerWidth` set at each zoom).
- The lines now straight (seen once, in a headless Chrome on the real
  database, 2026-12-13: LVMH's fan no longer cuts across itself), two
  edges between the same pair bending apart; a couple's child drawn from
  the middle of their line (`couplesOf`), never seen up close, nor how a
  click or a highlight on that line reads; the line between Bernard
  Arnault and Xavier Niel gone, Delphine Arnault between them (seen in the
  same headless Chrome); the of each stroke, the share on every `owns` edge that has one.
- The panel: a drawer on the right on a computer, a sheet from the bottom on
  a phone, its slide (a fade under `prefers-reduced-motion`), its content
  for a fortune, a possession and an edge, Escape and the close button, the
  images and their credits.
- The legend folding away.
- The images in the discs (P13d), seen only in a headless Chrome on a
  copy of the real database, at two views of a desktop (the whole map:
  no image; Antoine Arnault opened: fortunes' portraits, a few initials,
  Hermès's logo on its white backdrop). Unseen: the fade in and out while
  zooming, a logo's legibility in a small disc, the initials' contrast on
  the pale hues (the art's amber, the waypoints' grey) and in the dark
  theme, a cropped portrait's framing, an image failing to load (the
  initials should stay), the selected ring over an image, a phone.
- What the images cost, measured by working out what each view asks for
  on the real map (448 of its 906 nodes have an image, 13.3 MB of
  thumbnails 400 pixels wide), never in a browser's network panel: a
  desktop view of 1440 × 900 asks for at most 3 images (230 KB) framing
  the whole map and at most 68 (2.1 MB) at any zoom, about 5 to 30 (0.3
  to 1 MB) in the middle; a phone's 390 × 844 at most 53 (1.6 MB).
  Images are cached for good once loaded.
- Finding and sharing (P13c), seen only in a headless Chrome on the demo's
  data (`/e/Q11` on a desktop: the node centred left of the drawer, its
  path pinned, the panel open, the title « Qui possède Le Quotidien ? »);
  nobody has typed in the search or used the filters:
  - the search box: results as one types, ignoring accents, each with its
    category and fortunes, arrows, Enter and Escape, a click choosing; the
    view centring and zooming on the node chosen (`FOCUS`),
    with the panel open beside it; on the real map, whether the zoom
    reached is the right one;
  - the URL: `/e/<ref>` opened directly, the back and forward buttons
    walking through what was opened, the tab's title following;
  - the preview of a shared link (`og:*` tags, `public/og.png`) as a
    messaging app or a social site shows it: never tried, nothing is
    deployed; `og:url` and `og:image` rely on nginx forwarding `Host` and
    `X-Forwarded-Proto`;
  - the filters (category, kind of line, source) folded under their
    button: lighting what they let through, dimming the rest, together,
    the count on the button, « Tout montrer »; the panel's button lighting
    a site still working through them;
  - the bar on a phone: a headless Chrome cannot be narrower than about
    500 pixels, so the name, the search and the filters on one line at
    390 pixels are unseen.
- Pan and zoom with the mouse, the wheel, a finger, a pinch on a real phone
  (`touch-action: none`), the three buttons; keyboard focus on SVG nodes
  and edges (906 + 952 tab stops).
- The quiz is no longer reachable from the page, so none of it can be seen
  until it returns: the rules screen, the board, the reveal, the end
  screen, the sounds, its `prefers-reduced-motion`, its several sources per
  fact (`sourcesView`, `citeView`).
- `npm run demo` was only queried with curl: its data has no image files, so
  no image is ever drawn.
- The figures in a node's panel (P14a, « En chiffres »: each measure's
  latest value, its period and sources, the earlier years under
  « Années précédentes ») and the price paid in an edge's panel (« Prix
  payé ») have never been seen: only the API is tested. The demo shows
  them on Le Quotidien and on Holdingco's line to it. How the panel reads
  with eight measures and long source titles, in both themes and on a
  phone, is unknown.

- The frame (P18a) in the page: whether it reads as the poster does, the
  empty centre (room for a title the page does not draw), the relatives
  in rows inside the frame, a relative kin to two neighbours between them
  (Delphine Arnault between Bernard Arnault and Xavier Niel), the family
  lines folded as a family tree (`foldFamily`, now drawn by the page too:
  fewer sibling lines, a parent's fan in their place), LVMH's looser fan, the fortunes crowded where many small ones
  sit side by side (their labels), and the fit of the first frame to a
  landscape map on a phone held upright.
- A fortune with no line (`x`, `y` null in `/api/map`): not drawn, found by
  the search, its page `/e/<ref>` opening its panel without moving the
  view. Checked by the tests of the server only; the page's code skipping
  it has run in no browser.
- The `map-layout` skill (`.claude/skills/map-layout/`): written, its
  measuring script run on a copy of the real database; the loop of
  touching up `curation/layout.json` was run twice (2026-12-13, the
  second after P18b left no nudge), and `npm run layout` on `data/`; the
  result has been seen only as the skill's static drawing.

## Quiz API

- Called by the page, but no browser has yet run a game against it.
- The quiz's linked walk runs once per entity on every request: fast on
  test data, unmeasured on a real crawl. (The map's, on the real database
  of 2026-12-06: about 0.15 s.)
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
  until the next crawl. So is the walk starting again with the full depth
  below every confirmed holding (P13e): how many more entities and
  candidates it brings, and how much longer discover takes, are unknown.
- The review (`npm run review`) has never been used by a person in a
  terminal, Ctrl-C included, nor `--fortune` or `--json` run on a real
  database: how many candidates a large group's batch holds, and how long
  the walk to the fortunes takes, are unknown.
- The `populate` skill (`.claude/skills/populate/SKILL.md`) has never run:
  neither its reading of the web (web-fetch, then Claude in Chrome) nor a
  batch carried to its import.
- The images step's fallback on the Wikipedia article (the `article` kind)
  has never run against the real French Wikipedia: the `pageimages`
  request with `pilicense=free`, the `imagerepository` of its files, the
  underscores in the names it gives, how many of the 458 nodes of the map
  without an image it gives one to, are checked against fakes only. The
  `frwiki` sitelink now asked of Wikidata with every entity is too.
- The candidate figures (P14a: `figuresOf` in the edges step, the latest
  period of each measure, its currency and the page Wikidata cites) are
  checked against fakes only, until the next crawl: how many entities get
  figures, how many statements are skipped for a missing point in time or
  an unknown currency, are unknown. Their review, interactive or by
  `--json`, has run on scripted input only.
- The migration to schema 6 (the `place` table) has run on a copy of the
  real database (2026-12-12, by `npm run layout` on the copy); not yet on
  `data/`, which `npm run layout` or `npm run import` will migrate. Until
  then the server refuses the older file: run one of them before
  `npm start`.
- The migration to schema 5 (the `figure` table, the price on `edge`, the
  `source` table rebuilt with `figure_id`) has run on a copy of the real
  database (2026-12-06: its 1,265 sources kept, `integrity_check` ok,
  `review --json` and the server reading it); not yet on `data/`, which
  `npm run import` will migrate.
- The migration to schema 4 (the `image` table rebuilt for the `article`
  kind) has run on a copy of the real database (2026-12-06: its 788
  images kept, `integrity_check` ok), and since on `data/` itself (at
  schema 4 on 2026-12-06), whose images no one has looked at since.
- Thumbnails and their credits have been seen in the panel of the earlier
  mindmap only (« Les coulisses », replaced in P13a); no licence or author
  text has been compared with its Commons page.

## Deployment

`deploy.sh` has run on the VM to the end (2026-12-08): swap, `npm ci`, the
archive's check and the swap of `data/` folders, pm2, the final `curl`; `/`,
`/api/map` and `/images/` answer on 127.0.0.1:3001. Not yet seen:

- `pm2 startup systemd`: whether the server comes back after a reboot.
- The swap check's other branch (an active swap file really too small).
- `npm run pack` was tested here (archive, hash, a database still in WAL
  mode), with the `tar` of this machine; the VM's `tar` reads the result
  but that has not been tried.
- `https://tres-comas.mache.lol` answers (nginx, certbot's certificate and
  redirect, 2026-12-08) and was seen working once in a browser; no screen
  of it has been looked at in detail there.
