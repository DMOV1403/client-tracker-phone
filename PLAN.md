# Client Tracker for iPhone, v2 plan

A private, offline iPhone Home Screen app for one independent travel agent.
All data stays on the phone. No server, no account, no network calls.

## What changed from v1, and why
v1 tracked clients with one booking number, one destination, notes and tasks.
Real advisor tools (Travefy, TravelJoy, Tern) are built around trips with dates and
money deadlines, and a home screen showing what is coming up. v2 does that.

## Data
**Client**: name, phone, email, birthday, passport expiry, ID-card expiry,
preferences (seat, diet, accessibility, favourite hotels), private notes,
companions (links to other clients), archived flag.

**Trip** (belongs to a lead client, plus other travellers):
- destination, start and end date
- status: Inquiry, Quote sent, Booked, Done, Lost ("Travelling" is shown from the dates)
- bookings: type (flight, hotel, package, cruise, car, insurance, other), supplier, confirmation number
- money: total price, deposit (Anzahlung: amount, due date, paid), balance
  (Restzahlung: due date defaults to start minus 30 days, paid), Sicherungsschein received,
  insurance offered / taken / declined, commission expected and received
- notes and questions
- tasks: text, optional due date, done

## Screens (bottom tab bar)
1. **Today**: one list of what needs attention, grouped Overdue, Today, Next 14 days,
   plus "Travelling now". Items come from the data:
   payments due, tasks due, departures, passport/ID expiring before 6 months after a trip ends,
   birthdays, quote follow-up (quote sent 3+ days ago), welcome-home (trip ended 1-14 days ago).
   Each item opens its trip or client; dated reminders can be marked done.
2. **Trips**: upcoming first, filter by status, search (destination, client, confirmation number).
3. **Clients**: A-Z list with search; client page shows contact (tap to call or email),
   documents, preferences, companions, their trips.
4. **More**: backup (share sheet export, import with merge), add payment dates and
   departures to the iPhone Calendar (.ics file), storage status, delete all.

## Platform decisions (from research)
- Installed Home Screen apps are not hit by Safari's 7-day data deletion; still ask
  `navigator.storage.persist()` and nudge a backup every 30 days.
- No local notifications exist without a server, so reminders live in Today,
  the app badge shows the count while the app is open, and the .ics export puts
  payment dates into the Calendar, which does notify.
- Service worker: precache every built file (list generated at build), network-first
  for the page, "Update ready" banner instead of silent reloads.
- Native feel: system font, large titles, inset grouped lists, translucent tab bar,
  sheets with native `<dialog>`, switches for paid / received, visible back buttons,
  16px inputs, safe areas, no `100vh`, no fixed footers next to inputs.
- Preact for rendering (auto-escapes all text; small), no other runtime dependency.

## Checks
- Unit tests for reminders, dates, money, backup round-trip and v1 import (property tests).
- End-to-end runs in WebKit (Safari's engine) at iPhone size: every flow, reload, offline.
- A separate reviewer pass before publishing.
