# RentTent

Find a PG in cities across India, with its trade licence checked and one all-in monthly price, then book a free visit.

People can also say what they want in their own words, and tenants can have homes picked for them. The site reads this itself, on its own server. It uses no outside AI service, so there is no key to set up and nothing extra to pay, and what people type is never sent to one.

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

## Going live on Render

`render.yaml` describes the website, the database and the disk for photos and licences. Render charges for these, about $14 a month at the time of writing.

1. In [Resend](https://resend.com), add your domain, then copy the DNS records it shows to where you bought the domain. Leave click and open tracking off, so password reset links stay private. Create an API key that can only send.
2. In [Render](https://dashboard.render.com), choose **New > Blueprint** and pick this repository.
3. Fill in `RESEND_API_KEY`, and `EMAIL_FROM` as `RentTent <hello@your-domain>`. To add emails later, leave both empty.
4. When the site is up, open the service's **Shell** and run `npm run create-admin -w @renttent/api`.
5. After adding your own domain in Render, set `WEB_ORIGIN` to it, for example `https://www.your-domain`.

Render makes daily copies of the disk and keeps recovery points for the database. Try restoring one before you rely on it.

On another host, run `npm ci && npm run build`, then `npm run migrate`, then `npm start -w @renttent/api` with `NODE_ENV=production`, `WEB_DIST=../web/dist` and the settings in `apps/api/.env.example`. `STORAGE_DIR` must be on a disk that survives restarts.

Demo photos in `apps/api/demo-photos` are from Unsplash.
