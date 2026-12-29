# RentTent

Find a PG near Manyata Tech Park, Bengaluru, with its trade licence checked and one all-in monthly price, then book a free visit.

What it should do is in [docs/SPEC.md](docs/SPEC.md). Rules for working on it are in [CLAUDE.md](CLAUDE.md).

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer. The database installs and starts by itself.

1. `npm install`
2. `npm run setup` (once: creates the database)
3. `npm run dev`
4. Open http://localhost:5173

## Checks

`npm run lint`, `npm run typecheck`, `npm test`, `npm run build`
