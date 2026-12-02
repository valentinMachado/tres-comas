# Conventions

The reasons behind CLAUDE.md's rules, numbered as there. A rule without a reason
is a rule nobody can judge when a case does not fit it; when one does not fit,
say so rather than bend the code around it.

Most rules come from the author's earlier projects (guitar/NodaLab, subotage,
timeline, movie_quizz), where each one was learnt the hard way.

## Language, tone and style

**1. English in git, French on screen.** Code read by any contributor, and by
any tool, reads best in one language; the French notes stay in `management/`,
which never leaves the machine. The players are French and the subject is
French, so the site speaks French.

**2. Satire in the tone, never in the facts.** The site names real people. A
joke is read as a joke; a wrong fact presented as true is misinformation, and
about a named person it can be defamation. So the satire lives in how things
are said — labels, feedback after an answer, the commentary — and never in
what is claimed. A claim that cannot be sourced is left out, however funny.

**3. JSDoc, few inline comments.** A comment restating the code rots as soon as
the code changes; the reason for a choice does not. Editors show JSDoc on
hover, which is where a reader looks.

**4. Prettier and ESLint.** No style debate, and no diff noise: reformatting an
untouched file hides the real change in review.

## Code

**5. Two processes, one SQLite file.** From movie_quizz: a crawl that calls
external sources (Wikidata, Wikipedia, rankings) is slow, rate-limited and
fails in ways a player should never see. Kept in its own process, it can run
for hours, resume, and be run by hand; the server stays fast, works offline,
and deploys with a copy of the file.

**6. ESM, no build.** A build step is one more thing to break and to keep in
step with the served files. Browsers load ES modules natively, and Node 24 runs
the same files. `src/shared/` stays pure so a rule (scoring, how an answer is
compared) has one implementation both sides run.

**7. The general mechanism.** A special case patched in one place has to be
remembered in every place like it; a mechanism makes the bug unrepresentable.
Kinds of possession (media, brand, club, vineyard…) and game modes will keep
growing: what varies with them goes in a table keyed by kind.

**8. Least state.** Two fields that must agree eventually disagree. What can be
derived is derived.

## Data

**9. Sourced and dated.** Holdings change hands every year; a quiz asserting a
sale that was undone last month is wrong in public. The source lets anyone
check, the date says how fresh the claim is, and both together let the crawl
know what to check again.

**10. Never wipe the database.** From movie_quizz and guitar: a database rebuilt
from scratch to absorb a schema change loses what took hours to fetch, and the
hand corrections nobody wrote down elsewhere. SQLite cannot rename or retype a
column in place on every version, hence the rebuild in one transaction, which
either fully happens or not at all.

**11. The user runs the crawl.** A crawl can take hours and calls services
with rate limits; run by an assistant to check a change, it burns the quota
and writes into the real data. An isolated temporary database is enough to
test the code.

## Testing and delivery

**12. `node:test`, public API, a test per bug.** No framework to install or
upgrade; a test against private fields breaks on every refactor without
catching a bug. A bug reproduced by a test first is understood before it is
fixed, and stays fixed.

**13. Say what was not seen.** Tests see no screen. A feature only the suite
has vouched for is listed in `UNVERIFIED.md` until a person has looked at it.

**14. Green before done.** The checks are the definition of done, not an extra.

## Git and workflow

**15. Explicit staging, no stash.** The working tree often holds unrelated
edits open in the editor. On Windows with `core.autocrlf`, a stash or checkout
rewrites files with CRLF, which Prettier then flags everywhere; the user also
keeps stashes of their own.

**16. Commits on request.** The user decides when a change is done.

**17. Dependencies are decisions.** Each one is a licence, an upgrade to
follow and weight on a small VM. Node 24 ships `node:http`, `node:test` and
`node:sqlite`; reach for a package only when they fall short, and say why.

**18–19. Skills.** `phased-delivery` keeps a long task to one phase per
session, carried to the commit, with a hand-off prompt; `fix-across` makes a
change reach every place the same reasoning applies, so the user never has to
say the same thing twice.

**20–21. Backlog and current state.** A ticked list hides the live items among
dead ones, and a dated journal in CLAUDE.md grows until it costs every session
its context; git history is the record of what was done.
