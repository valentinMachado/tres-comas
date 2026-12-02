---
name: fix-across
description: >-
  After fixing, changing or extending one place (a game mode, a kind of
  possession, a screen, a route, a crawl source, a document), find every other
  place the same reasoning applies and do the same there, in the same change,
  unasked. Use whenever work bears on one place: a bug report, a feature
  request ("on this mode it would be nice if…"), a review remark. Runs before
  announcing the work done.
---

# Fix across

A remark about one place almost never concerns that place alone: the game modes
repeat the same question and answer flow, the kinds of possession the same
sourcing, and the server and the page share rules. **Every change ends with the
same change in its siblings**, without asking. The user must never say the same
thing twice.

**Doing it is the rule; offering it is the failure.** Ending with "I can also
do it on Y if you like" when the same reasoning clearly applies to Y is exactly
what this skill exists to prevent. Ask only when the sibling has a real reason
to differ that you can name.

## The loop

1. **Do the requested work.**
2. **Name the pattern, not the case.** One sentence saying what the change is
   in general: "a fact shown without its date", "a mode that does not reveal
   the source after the answer", "a colour written outside the tokens", "a
   rule checked by the page but not the server". That sentence is what you
   search for.
3. **Build it at the root when there is one.** If the places share a piece (a
   rule in `src/shared/`, a design token, a table keyed by kind), put the
   change there once.
4. **Sweep the neighbours.**
   - **Every game mode**, and **every kind of possession** (media, brand,
     club, vineyard, relation…).
   - **Server ↔ page**: a rule the page applies is the server's too.
   - **Every crawl source** for a data rule (sourcing, dating, naming).
   - **The docs**: CLAUDE.md, `docs/*.md`, `docs/UNVERIFIED.md`.
5. **Decide each occurrence.** Same reasoning → same change, adapted. A reason
   to differ that fits in one sentence → leave it and say why. A matter of the
   user's taste → ask once, at the end, after doing everything else.
6. **Test** each changed place, then run the checks of CLAUDE.md rule 14.
7. **Report** in a short section: the pattern in one line; the other places
   changed (or "no other place concerned", after actually searching); those
   left aside, with the reason.

Do not turn the change into an unrequested refactor: a shared root that would
need a new abstraction is proposed, not built.
