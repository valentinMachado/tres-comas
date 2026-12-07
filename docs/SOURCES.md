# The sources of an edge

What may confirm an edge (an ownership, a membership, a kinship, a board
seat) in `curation/edges.json`, and what may not. An edge has as many
sources as it takes, each saying what it establishes: the fact, the
control, the share, the dates (the format is in
[curation/README.md](../curation/README.md#sources)). It holds for a person
running `npm run review` and for Claude following the `populate` skill
alike. A figure and the price paid for a holding follow the same rules,
with their own (§ The sources of a figure and of a price). Settled on
2026-12-02; the sites' access and owners below were given from memory and
are **to be checked** before relying on them.

## Rules

1. **The page states what it establishes**: who holds what for `fact`,
   the share for `share_pct`, the date for `start_on`. A page that only
   mentions the two names together does not confirm anything. Whoever
   confirms has read it: never a fact from memory, never a page only seen
   in a search result.

   **One source per element when no page says it all.** The holding from
   the press, the share from the annual report, the date from an older
   article: each is a source of its own, establishing its part. A value no
   source read states is left out of the entry, and so never shown, even
   when Wikidata gives it. A second source that only confirms the fact
   again is welcome when the first is paid, partial or old (rules 4 and 6).

   **A share worked out from the page's own numbers is stated.** When a
   page gives the shares held and the total (Téthys's 152,514,292 of
   L'Oréal's 533,783,028 shares in its 2025 universal registration
   document), the percentage, rounded to two decimals, is established by
   that page: nothing is added that the page does not give.

   **A holding stated of a whole class establishes each of its members.**
   When the holder's page states it holds every thing of a kind (Royal
   Mail's « 115,000 postboxes » in IDS's 2024-25 annual report), an item
   Wikidata identifies as one of them (a Royal Mail post box in Winchester)
   is confirmed by that page: Wikidata says what the item is, the page who
   holds it. Such an item gets no category, so the quiz never asks it. The
   user left the decision to Claude on 2026-12-04.

   **A ship in a company's fleet is the company's.** When the company's own
   site or the press lists a ship in its fleet (Ponant's L'Austral and Le
   Commandant Charcot), the holding is confirmed, with control, though no
   page says who is its registered owner: decided by the user on
   2026-12-06.

2. **Never Wikidata, never Wikipedia.** Wikidata is where the candidates
   come from, so it cannot confirm them (`isSourceUrl` refuses it).
   Wikipedia is no better: it is a way to find the source it cites, which is
   then read and cited itself.
3. **A primary source for control and share**: the AMF, a group's annual
   report or universal registration document, BODACC, the registers. The
   press is enough for the fact of a holding; the exact share and who
   controls come from the primary source when one exists, added as a source
   establishing `share_pct` (and `controls`) beside the press's `fact`.
4. **Free before paid.** A player who clicks a paywalled source sees the
   paywall. When the same fact is in a free source, cite the free one; keep
   the paid one when it alone establishes the fact. An article read through
   a subscription still cites the free source when there is one.
5. **One fact repeated is one source.** An AFP dispatch carried by several
   papers is one source: cite the freest title. A fact read on the
   Acrimed / Monde diplomatique map cites the map; a fact read in an
   article cites the article.

   **The map alone confirms a title's link to its group** (Voici to Prisma
   Media, Corse-Matin to La Provence) when no other free page states it,
   as the user decided on 2026-12-06; a more recent page replaces it once
   found, since the map is dated. It never alone confirms a fact about
   Xavier Niel: Le Monde diplomatique, which makes it with Acrimed, is
   51 % Groupe Le Monde's (rule 6).

6. **A medium owned by a fortune does not alone confirm a fact about that
   fortune.** Prefer a primary or independent source. (Les Échos and Le
   Parisien belong to LVMH, Le Figaro to the Dassault family, from memory;
   see the table.)
7. **Doubt is reported, never settled.** Sources that disagree, a share
   that changed, a sale announced but not closed, a page that cannot be
   read: the edge stays a candidate and the case is reported to the user.
   When the doubt is only on a value (the share), the edge may be confirmed
   without it and the doubt reported.
8. A rejection needs no source: it says the edge is wrong (an ownership
   already ended, a namesake). It is still dated. **No holding is out of
   scope for its country or its size**, as the user decided on 2026-12-04:
   the database aims to be as correct as it can, so a fortune's holdings
   abroad are kept (ArcelorMittal's plants, Altice USA, Ineos's Manchester
   United) and so is the plumbing, the holdings and country subsidiaries
   that only carry shares (INEOS Europe, bioMérieux Inc.), each sourced like
   any edge. What the mindmap shows of them is decided there, not here. The
   only exception is a club's reserve teams (OM B, OGC Nice C), part of the
   club rather than something it holds, rejected (2026-12-04). A title's
   supplement or edition (Le Figaro Magazine, Le Parisien Week-End,
   M le magazine du Monde, Aujourd'hui en France), by contrast, is kept,
   held by the title's publisher, with no category: the map shows it, the
   quiz never asks it (decided by the user on 2026-12-06).

   **A residue the holder itself calls a sale of the whole is a holding
   over.** When the holder's own release announces « la cession de la
   totalité » and only a footnote keeps a token residue (Wendel's 30,000
   Saint-Gobain shares, about 1 M€, in its release of 7 November 2019),
   the holding is rejected: it was sold. The user left the decision to
   Claude on 2026-12-07.

9. **A direct holding that repeats a confirmed chain is rejected.** When the
   holder already reaches the held through a confirmed holding (the AFM
   through Adeo to Leroy Merlin, the Wertheimer brothers through Chanel to
   château Canon), the direct edge only draws the same fact twice; the
   chain says who holds it, and how.

   **A group's division holds what it calls its own.** When a division's
   own page lists a company among its companies or labels (Banijay UK's
   Kudos, Banijay Benelux's Southfields), the company is held through the
   division, even where a register draws another legal chain (Companies
   House puts Kudos under Shine Limited): the database follows how the
   group says it is organised, as the user decided on 2026-12-04. The
   direct edge from the group's head is then a repeat, rejected as above.

10. **Control is who decides, not a threshold.** `controls: true` is what
    makes a holding the answer to a question (`src/shared/ownership.js`): a
    holding without it is drawn on the map as a minority stake, and
    never asked about. It is set when the page read says the holder decides:
    the whole or a majority (« filiale de », « propriété de », « appartient
    à », « la totalité », its own brand), a declared control, or the first
    shareholder: the largest block, or the « actionnaire de référence »,
    below 50 % (the Arnault family group over LVMH, with about 49 % of the
    capital and most of the votes; Bolloré SE's 30 % of Canal+, Havas and
    Louis Hachette Group). The largest block counts even when the holder's
    own accounts call it an equity-method stake and a court finds control
    not established in law: whoever holds 30 % beside blocks of 15 % has
    the thing in hand, and the quiz asks about it. So does the largest block
    of capital whose votes only equal another holder's, when the issuer says
    no one controls it in law: SCDM's 28.3 % of Bouygues, with 29.3 % of the
    votes as the employees' funds, decided by the user on 2026-12-03. A
    control a page declares shared between named holders counts for each
    (SCDM, « contrôlée par Martin Bouygues, Olivier Bouygues et leurs
    familles »): the equal split below is two holders whose page names no
    one deciding. So is an equal split whose page says one holder
    consolidates it: Banijay Group's 50 % of Banijay Entertainment beside
    RedBird IMI's, « consolidated by Banijay Group », decided by the user on
    2026-12-04. So is a holding a page gives to two holders without their
    split, when every page that gives the same pair's split gives the
    first one the majority: EP Group's indirect holding of EP UK Bidco
    beside J&T Capital Partners (EP Group 56 % of EPH and of EP FR
    HoldCo, J&T 44 %), decided by the user on 2026-12-04. It is left out for a
    stake beside a larger holder (CMA CGM's 10 % of M6 beside RTL Group's
    48 %), for an equal split (two holders at 50 %), and when the page
    states the holding but neither its size nor who decides: the edge is
    confirmed, and the doubt reported.

    **An endowment fund (fonds de dotation) has no owner.** What it holds
    is drawn from the fund down, each link sourced; the fortune that
    founded or funds it is linked only by what it still holds itself:
    Xavier Niel's one share of NJJ Presse, under the Fonds pour
    l'indépendance de la presse, is a holding without `controls`;
    Libération, under the Fonds de dotation pour une presse indépendante
    that Altice endowed, is linked to no fortune. A page or a critic saying
    the founder steers the fund does not make it his: a link « founded » or
    « funds » waits for the design of notable links (P15a). Decided by the
    user on 2026-12-06.

## The sources of a figure and of a price

A figure (`curation/figures.json`: revenue, net income, staff, market
capitalisation, equity, share capital, audience share, circulation) and
the price paid for a holding (`price_amount` on an `owns` edge) follow the
rules above, with these. Settled on 2026-12-06 with the design of P14
(`management/README.md`).

11. **The page states the amount for its period.** A revenue is read in the
    accounts of the year it stands for (the annual report, the universal
    registration document, the accounts filed at the registry), a staff
    count as the company gives it for a date, a circulation from the ACPM,
    an audience share from Médiamétrie as a page publishes it. The amount
    is written as the page gives it, in its currency (never converted) and
    for the period it names: a page giving 2023's revenue does not confirm
    a candidate for 2024. A bound (« plus de 215 000 collaborateurs ») or a
    rounded headline (« 6,2 milliards ») is not an amount: the exact figure
    is looked for in the accounts' tables. An audience share is
    Médiamétrie's for individuals aged 4 and over, over the period it names
    (the Médiamat annuel for a year); a circulation is the ACPM's
    « diffusion France payée » for a month or a year. An ACPM period that
    names no months (« 2025-2026 ») is not entered.
12. **The page Wikidata cites is a lead.** The crawl keeps the URL a
    Wikidata statement cites (`reference_url`): it is read like any page,
    and cited when it states the amount; Wikidata's own amount is never
    written by default, since it may be rounded or from another scope.
13. **The group's consolidated figures, unless the page says otherwise.**
    A group's revenue is its consolidated revenue, as its accounts state
    it; a figure of one subsidiary goes on the subsidiary. The net income is
    the group's share (« part du groupe », attributable to the owners of the
    parent), the line the accounts and the press headline; the equity is the
    balance sheet's total equity, minority interests included. When
    Wikidata's amount is the other line, the candidate is confirmed with the
    amount the page gives for this one.
14. **A price is what the page says was paid**, for what it says was
    bought: the amount, its currency, and the date in `start_on` when the
    same page or another states it. An estimate (« environ », « selon nos
    informations ») is reported, never entered as the price. A price paid
    for another share than the one the edge holds now (a first block,
    later topped up) is not entered: the panel would show it as the price
    of the whole. Unlike a figure (rule 11), a price is entered as the
    page writes it, rounded included (« 16,1 milliards de dollars »): a
    deal's total is rarely stated more exactly, even in the accounts; the
    buyer's or the seller's own document comes first. Decided by the user
    on 2026-12-07.

## The sources

Role: _primary_ (the holder's or the State's own record), _press_, _map_,
_ranking_ (amounts only), _lead_ (to follow to a citable page), _none_.

| Source                                               | Role    | Access     | Mostly for                                          | Notes                                                                                   |
| ---------------------------------------------------- | ------- | ---------- | --------------------------------------------------- | --------------------------------------------------------------------------------------- |
| AMF                                                  | primary | free       | listed companies: exact share, control              | threshold crossings, universal registration documents                                   |
| Groups' annual reports                               | primary | free       | organisation chart, declared shareholding           | investor sites                                                                          |
| Senate inquiry on media concentration (2022)         | primary | free       | media                                               | owners' hearings included                                                               |
| Arcom                                                | primary | free       | licensed channels and radios                        |                                                                                         |
| ACPM                                                 | primary | free       | figures: the press's circulation                    | acpm.fr                                                                                 |
| Médiamétrie                                          | primary | partial    | figures: audience shares of channels and radios     | its own releases; the press carrying them cites them                                    |
| BODACC                                               | primary | free       | sales, mergers, changes of control                  | bodacc.fr; the exact date of an operation; needs JavaScript                             |
| National business register (INPI, data.inpi.fr)      | primary | free       | articles, filed accounts, officers                  | shareholding not always there; beneficial owners no longer public; needs JavaScript     |
| Annuaire des entreprises (data.gouv)                 | primary | free       | officers: `board_of` edges                          | not the shareholding                                                                    |
| Acrimed / Monde diplomatique map « Médias français » | map     | free       | media, each with its final owner                    | monde-diplomatique.fr/cartes/PPA; data on GitHub `mdiplo/Medias_francais` and data.gouv |
| Agone / Le Vent se Lève, map of publishing (2025)    | map     | to check   | publishing                                          |                                                                                         |
| Observatoire des multinationales                     | press   | free       | CAC 40, subsidiaries, controlling families          | multinationales.org; close to Basta! (rule 5)                                           |
| Basta!                                               | press   | free       | groups, industry                                    | basta.media                                                                             |
| Acrimed (articles)                                   | press   | free       | media: sales between two versions of the map        | acrimed.org                                                                             |
| Disclose                                             | press   | free       | investigations, industry                            |                                                                                         |
| Reporterre                                           | press   | free       | industry, food, retail, land, estates               |                                                                                         |
| Radio France / franceinfo                            | press   | free       | investigations, every category                      | public service: a good free replacement                                                 |
| Blast, Le Média, Off Investigation                   | press   | free       | investigations on fortunes, media                   | mostly video: a video may confirm if it states the fact; prefer a written page          |
| Monde diplomatique (articles)                        | press   | partial    | fortunes, groups, purchases                         |                                                                                         |
| Alternatives économiques                             | press   | partial    | groups, finance, family holdings                    |                                                                                         |
| Les Échos                                            | press   | partial    | purchases, sales, structures, shares                | owned by LVMH (from memory): not alone for a fact about Arnault or LVMH                 |
| Le Monde                                             | press   | partial    | every category                                      | shareholding around Xavier Niel (to check): same caution for a fact about Niel          |
| Le Figaro                                            | press   | partial    | economy, purchases                                  | owned by the Dassault family: same caution for Dassault                                 |
| Le Parisien                                          | press   | partial    | local facts, clubs, property                        | LVMH: as Les Échos                                                                      |
| Libération                                           | press   | partial    | investigations, media                               | shareholding to check (Patrick Drahi, through a fund, from memory)                      |
| L'Humanité                                           | press   | partial    | fortunes, tax                                       | independent of a fortune, from memory                                                   |
| Ouest-France                                         | press   | partial    | the West: estates, clubs, companies                 | owned by an association, from memory                                                    |
| Challenges                                           | press   | partial    | the fortunes ranking, transactions                  | the ranking's source; its own shareholding to check                                     |
| Mediacités                                           | press   | to check   | local: regional press, clubs                        |                                                                                         |
| Mediapart, Les Jours, Arrêt sur images, L'Informé    | press   | paid       | investigations; media (Les Jours, Arrêt sur images) | kept only when alone to establish the fact (rule 4)                                     |
| AFP                                                  | press   | via papers | dispatches on purchases                             | cite the freest title carrying it (rule 5)                                              |
| Forbes (ranking)                                     | ranking | free       | amounts in `estimates.json`                         | not a source of an edge                                                                 |
| Le Canard enchaîné                                   | lead    | paper      | every category                                      | little online: follow to a citable page (an archive, another medium carrying it)        |
| Wikipedia                                            | none    | free       | —                                                   | find the source it cites, read it, cite that (rule 2)                                   |

A research work (Oxfam, the Observatoire des inégalités, the Pinçon-Charlots)
confirms an edge only when it establishes a precise holding itself.
