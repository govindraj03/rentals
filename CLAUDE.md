# RentTent

RentTent helps people across India find a PG (paying guest room) they can trust. Tenants see licence-checked PGs with real photos and one all-in monthly price, then book a free visit. Owners pay only when a bed is filled.

Full product spec: `docs/SPEC.md`. Read it before planning any feature. If a request conflicts with the spec, stop and ask.

## About the person you are working with

The founder is not an experienced developer.

- Explain decisions in plain language. Avoid jargon, or define it in a few words.
- Before a feature, give a short plan and wait for a yes.
- When you need them to do something (create an account, set a key), give numbered steps.
- After each feature, say how to check it in the browser, click by click.
- Say plainly when something is unfinished, faked or untested.

## Stack

- `apps/web`: React, Vite, TypeScript, Tailwind, React Router
- `apps/api`: NestJS, TypeScript, REST
- Database: PostgreSQL with Prisma
- npm workspaces, one repo
- Tests: Vitest (web), Jest (api), Playwright for the main user journeys

Do not add Redis, microservices, GraphQL or another framework unless the founder agrees.

## Domain rules (never break these)

1. A property is public only when its status is `APPROVED`. Enforce this in the API, not just the screen.
2. Only an admin can approve. Approval requires a recorded trade-licence check, plus an FSSAI check if food is served.
3. Rent is monthly, per bed, in Indian rupees. Store money as whole paise (integer). Never use nightly prices or USD.
4. Always show the all-in monthly price. Every compulsory charge must be listed.
5. Availability is counted per bed. One tenant taking a bed must not block the whole property.
6. Never ask a tenant for money before a visit.
7. Only someone with a confirmed move-in can review a property.
8. Never invent reviews, ratings, listings, counts or testimonials on a live page. Demo data belongs in the seed script and is labelled as demo.
9. An owner's phone number and a tenant's phone number are shared only after a visit is confirmed.
10. No outside AI. Search in the person's own words and picks are read by the built-in agents in `apps/api/src/agents`, on our own server. Never send what people type, or any of their details, to an AI service, and never add a key or package for one.
11. Reading someone's words only sets ordinary search filters. It never writes or changes facts about a home, and every reason shown for a pick comes from the listing.

12. People's details are private. Only the admin sees everything. An owner sees a tenant's contact details only once a visit is confirmed, and visitors never see who saved, visited or reviewed a home. Roommates and the hub show a tenant to other tenants only after that tenant agrees, and never show an exact position.
13. Anyone except an admin can delete their account (`apps/api/src/auth/leaving.ts`). Everyone else then sees "Deleted account". Who they were is kept in `LeftUser` for safety, and only an admin may read it. The screen says so before they confirm. Never show a left person's details to anyone else.
14. `/privacy` tells people what we collect, who sees it and what we keep. When that changes in the code, change the page too.

## Security rules

- Every API route checks who the user is and whether they own the record. Default to denied.
- Admin accounts are created by script, never through public sign-up. Never accept `role` from the sign-up request.
- Hash passwords with argon2. Keep sessions in httpOnly, secure cookies, not localStorage.
- Validate all input on the server. Rate-limit login, sign-up and visit requests.
- Licence documents are private: visible only to admins and that owner, through short-lived links.
- Never commit secrets. Keep `.env` in `.gitignore` and keep `.env.example` current.
- Never log passwords, tokens, phone numbers or documents.

## How to work

- One feature per branch. Small commits with clear messages.
- Write tests for permissions and business rules along with the feature.
- Before saying "done": run lint, type check, tests and build, then report the real results.
- Never delete or weaken a test to make it pass.
- Ask before deleting data, changing an existing migration, or adding a paid service.
- Do not create extra guide or summary `.md` files. Update `README.md` or `docs/SPEC.md`.

## Design

- Mobile first (360px wide), then desktop. Most users are on phones with slow data.
- Clean and calm: strong photos, clear prices, little animation.
- Do not copy Airbnb: no Airbnb names, pink `#FF385C`, or cloned layouts.
- Accessible: labelled inputs, visible focus, readable contrast.
- Every screen needs loading, empty and error states.

## Not in this version

Online payments, deposits, credits, street maps, live location, and anything that uses an outside AI service. Do not build or stub these until the founder says yes. (Chat, roommate matching, search in the person's own words, picks and the hub were added in December 2026 at the founder's request.)
