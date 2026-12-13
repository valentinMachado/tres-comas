---
name: map-layout
description: >-
  Lay the map out again and touch it up by hand: run the layout on a copy of
  the database, look at the drawing, write the order of the fortunes round
  the frame and the nudges into curation/layout.json until the map meets its
  criterion, then store the places with `npm run layout`. The user runs it by
  hand before looking at the map or before a deployment: "retouche la
  carte", "lance map-layout", "refais la disposition". Never run unasked.
---

# Map layout

The map's places are worked out offline and stored in the database's
`place` table; the server only reads them (CLAUDE.md rule 5). The algorithm
(`layoutMap`, `src/shared/layout.js`) places the 1,200 nodes; this skill
looks at what it gives and corrects what it misses, through
`curation/layout.json` (`src/layout/hints.js`), versioned with the other
decisions. Talk to the user in French.

## The criterion

From the plan (`management/README.md`, P18): **no crossing between two tree
edges, none within a family, a line over a disc it does not touch only by
exception**; the rest (second owners, lines between fortunes) as few as
possible. Since P18b, also **as few pairs of tree lines running alongside
each other** as the graph allows (`hugs`: nearly parallel, under 6 units
apart over 30 or more, outside the discs at their ends; they do not
cross, yet read as one line). `measure.mjs` prints these four counters as
`criterion`.

## The loop

1. **Copy the database** into the scratchpad, never work on `data/`
   (CLAUDE.md rule 11):
   `cp data/tres-comas.sqlite <scratchpad>/map/db.sqlite`. If
   `npm run layout` or the server says the schema is behind, run
   `npm run layout -- <copy>` once: it migrates the copy.
2. **Measure and draw**:
   `node .claude/skills/map-layout/measure.mjs <copy> <scratchpad>/map`.
   It reads `curation/layout.json`, lays the map out (nothing is written to
   the copy), prints the counters, writes `report.json` (every crossing
   with its two lines named and where it is, every line over a disc, every
   overlap) and draws `map.svg` / `map.png`: tree lines grey, family blue,
   the others red, each crossing ringed in red. Look at the PNG with Read.
3. **Look closely** where `report.json` lists crossings:
   `--around <ref> --radius 500` draws the spot round a node.
   `report.json`'s `hugSpots` lists the lines running alongside, longest
   first; the drawing squares them in purple. `--no-nudges` lays the map
   out with the order but without the nudges: after a change of the
   algorithm, to see which nudges still help (a nudge's `why` names
   places that may have moved).
4. **Touch up**, in `curation/layout.json`:
   - `order`: the fortunes round the frame, clockwise from the right (the
     whole list, refs as in `curation/`). Reorder it when two fortunes whose
     trees or families tangle should swap, or when fortunes tied by a shared
     holding sit apart. Start from the order the layout left:
     `report.json`'s `order` (refs and labels); leave `order` out of the
     hints to let the algorithm choose.
   - `nudges`: `{ "ref", "dx", "dy", "why" }`, a node moved with everything
     that hangs from it, in the layout's units (the drawing's). `why`, in
     French, says what it undoes. Prefer one nudge high in a branch to many
     on its leaves.
     Then measure again (step 2). Each round, say to the user in a line what
     changed and the counters before and after.
5. **Stop** when the criterion is met, or when a round no longer improves it
   (say what is left and why it resists: a family too large for its slot, a
   holding shared by two trees far apart on the frame).
6. **Store**: `npm run layout` writes the places into `data/tres-comas.sqlite`
   (the only write this skill makes outside `curation/`), then show the
   user the final drawing and the counters. The user commits
   `curation/layout.json` when they validate it (rule 16), and packs the
   database for the VM as usual (`npm run pack`).

## What the skill does not do

- It never edits the algorithm to fit one spot: a fix that would help every
  graph is proposed to the user as a change of `src/shared/layout.js`, with
  its tests (rule 7).
- It never touches the facts, `curation/`'s other files or the crawl.
- A node the graph gained after the last `npm run layout` is placed by the
  server beside a neighbour (`placesOf`); the next run of this skill gives it
  its real place.
