# Tres Comas

It trickles down, they say. This site traces the trickle back to its source:
a map of what France's billionaires own, newspapers, brands, football clubs
and châteaux, link by link.

The tone is satire; the facts are not. Every ownership shown carries its sources,
each with the date it was last checked, and each value the source that
states it.

## Run it

Node 24 or later.

```bash
npm install
npm start        # http://localhost:3000/ (PORT to change it)
npm run demo     # the same page over the tests' made-up data, no crawl needed
npm test

npm run crawl    # fills data/tres-comas.sqlite from Wikidata and curation/
npm run review   # confirms or rejects what the crawl suggested (--fortune <ref>, --json)
npm run pack     # data/ + images into one archive for the VM (docs/ARCHITECTURE.md § Deployment)
```

## Status

The home page is the map: every fortune and everything the database shows
of them, laid out as the poster of the Monde diplomatique and Acrimed (`npm run layout`), every node and link a click away from
its sources. The game with four choices is set aside until its redesign
(its code stays). Behind them, the server and its API, the database, and
the crawl that fills it from Wikidata and the hand-kept files of
[curation/](curation/README.md). How the code is laid out:
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Deploy

On the VM, `./deploy.sh` (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#deployment)): the database is built locally, packed with `npm run pack`, sent with scp, and the server only reads it.
