# RentTent

Find a PG near Manyata Tech Park, Bengaluru, with its trade licence checked and one all-in monthly price, then book a free visit.

What it should do is in [docs/SPEC.md](docs/SPEC.md). Rules for working on it are in [CLAUDE.md](CLAUDE.md).

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.12 or newer. The database installs and starts by itself.

1. `npm install`
2. `npm run setup` (once: creates the database)
3. `npm run dev`
4. Open http://localhost:5173

`npm run setup` prints the demo logins. Emails that would be sent are listed at http://localhost:5173/emails.
To make your own admin, stop the site with Ctrl+C and run `npm run create-admin`.

## Checks

`npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run e2e` for the full journeys in a browser (run `npx playwright install chromium` once first).

## Hosting

Build with `npm run build`, run `npm run migrate`, then `npm start -w @renttent/api` with `NODE_ENV=production`, `WEB_DIST=../web/dist` and the settings in `apps/api/.env.example`. One server runs the site and the API. `STORAGE_DIR` must be on a disk that survives restarts and is backed up.

Demo photos in `apps/api/demo-photos` are from Unsplash.
