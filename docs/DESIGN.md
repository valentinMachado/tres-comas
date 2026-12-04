# Design

The look and the voice of the site. The four-choice game follows it
(`public/`, docs/ARCHITECTURE.md § Page), and so does « Les coulisses », the
mindmap.

## A TV quiz show

The site looks like a game show set: the player is the contestant, the page is
the studio.

- **The set**: a dark stage, spotlights, a glowing frame around the question.
- **The question** sits in a lit panel above the answers, the possession shown
  large (its logo, photo or name).
- **The answers** are four wide tiles in two rows, lettered A to D. A tile
  picked lights up, holds a beat of suspense, then turns to the right or wrong
  colour; the right one always lights in the end.
- **The clock**: a countdown per question, visible and audible.
- **The score**: a running total in a studio counter, with a streak.
- **The host**: one line of satirical commentary after each answer, in the
  voice of a game show host (CONVENTIONS §2: the joke is in the tone, the fact
  under it is exact, with its source a tap away). The lines are
  `src/shared/host.js`, by category and outcome (right, wrong, time out),
  with a line for a streak and a verdict at the end. A line names no fact but
  the answer's own (the possession, the fortune, the date a fortune got it
  directly); a joke never claims anything of the person named.
- **The reveal**: after each answer, the chain of ownership from the fortune
  down, every link with its sources as links (named by their title, else
  their site), when each was published and checked, and each value (the
  link, its share, since when) followed by the numbers of the sources that
  establish it, as Wikipedia's « [1][2] », when there are several; and the
  image with its author, licence and Commons page.
  The player moves on when done reading; the next question waits.
- **Sound**: a tick in the last seconds, a pick, a right-answer chime, a
  wrong-answer sting, a time-out buzzer, all short tones made in the
  browser, all switchable off.

## « Les coulisses »

Behind the set, where the player sees who holds what. Same studio: the map
is a lit panel on the stage.

- **The constellation**: the fortunes are gold discs, sized by what they
  are worth when every fortune has an estimate, otherwise by how many
  possessions the database shows of them. A click unfolds one: its holdings
  (grey, `--holding`, as is an entity with no category yet), its groups
  (a lighter grey, `--category-group`), its possessions (a colour per category, `--category-*`), its
  relatives.
- **The lines**: solid for control, dashed with its % for a minority share,
  dotted for family, dash-dot for a board seat; an arrow points at what is
  held. The legend says so.
- **The panel**: under the map, the node or the line clicked, every fact
  with its sources as links, numbered beside the values when there are
  several, and the dates they were checked. A site chosen lights what one
  of its pages established; the rest dims.
- **On a phone**: one finger pans, two zoom; the buttons zoom too.

It takes the _genre_ of the TV quiz, not any one show: no name, logo, set
design, music or catchphrase of an existing programme.

## Rules for the screens

- Colours, spacing, radii, type sizes and durations come from CSS custom
  properties in one place; no literal colour in a component's CSS.
- Motion is part of the show, but under `prefers-reduced-motion` a fade
  replaces it, never a missing state.
- Phone first: a contestant plays on a phone; the four tiles stack in one
  column on a narrow screen.
