# Les sources du ruissellement

It trickles down, they say. This quiz traces the trickle back to its source:
guess which French billionaire owns this newspaper, this brand, this football
club or this château.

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

npm run crawl    # fills data/ruissellement.sqlite from Wikidata and curation/
npm run review   # confirms or rejects what the crawl suggested (--fortune <ref>, --json)
npm run pack     # data/ + images into one archive for the VM (docs/ARCHITECTURE.md § Deployment)
```

## Status

The game with four choices (its rules screen, ten questions against the
clock, each answer with its sourced chain of ownership), the server and its
API, the database, and the crawl that fills it from Wikidata and the
hand-kept files of [curation/](curation/README.md). « Les coulisses », the
data as a mindmap: the fortunes as a constellation, each unfolding into what
it holds, every link with its source. How the code is laid out:
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Deploy

On the VM, `./deploy.sh` (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#deployment)): the database is built locally, packed with `npm run pack`, sent with scp, and the server only reads it.
