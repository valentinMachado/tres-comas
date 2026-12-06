import { test } from "node:test";
import assert from "node:assert/strict";
import { originOf, pageOf } from "../../src/server/page.js";

const html = `<title>Tres Comas</title>
<meta
  name="description"
  content="site"
/>
<meta property="og:title" content="Tres Comas" />
<meta property="og:description" content="site" />
<meta property="og:url" content="/" />
<meta property="og:image" content="/og.png" />`;

const preview = {
  heading: 'Qui possède « Le <Monde> » & "Cie" ?',
  title: "Qui possède Le Monde ? · Tres Comas",
  description: "Le Monde, sur la carte de X",
};

test("the page carries the preview's words, escaped, and absolute URLs", () => {
  const page = pageOf(html, preview, {
    origin: "https://site.example",
    path: "/e/Q12461",
  });
  assert.ok(
    page.includes("<title>Qui possède Le Monde ? · Tres Comas</title>"),
  );
  assert.ok(
    page.includes(
      'property="og:title" content="Qui possède « Le &lt;Monde&gt; » &amp; &quot;Cie&quot; ?"',
    ),
  );
  assert.match(
    page,
    /name="description"\s+content="Le Monde, sur la carte de X"/,
  );
  assert.ok(page.includes('content="https://site.example/e/Q12461"'));
  assert.ok(page.includes('content="https://site.example/og.png"'));
});

test("a page lacking a preview tag is refused, never sent half-filled", () => {
  assert.throws(
    () =>
      pageOf(html.replace(/<meta property="og:url"[^>]*>/, ""), preview, {
        origin: "http://localhost",
        path: "/",
      }),
    /og:url/,
  );
});

test("the origin is the host asked, with the scheme nginx forwards", () => {
  const req = (headers) => /** @type {any} */ ({ headers });
  assert.equal(originOf(req({ host: "a.example" })), "http://a.example");
  assert.equal(
    originOf(req({ host: "a.example", "x-forwarded-proto": "https, http" })),
    "https://a.example",
  );
  assert.equal(
    originOf(req({ host: "a.example", "x-forwarded-proto": "gopher" })),
    "http://a.example",
  );
});
