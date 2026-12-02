# Les sources du ruissellement

It trickles down, they say. This quiz traces the trickle back to its source:
guess which French billionaire owns this newspaper, this brand, this football
club or this château.

The tone is satire; the facts are not. Every ownership shown carries its source
and the date it was last checked.

## Run it

Node 24 or later.

```bash
npm install
npm start        # http://localhost:3000/ (PORT to change it)
npm test

npm run crawl    # fills data/ruissellement.sqlite from Wikidata and curation/
npm run review   # confirms or rejects what the crawl suggested
```

## Status

The server with a placeholder page, the database, and the crawl that fills it
from Wikidata and the hand-kept files of [curation/](curation/README.md). The
game comes next. How the code is laid out: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
