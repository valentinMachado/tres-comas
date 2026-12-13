# Design

The look and the voice of the site: a map of what France's billionaires own,
readable and plain. The page has its look, its full-screen map, its curves,
its panel (P13a), its labels placed by importance (P13b), the search, the node's URL and
the filters (P13c), the images in the discs (P13d), the poster's frame
(P18a). The quiz, set aside,
keeps the earlier TV quiz set.

## Readable and plain

- **Light and dark**: light by default, dark when the system asks for it
  (`prefers-color-scheme`). Every colour exists in both.
- **Type**: the system's own fonts, nothing to download. The name « Tres
  Comas » is set in type, without a logo.
- **Colour**: ink and paper, one accent for what is chosen or searched.
  Fortunes are ink discs; the eight most frequent categories of possession
  have a hue each (`--swatch-*`, `SWATCHES` in `src/shared/map.js`), from a
  palette checked for colour blindness and contrast against the paper of
  both themes; a ninth hue would be told apart from none, so the other
  categories, and a node with none yet, share a grey. Every disc has a thin
  ring, since some hues are pale on the light paper, and the panel and the
  legend always name the category. Holdings and groups are small grey
  waypoints.
- **The voice**: the satire is in the words (the tagline, empty states, the
  panel's lines, the host's lines of the quiz), never in the drawing and
  never in a fact (CONVENTIONS §2).

## The map

The home page is the map, full screen: every fortune and everything the
database shows of them, laid out once and stored (`npm run layout`, touched
up by hand through the `map-layout` skill), so a node is always in the
same place, for every visitor. The layout follows the poster « Médias
français, qui possède quoi ? » of the Monde diplomatique and Acrimed: the
fortunes on a frame round an empty centre, wider than tall, each tree
going outward from its fortune's place on the frame, the relatives in
rows just inside it (one kin to the fortune next on the frame too, a
daughter married to the neighbour, between the two), fortunes that share a possession or a family tie
side by side, as few lines crossing as the graph allows. Each tree is
drawn as a tidy tree in layers: a company's holdings all on one layer
beyond it, gathered close to it, so its lines go out to one distance and
fan out instead of running long and side by side; holdings that reach
far to the side lie on an arc round it, so their lines still part. The
frame is as large as the trees need, and the centre stays empty. A fortune with no line is not drawn: the search finds it
and opens its panel.

- **Everything at once**: the whole graph is loaded and every node and
  line shows whatever the zoom, with a line between two fortunes that
  share a possession or a family tie the lines drawn do not already lead
  up to both, with how many; a click on one lists them. A tie the map
  already shows (a company both hold, even through holdings; a daughter
  married to the other) gets no such line.
  Labels show by importance (the node chosen or searched, its path up to
  its fortunes and its neighbours first, then fortunes, then the larger,
  then the shallower) and never overlap.
- **Sizes**: a disc's area follows a measure: a fortune's estimate, a
  company's revenue once every company compared has one, otherwise how many
  things it holds. A scale only some nodes have is not used.
- **Lines**: straight, as the layout measured them (curves bent the same
  way cut across each other in a large fan), a second line between the
  same pair bent apart, a line between two fortunes lightly curved; solid for control, dashed with its % for a minority share, dotted
  for family, dash-dot for a board seat; the family read as a family
  tree, a sibling or a membership already shown through a parent not
  drawn again, a couple's child drawn once from the middle of their line
  (the panel still lists every tie); every ownership line with a known
  share shows it, room allowing; an arrow, the same size at any zoom,
  points at what is held. The legend says so and
  folds away.
- **Images**: once a disc is large enough on screen, it shows its image:
  a photo cropped to the disc, a logo whole on white (logos are drawn for
  white, in both themes), the ring kept over either. The image is the
  node's Commons logo, else its picture, else the main image of its
  French Wikipedia article when that one is free and on Commons. Without
  one, or until it has loaded, its initials, white on its category's
  colour (on ink, in the paper's colour, for a fortune). Only images with
  a known licence are shown, credited in the panel; none is downloaded
  before its disc is seen.

## Finding and sharing

- **Search**, over the loaded graph, ignoring accents and case: a result
  says its category and its fortune; choosing it centres and zooms on it,
  lights its path and opens its panel.
- **Every node has a URL**, `/e/<ref>`, whose title and preview name it (« Qui
  possède Le Monde ? »), read from the database by the server; the back
  button follows what was opened. The preview's image is the site's own,
  the same for every node (`public/og.png`: the name, the tagline, a
  made-up constellation), since a node's Commons image would travel
  without its credit.
- **Filters**, folded under a button in the bar: by category, by kind of
  line, by source site. A filter dims the rest rather than hiding it, so
  the map keeps its shape.

## The panel

The node or the line clicked: every fact with its sources as links, named by
their title or else their site, numbered beside the values as Wikipedia's
« [1][2] » when there are several, when each was published and checked,
since when the link holds when that is known, and the image's author,
licence and Commons page. A drawer on the right on a computer, a sheet from
the bottom on a phone.

## The quiz, set aside

Until its redesign, the four-choice game keeps the look of a TV quiz show:
a dark stage, four lettered tiles, a clock per question, a beat of suspense
before the verdict, a host's satirical line after each answer
(`src/shared/host.js`: it names no fact but the answer's own and claims
nothing of the person named), the sourced chain of ownership, and short
tones made in the browser, nobody's jingle, all switchable off. It takes
the genre, not any one show. No link leads to it while the map is built.

## Rules for the screens

- Colours, spacing, radii, type sizes and durations come from CSS custom
  properties in one place, defined for both themes; no literal colour in a
  component's CSS.
- Under `prefers-reduced-motion` a fade replaces motion, never a missing
  state.
- Phone first: one finger pans, two zoom, the buttons zoom too; the panel is
  a sheet.
