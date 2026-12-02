import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_THUMB_BYTES,
  THUMB_WIDTH,
  createCommons,
  plainText,
} from "../../src/crawl/commons.js";
import { createHttp } from "../../src/crawl/http.js";

/** A fetch answering from a list of responses, recording each request. */
function scriptedFetch(responses) {
  const requests = [];
  const fetch = async (url) => {
    requests.push(new URL(url));
    const { status = 200, body = {}, bytes, headers = {} } = responses.shift();
    return {
      status,
      ok: status >= 200 && status < 300,
      headers: new Headers(headers),
      json: async () => body,
      arrayBuffer: async () => (bytes ?? new Uint8Array()).buffer,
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
  return createCommons({ http });
}

test("image info is asked for all files at once and keyed by the name asked", async () => {
  const { fetch, requests } = scriptedFetch([
    {
      body: {
        query: {
          normalized: [{ from: "File:le logo.svg", to: "File:Le logo.svg" }],
          redirects: [{ from: "File:Ancien.jpg", to: "File:Nouveau.jpg" }],
          pages: [
            {
              title: "File:Le logo.svg",
              imageinfo: [
                {
                  thumburl:
                    "https://upload.wikimedia.org/thumb/Le_logo.svg.png",
                  descriptionurl:
                    "https://commons.wikimedia.org/wiki/File:Le_logo.svg",
                  timestamp: "2019-05-01T10:00:00Z",
                  extmetadata: {
                    LicenseShortName: { value: "Public domain" },
                    Artist: {
                      value:
                        '<a href="//commons.wikimedia.org/wiki/User:X">Jean &amp; Marie</a>',
                    },
                  },
                },
              ],
            },
            {
              title: "File:Nouveau.jpg",
              imageinfo: [
                {
                  thumburl: "https://upload.wikimedia.org/thumb/Nouveau.jpg",
                  descriptionurl:
                    "https://commons.wikimedia.org/wiki/File:Nouveau.jpg",
                  extmetadata: {},
                },
              ],
            },
            { title: "File:Absent.png", missing: true },
          ],
        },
      },
    },
  ]);
  const infos = await client(fetch).imageInfo([
    "le logo.svg",
    "Ancien.jpg",
    "Absent.png",
  ]);
  assert.deepEqual([...infos.keys()], ["le logo.svg", "Ancien.jpg"]);
  assert.deepEqual(infos.get("le logo.svg"), {
    commons_url: "https://commons.wikimedia.org/wiki/File:Le_logo.svg",
    thumb_url: "https://upload.wikimedia.org/thumb/Le_logo.svg.png",
    uploaded_at: "2019-05-01T10:00:00Z",
    license: "Public domain",
    author: "Jean & Marie",
  });
  assert.equal(infos.get("Ancien.jpg").license, null, "no licence, null");

  const [url] = requests;
  assert.equal(
    url.searchParams.get("titles"),
    "File:le logo.svg|File:Ancien.jpg|File:Absent.png",
  );
  assert.equal(url.searchParams.get("iiurlwidth"), String(THUMB_WIDTH));
  assert.equal(url.searchParams.get("maxlag"), "5");
});

test("more than fifty files at once are refused, none asks nothing", async () => {
  const files = Array.from({ length: 51 }, (_, i) => `F${i}.png`);
  const { fetch, requests } = scriptedFetch([]);
  await assert.rejects(client(fetch).imageInfo(files), /at most 50/);
  assert.equal((await client(fetch).imageInfo([])).size, 0);
  assert.equal(requests.length, 0);
});

test("a thumbnail comes from Commons' upload hosts only, and not too large", async () => {
  const bytes = new Uint8Array([1, 2, 3]);
  const { fetch, requests } = scriptedFetch([
    { bytes },
    { bytes },
    { headers: { "content-length": String(MAX_THUMB_BYTES + 1) } },
  ]);
  const commons = client(fetch);
  assert.deepEqual(
    await commons.thumbnail("https://upload.wikimedia.org/a/b.png"),
    bytes,
  );
  assert.deepEqual(
    await commons.thumbnail(
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c9/B.jpg/500px-B.jpg?utm_source=commons.wikimedia.org",
    ),
    bytes,
    "the thumbnail host Commons now answers with",
  );
  await assert.rejects(
    commons.thumbnail("https://upload.wikimedia.org/a/big.png"),
    /over/,
  );
  await assert.rejects(
    commons.thumbnail("https://example.org/a/b.png"),
    /not a Commons upload/,
  );
  await assert.rejects(
    commons.thumbnail("http://upload.wikimedia.org/a/b.png"),
    /not a Commons upload/,
  );
  assert.equal(requests.length, 3, "a refused host is never asked");
});

test("Commons' HTML metadata becomes plain text", () => {
  assert.equal(
    plainText(
      '<span lang="fr">Agence&nbsp;<b>X</b></span>\n &#233;t&#xE9; &lt;3',
    ),
    "Agence X été <3",
  );
  assert.equal(plainText(undefined), "");
  assert.equal(plainText("&unknown; &#0;"), "&unknown;");
});
