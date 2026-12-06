import { openDatabase } from "../../src/db/database.js";

/**
 * A database in memory with a small graph covering each case of the draw.
 * Not real facts: test data, whatever the labels look like.
 *
 * Fortunes: Q1 (a person), Q2 (a family), Q3, Q4, Q5 (foreign).
 * Askable: Q11 (Q1 through the holding Q10), Q12 (Q3), Q13 (Q4), Q14 (Q4,
 * Q5 holding a minority share), Q15 (Q2), Q18 (a relative of Q1), Q21 (Q1
 * through Q10, Q2 a candidate owner).
 * Not askable: Q10 (a holding, a link of a chain), Q16 (two controlling fortunes), Q17 (only
 * a candidate edge), Q19 (a holding that ended).
 *
 * Each confirmed edge has a source establishing what it states, but two: Q1
 * holds Q10 by two sources, the second for the share alone; Q4's 70 % of
 * Q13 is established by none, so it never reaches a player. Holdingco paid
 * a price for Le Quotidien that a source states; Personne Quatre's price
 * for Le Soir is established by none.
 *
 * Figures: Le Quotidien's revenue for 2024 and 2023 and its staff for 2024
 * are confirmed and sourced; its revenue for 2025 is a candidate, and its
 * net income is confirmed without a source of the fact: neither is shown.
 *
 * @returns {import("node:sqlite").DatabaseSync}
 */
export function quizDatabase() {
  const db = openDatabase(":memory:");
  const article = "'https://example.org/article', '2026-12-01'";
  db.exec(`
    INSERT INTO entity (id, qid, kind, category, label, description) VALUES
      (1, 'Q1', 'person', NULL, 'Personne Un', NULL),
      (2, 'Q2', 'family', NULL, 'Famille Deux', NULL),
      (3, 'Q3', 'person', NULL, 'Personne Trois', NULL),
      (4, 'Q4', 'person', NULL, 'Personne Quatre', NULL),
      (5, 'Q5', 'person', NULL, 'Personne Cinq', NULL),
      (10, 'Q10', 'company', 'holding', 'Holdingco', 'groupe de luxe'),
      (11, 'Q11', 'media', 'media', 'Le Quotidien', 'quotidien économique de Holdingco'),
      (12, 'Q12', 'media', 'media', 'La Chaîne', NULL),
      (13, 'Q13', 'company', 'industry', 'Opérateur', 'opérateur de Personne Quatre'),
      (14, 'Q14', 'media', 'media', 'Le Soir', 'Le Soir, quotidien du soir'),
      (15, 'Q15', 'brand', 'retail', 'Hyper', 'chaîne de magasins'),
      (16, 'Q16', 'media', 'media', 'Partagé', NULL),
      (17, 'Q17', 'media', 'media', 'Candidat', NULL),
      (18, 'Q18', 'person', 'family', 'Fille Un', 'dirigeante, fille de Personne Un'),
      (19, 'Q19', 'media', 'media', 'Vendu', NULL),
      (21, 'Q21', 'media', 'media', 'Le Régional', NULL);
    INSERT INTO fortune (entity_id, label, is_foreign) VALUES
      (1, 'Personne Un et sa famille', 0),
      (2, 'Famille Deux', 0),
      (3, 'Personne Trois', 0),
      (4, 'Personne Quatre', 0),
      (5, 'Personne Cinq', 1);
    INSERT INTO source (fortune_id, position, url, checked_on, establishes)
      SELECT entity_id, 1, 'https://example.org/ranking', '2026-11-01', '["fact"]'
      FROM fortune;
    INSERT INTO edge (id, from_id, to_id, kind, share_pct, controls, start_on, end_on,
                      status, origin) VALUES
      (1, 1, 10, 'owns', 48, 1, '1989', NULL, 'confirmed', 'curation'),
      (2, 10, 11, 'owns', 100, 1, '2007', NULL, 'confirmed', 'curation'),
      (3, 3, 12, 'owns', NULL, 1, NULL, NULL, 'confirmed', 'curation'),
      (4, 4, 13, 'owns', 70, 1, NULL, NULL, 'confirmed', 'curation'),
      (5, 4, 14, 'owns', 51, 1, '2010', NULL, 'confirmed', 'curation'),
      (6, 5, 14, 'owns', 49, 0, NULL, NULL, 'confirmed', 'curation'),
      (7, 2, 15, 'owns', NULL, 1, NULL, NULL, 'confirmed', 'curation'),
      (8, 3, 16, 'owns', NULL, 1, NULL, NULL, 'confirmed', 'curation'),
      (9, 4, 16, 'owns', NULL, 1, NULL, NULL, 'confirmed', 'curation'),
      (10, 1, 17, 'owns', NULL, 1, NULL, NULL, 'candidate', 'wikidata'),
      (11, 1, 18, 'parent_of', NULL, 0, NULL, NULL, 'confirmed', 'curation'),
      (12, 3, 19, 'owns', NULL, 1, '2001', '2020', 'confirmed', 'curation'),
      (13, 10, 21, 'owns', 100, 1, NULL, NULL, 'confirmed', 'curation'),
      (14, 2, 21, 'owns', NULL, 0, NULL, NULL, 'candidate', 'wikidata');
    UPDATE edge SET price_amount = 150000000, price_currency = 'EUR' WHERE id IN (2, 5);
    INSERT INTO source (edge_id, position, url, checked_on, establishes) VALUES
      (1, 1, ${article}, '["fact","controls","start_on"]'),
      (1, 2, 'https://example.org/report', '2026-12-02', '["share_pct"]'),
      (2, 1, ${article}, '["fact","controls","share_pct","start_on","price_amount"]'),
      (3, 1, ${article}, '["fact","controls"]'),
      (4, 1, ${article}, '["fact","controls"]'),
      (5, 1, ${article}, '["fact","controls","share_pct","start_on"]'),
      (6, 1, ${article}, '["fact","share_pct"]'),
      (7, 1, ${article}, '["fact","controls"]'),
      (8, 1, ${article}, '["fact","controls"]'),
      (9, 1, ${article}, '["fact","controls"]'),
      (11, 1, ${article}, '["fact"]'),
      (12, 1, ${article}, '["fact","controls","start_on","end_on"]'),
      (13, 1, ${article}, '["fact","controls","share_pct"]');
    INSERT INTO figure (id, entity_id, measure, period, amount, currency, status, origin) VALUES
      (1, 11, 'revenue', '2024', 320000000, 'EUR', 'confirmed', 'curation'),
      (2, 11, 'revenue', '2023', 300000000, 'EUR', 'confirmed', 'wikidata'),
      (3, 11, 'employees', '2024', 1200, NULL, 'confirmed', 'curation'),
      (4, 11, 'revenue', '2025', 340000000, 'EUR', 'candidate', 'wikidata'),
      (5, 11, 'net_income', '2024', -5000000, 'EUR', 'confirmed', 'curation');
    INSERT INTO source (figure_id, position, url, checked_on, establishes) VALUES
      (1, 1, 'https://example.org/rapport-2024', '2026-12-06', '["fact"]'),
      (2, 1, 'https://example.org/rapport-2023', '2026-12-06', '["fact"]'),
      (3, 1, 'https://example.org/rapport-2024', '2026-12-06', '["fact"]');
    INSERT INTO image (entity_id, kind, file, commons_url, license, author, retrieved_on) VALUES
      (11, 'logo', 'Q11-logo-0123456789ab.png', 'https://commons.wikimedia.org/wiki/File:A.svg',
       'Public domain', NULL, '2026-12-02'),
      (11, 'picture', 'Q11-picture-0123456789ab.jpg', 'https://commons.wikimedia.org/wiki/File:B.jpg',
       NULL, 'Inconnu', '2026-12-02'),
      (12, 'picture', 'Q12-picture-0123456789ab.jpg', 'https://commons.wikimedia.org/wiki/File:C.jpg',
       'CC BY-SA 4.0', 'Quelqu''un', '2026-12-02');
  `);
  return db;
}

/**
 * A `random` that repeats a fixed sequence, so a draw is the same every run.
 *
 * @param {number} [seed]
 * @returns {() => number}
 */
export function seededRandom(seed = 1) {
  let state = seed;
  return () => {
    // A linear congruential generator: enough to shuffle test data.
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}
