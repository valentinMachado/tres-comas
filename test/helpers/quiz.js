import { openDatabase } from "../../src/db/database.js";

/**
 * A database in memory with a small graph covering each case of the draw.
 * Not real facts: test data, whatever the labels look like.
 *
 * Fortunes: Q1 (a person), Q2 (a family), Q3, Q4, Q5 (foreign).
 * Askable: Q11 (Q1 through the holding Q10), Q12 (Q3), Q13 (Q4), Q14 (Q4,
 * Q5 holding a minority share), Q15 (Q2), Q18 (a relative of Q1), Q21 (Q1
 * through Q10, Q2 a candidate owner).
 * Not askable: Q10 (no category), Q16 (two controlling fortunes), Q17 (only
 * a candidate edge), Q19 (a holding that ended).
 *
 * @returns {import("node:sqlite").DatabaseSync}
 */
export function quizDatabase() {
  const db = openDatabase(":memory:");
  const source = "'https://example.org/article', '2026-12-01'";
  db.exec(`
    INSERT INTO entity (id, qid, kind, category, label, description) VALUES
      (1, 'Q1', 'person', NULL, 'Personne Un', NULL),
      (2, 'Q2', 'family', NULL, 'Famille Deux', NULL),
      (3, 'Q3', 'person', NULL, 'Personne Trois', NULL),
      (4, 'Q4', 'person', NULL, 'Personne Quatre', NULL),
      (5, 'Q5', 'person', NULL, 'Personne Cinq', NULL),
      (10, 'Q10', 'company', NULL, 'Holdingco', 'groupe de luxe'),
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
    INSERT INTO fortune (entity_id, label, is_foreign, source_url, checked_on) VALUES
      (1, 'Personne Un et sa famille', 0, 'https://example.org/ranking', '2026-11-01'),
      (2, 'Famille Deux', 0, 'https://example.org/ranking', '2026-11-01'),
      (3, 'Personne Trois', 0, 'https://example.org/ranking', '2026-11-01'),
      (4, 'Personne Quatre', 0, 'https://example.org/ranking', '2026-11-01'),
      (5, 'Personne Cinq', 1, 'https://example.org/ranking', '2026-11-01');
    INSERT INTO edge (from_id, to_id, kind, share_pct, controls, start_on, end_on,
                      status, origin, source_url, checked_on) VALUES
      (1, 10, 'owns', 48, 1, '1989', NULL, 'confirmed', 'curation', ${source}),
      (10, 11, 'owns', 100, 1, '2007', NULL, 'confirmed', 'curation', ${source}),
      (3, 12, 'owns', NULL, 1, NULL, NULL, 'confirmed', 'curation', ${source}),
      (4, 13, 'owns', 70, 1, NULL, NULL, 'confirmed', 'curation', ${source}),
      (4, 14, 'owns', 51, 1, '2010', NULL, 'confirmed', 'curation', ${source}),
      (5, 14, 'owns', 49, 0, NULL, NULL, 'confirmed', 'curation', ${source}),
      (2, 15, 'owns', NULL, 1, NULL, NULL, 'confirmed', 'curation', ${source}),
      (3, 16, 'owns', NULL, 1, NULL, NULL, 'confirmed', 'curation', ${source}),
      (4, 16, 'owns', NULL, 1, NULL, NULL, 'confirmed', 'curation', ${source}),
      (1, 17, 'owns', NULL, 1, NULL, NULL, 'candidate', 'wikidata', NULL, NULL),
      (1, 18, 'parent_of', NULL, 0, NULL, NULL, 'confirmed', 'curation', ${source}),
      (3, 19, 'owns', NULL, 1, '2001', '2020', 'confirmed', 'curation', ${source}),
      (10, 21, 'owns', 100, 1, NULL, NULL, 'confirmed', 'curation', ${source}),
      (2, 21, 'owns', NULL, 0, NULL, NULL, 'candidate', 'wikidata', NULL, NULL);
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
