# Design

The look and the voice of the site. Nothing is built yet: this is the
direction the first screens follow, refined here as they are made.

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
  under it is exact, with its source a tap away).
- **Sound**: a buzzer, a right-answer jingle, a wrong-answer sting, all short,
  all switchable off.

It takes the _genre_ of the TV quiz, not any one show: no name, logo, set
design, music or catchphrase of an existing programme.

## Rules for the screens

- Colours, spacing, radii, type sizes and durations come from CSS custom
  properties in one place; no literal colour in a component's CSS.
- Motion is part of the show, but under `prefers-reduced-motion` a fade
  replaces it, never a missing state.
- Phone first: a contestant plays on a phone; the four tiles stack in one
  column on a narrow screen.
