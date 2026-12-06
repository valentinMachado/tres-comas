import { test } from "node:test";
import assert from "node:assert/strict";
import { createHttp } from "../../src/crawl/http.js";
import {
  TITLES_PER_REQUEST,
  createWikipedia,
} from "../../src/crawl/wikipedia.js";

/** A fetch answering from a list of responses, recording each request. */
function scriptedFetch(responses) {
  const requests = [];
  const fetch = async (url) => {
    requests.push(new URL(url));
    const { status = 200, body = {} } = responses.shift();
    return {
      status,
      ok: status >= 200 && status < 300,
      headers: new Headers(),
      json: async () => body,
    };
  };
  return { fetch, requests };
}

function client(fetch) {
  const http = createHttp({
    userAgent: "test-agent/1",
    fetch,
    sleep: async () => {},
  });
  return createWikipedia({ http });
}

test("an article's free image is kept only when it is on Commons", async () => {
  const { fetch, requests } = scriptedFetch([
    {
      body: {
        query: {
          normalized: [{ from: "le Journal", to: "Le Journal" }],
          redirects: [{ from: "Vieux Titre", to: "La Revue" }],
          pages: [
            { title: "Le Journal", pageimage: "Logo_du_Journal.svg" },
            { title: "La Revue", pageimage: "Revue_locale.png" },
            { title: "Sans Image" },
          ],
        },
      },
    },
    {
      body: {
        query: {
          normalized: [
            {
              from: "File:Logo du Journal.svg",
              to: "Fichier:Logo du Journal.svg",
            },
            { from: "File:Revue locale.png", to: "Fichier:Revue locale.png" },
          ],
          pages: [
            {
              title: "Fichier:Logo du Journal.svg",
              missing: true,
              known: true,
              imagerepository: "shared",
            },
            {
              title: "Fichier:Revue locale.png",
              pageid: 12,
              imagerepository: "local",
            },
          ],
        },
      },
    },
  ]);
  const images = await client(fetch).pageImages([
    "le Journal",
    "Vieux Titre",
    "Sans Image",
  ]);
  assert.deepEqual(
    [...images],
    [["le Journal", "Logo du Journal.svg"]],
    "keyed by the title asked, named as Wikidata names a file",
  );

  const [articles, files] = requests;
  assert.equal(articles.hostname, "fr.wikipedia.org");
  assert.equal(articles.searchParams.get("prop"), "pageimages");
  assert.equal(
    articles.searchParams.get("pilicense"),
    "free",
    "a logo kept under fair use is never asked",
  );
  assert.equal(
    articles.searchParams.get("titles"),
    "le Journal|Vieux Titre|Sans Image",
  );
  assert.equal(articles.searchParams.get("maxlag"), "5");
  assert.equal(files.searchParams.get("prop"), "imageinfo");
  assert.equal(
    files.searchParams.get("titles"),
    "File:Logo du Journal.svg|File:Revue locale.png",
  );
});

test("no article with an image asks nothing more", async () => {
  const { fetch, requests } = scriptedFetch([
    { body: { query: { pages: [{ title: "Sans Image" }] } } },
  ]);
  const images = await client(fetch).pageImages(["Sans Image"]);
  assert.equal(images.size, 0);
  assert.equal(requests.length, 1);
  assert.equal((await client(fetch).pageImages([])).size, 0);
  assert.equal(requests.length, 1, "no title, no request");
});

test("more titles than a query takes are refused", async () => {
  const titles = Array.from({ length: TITLES_PER_REQUEST + 1 }, String);
  await assert.rejects(client(async () => {}).pageImages(titles), /at most 50/);
});
