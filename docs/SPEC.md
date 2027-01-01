# RentTent MVP spec

## Goal

Prove two things, city by city, starting with Bengaluru: tenants will book visits through RentTent, and owners will pay for a filled bed.

Pilot targets (estimates): 10–15 approved PGs, 30 visits, 8 or more move-ins.

## Users

| Role | Can do |
|---|---|
| Visitor | Search with filters or in their own words, and view approved PGs |
| Tenant | Everything above, plus save and compare PGs, get homes picked for them, write to owners, find roommates, join the hub, book visits, confirm move-in, review |
| Owner | Add PGs, upload licences and photos, set beds and prices, answer visit requests |
| Admin | Check licences, approve or reject PGs, suspend users, see pilot numbers |

## Main journeys

**Owner:** say where the home is, who can stay and how many beds → add their own details → the home is saved as a draft → add rooms, beds, prices and charges → upload licence and photos → submit → wait for admin → go live or fix the listed problems.

**Tenant:** search → filter → open a PG → see all-in price and checks → sign up → request a visit → owner confirms → visit → move in → review.

**Admin:** open review queue → check documents → approve, or reject with a reason → recheck when a licence expires.

## Screens

1. Home with search
2. Search results with filters
3. PG details
4. Sign up and log in
5. Tenant: my visits, saved PGs, compare, homes picked for you, roommates, the hub (people and events)
6. Owner: my PGs, add or edit PG, visit requests
7. Admin: review queue, PG review, reports, users, pilot numbers
8. Tenant and owner: messages, profile
9. How we use your details (draft until a lawyer has checked it)

## Data

- **User:** name, email, phone, password hash, role (TENANT, OWNER, ADMIN), suspended
- **Left user:** the name, email and phone of someone who deleted their account, and when. Kept for safety, for admins only. Their visits, messages, homes and papers are kept too, but hidden from the site
- **Property:** owner, name, description, address, city, locality, PIN code, kind (PG, hostel, 1–3 BHK flat, house), furnishing, nearby places, gender type (MEN, WOMEN, COLIVING), food (NONE, VEG, BOTH), amenities, house rules, notice period, beds the owner said when registering (a reminder only), status, rejection reason
- **Room type:** property, sharing (1, 2, 3, 4), AC, attached bathroom, monthly rent in paise, deposit in paise, total beds, available beds
- **Charge:** property, name, amount in paise, compulsory, how often
- **Photo:** property, file, date taken, taken by (OWNER or RENTTENT)
- **Licence:** property, type (TRADE, FSSAI, FIRE), number, file, expiry date, check status, checked by, checked at
- **Visit:** tenant, property, room type, date and time, status, notes
- **Move-in:** visit, bed type, date, confirmed by tenant, confirmed by owner, moved out at, success fee in paise, fee paid
- **Opening:** room type, the day a taken bed should be free, and the move-in it belongs to if it came from a notice
- **Review:** move-in, ratings (cleanliness, food, safety, owner, value, facilities, repairs, location, deposit return), text, status
- **Chat:** the two people, the home it is about, messages, who has read what, who closed it
- **Roommate:** tenant, on or off, gender, who may see them, city, areas, budget, moving date, food, smoking, hours, a few words, and company, college and hometown if they chose to use them
- **Match:** the pair, who asked, and yes or no
- **Hub details:** tenant, on or off, gender, who may see them, city and area they live in and when they said so, and company, area they work in, college and home state if they gave them
- **Hub link:** the pair, who asked, and whether they are friends
- **Hub event:** host, kind, title, text, city, area, exact place, time, places, who may see it, and the guests with yes or no
- **Wish:** tenant, what they said they want, the filters read from it, and what couldn't be filtered
- **Alert:** a tenant waiting for a bed at a full home. Used once, then removed
- **Not for me:** a tenant and a home that shouldn't be picked for them
- **Report:** what it is about, who sent it, reason, when it was dealt with
- **Audit log:** who, what, which record, when

## Statuses

- **Property:** DRAFT → SUBMITTED → APPROVED or REJECTED. An admin can set SUSPENDED. If the owner changes the name, address, food, licence, rent or a compulsory charge of an approved PG, it returns to SUBMITTED.
- **Visit:** REQUESTED → CONFIRMED or DECLINED → COMPLETED, NO_SHOW or CANCELLED.

## Rules

- On screen and in emails, say "home", never "PG". This spec and the code use PG for the same thing.
- All-in monthly price = rent + all compulsory monthly charges.
- One-time compulsory charges appear separately, next to the deposit.
- Cities and their localities are a fixed list in `cities.ts`. A PG's locality and PIN code must belong to its city.
- A tenant can have at most 5 open visit requests.
- Phone numbers are shared only once a visit is CONFIRMED.
- A move-in counts only when both tenant and owner confirm it. The available bed count then drops by one.
- After a move-in, either side can record the move-out, once. The bed is free again straight away and the other side gets an email.
- Either side can give notice with a leaving date, and owners can add a date for any taken bed. The calendar counts that bed as free from that day. It isn't free now, and a date that passes shows nothing until someone says the person left.
- A home with no free bed can still be visited if a bed is expected.
- Rent is for one bed in every kind of place, flats and houses included.
- Signed-in people can report a home or a review once. Only admins read reports.
- A tenant and an owner can write to each other once a visit is asked for. Phone numbers and emails are refused until the visit is confirmed. A declined or cancelled visit ends the chat, and either person can close it.
- An email says that a message is waiting, never what it says. Admins can read a chat's last 20 messages only when one of the two reports it.
- Roommate matching is for tenants who are 18 or older, and is off until they turn it on. Only people who are on can see each other. They can hide or delete it at any time.
- People see a first name, areas (never an exact location), budget, habits and reasons. Someone's company, college or hometown is shown only to people who share their own. RentTent doesn't check them, and says so.
- Two tenants can write to each other only after both say yes. After a no, neither sees the other again.
- Friends join through an invite link. We don't read anyone's contacts or social media.
- The hub is for tenants who are 18 or older. It works only after they agree to share their area and give their company or college, and each person decides for themselves. They can hide or leave at any time, and leaving deletes their details.
- The hub can use the phone's location only when the person taps the button and the phone allows it. The phone works out the area by itself. The position is never sent, stored or shown, and nobody is followed: an area changes only when its owner changes it.
- The hub shows someone only to people who share their company, college or home state, or who are friends. The rules on first names, "only the same" and details shared both ways are the same as for roommates. A no counts in both places. We don't check what people say about themselves, and say so.
- The area map is our own drawing. No map company is used.
- Anyone in the hub can host up to 3 events at a time. The host says yes or no to each guest, and only then does the guest see the exact place. RentTent takes no money for events. Guests are told when an event is cancelled.
- People can report an event or a person. An admin can remove an event. Suspending someone ends their events.
- Anyone can say what they want in their own words. Code built into the site reads it on our own server and turns it into the ordinary filters below, which the person can see and change. It says so when it can't read anything useful.
- What people type, and their details, are never sent to an outside AI service. The site doesn't call this AI on screen.
- Reading someone's words only sets filters. It never writes or changes facts about a home.
- Six built-in agents live in `apps/api/src/agents`. Each has one job and works by itself, alongside the others:
  - **Reader:** turns a person's own words into filters, and names what can't be filtered.
  - **Suggester:** studies the homes on the site and suggests filters. With few results it says what to give up and how many homes that brings. With many it says what to add, from what the homes have in common, how often homes are saved or visited (totals only, never who), and the tenant's own saved and visited homes. It never suggests giving up who can stay.
  - **Picker:** chooses homes for each tenant and says what fits and what doesn't.
  - **Bed watcher:** emails the tenants waiting for a home the moment a bed there is free. Full homes leave the free-bed list by themselves.
  - **Connector:** compares what people in the hub chose to share, suggests who to meet and why, and shows which areas people like them live in.
  - **Privacy guard:** refuses phone numbers and emails in messages, visit notes, listings, reviews and events, and takes them out of what people ask for.
- They are fixed rules and counts over our own data, not a language model, so they don't chat and don't learn by themselves.
- A pick must meet at least half of what was asked and cost at most half as much again. "Not for me" hides a home from picks, not from search, and can be undone.
- Reviews don't show the tenant's name. AI companies' readers that say who they are get refused, and search engines are asked to leave everyone's own pages alone.
- A tenant can keep what they asked for, and homes that suit it are picked for them, best fit first. Each pick says what fits and what doesn't, taken only from the listing. Picks change by themselves as beds fill and free up. The tenant can change or delete what they saved at any time.
- Changing a password logs out the person's other devices.
- Owners can also mark one bed filled or vacated for people who came or left outside RentTent. This does not send the PG back for review.
- Open pages show bed and visit changes within about a second, without a refresh.
- The success fee is recorded in the admin panel and collected outside the app for now.
- A PG is hidden automatically when its trade licence expires.
- Photos show the date taken and who took them.
- An open visit request is one that is waiting or confirmed and still in the future. Visits are between 8 am and 8 pm, up to 30 days ahead.
- Suspending a PG or a person cancels their upcoming visits.
- Reviews appear straight away. An admin can hide one.
- Emails go out through Resend on a live site. On your own computer they are only shown at /emails.
- Pilot numbers count demo PGs separately. Demo data can only be added to a database on your own computer.

## Search filters

City, locality, words (name, address, PIN code, nearby places), lowest and highest all-in price, sharing, gender type, food, AC, facilities, kind of place, furniture, available now, and free by a date.

## Pilot numbers for admin

Approved PGs, visits requested, confirmed and completed, move-ins, fees due and fees paid.

## Open decisions for the founder

- Success fee amount
- Exact licence checklist (confirm with the city corporation or a lawyer). For now: name, address, number and expiry match, and the document is readable
- Privacy policy and terms (needs a lawyer before public launch)
- Final brand name: the old code says "Eazypg", the blueprint says "RentTent"
