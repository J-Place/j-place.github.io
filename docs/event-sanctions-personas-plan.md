# Plan: test swimmers on the Event Sanctions pages

Status: **planned, not started** (written 2026-12-28). The test swimmers are in place ([test-swimmers.md](test-swimmers.md)), including the non-member event director `L4B99`, but Event Central doesn't read them yet. This plan is for when those pages are next worked on.

## Where things stand

- **The visitor is chosen** by `?swimmerid=` (`src/js/persona.js`, which sets `window.usmsPersona`). `L4B99` is a logged-in non-member with `"eventDirector": true` on its record. On every page that already reads the visitor (nav, Join, Swim Tools, Training Tools, Fitness Log) it behaves like any other non-member.
- **The Event Dashboard ignores the visitor.** `src/pages/events/event-central/event-dashboard/index.njk` has seven event cards written into its HTML: four under "Manage My Upcoming Events" (one per status: View Event, Pending Approval, Edits Needed, Incomplete) and three under "View My Recent Past or Canceled Events". Every visitor sees the same seven, logged out included.
- **Event Add and Event Edit** (`event-add.njk`, `event-edit.njk`) run production's own sanctions bundle (`/vendor/js/www.usms.org-sanctions.min.js`) against fixed markup. Neither checks who's visiting. Event Edit's contact section asks "I'm the event director" or "Someone else is the event director".
- **The `eventDirector` flag on a record is a stand-in.** Production has no such member field: who directs an event is on the event.

## How production decides

From a read-only review of the Sitecore code (2026-12-28):

- An event has a director and may have a pending director, each held as a SwimmerId. A logged-in user sees and edits the events whose director or pending director is their SwimmerId (`SanctionsController:234-253`).
- A non-member event director has an "L…" SwimmerId, as non-member club contacts do. The report inferred this for event directors; it read it directly for club contacts (`ClubContactRepository:72-94`).
- Event director is independent of membership: a current member can direct events too.
- Not settled by the code: whether an expired or lapsed member keeps director access, and what "event admin" (named on the dashboard: "events you are the event director or event admin for") is in the data.

## The plan

### 1. Events data with directors (the club pattern)

Add `src/_data/eventCentralEvents.json`, one record per dashboard event, mirroring how `clubsLocal.json` ties clubs to their admins:

```json
{
  "events": [
    {
      "id": "144-R002",
      "title": "The 2023 Villages Senior Games",
      "dates": "Apr 19-20, 2023",
      "type": "Recognized",
      "status": "approved",
      "past": false,
      "directorSwimmerId": "L4B99",
      "pendingDirectorSwimmerId": null,
      "adminSwimmerIds": []
    }
  ]
}
```

- `status`: `approved` (View Event), `pending` (Pending Approval), `editsNeeded` (Edits Needed), `incomplete` (Incomplete), `canceled`. These are the four card states the page already has, plus canceled for the past list.
- Move the seven hard-coded cards into it, keeping their titles, dates and ids, so the page looks the same for the default visitor.
- Directors to start with:
  - `L4B99` (non-member event director): three upcoming events (one approved, one pending, one with edits needed) and one past event.
  - `KT2JH` (member, the dashboard's default visitor): the other upcoming event (incomplete) and two past events. That shows a member who directs events, and keeps today's look for the default visitor if `KT2JH` sees all seven (see open question 1).
  - Exercise `pendingDirectorSwimmerId` on one event, e.g. `GAT0R` pending on one of `L4B99`'s events.
- Drop `"eventDirector": true` from `L4B99`'s record once the dashboard derives director status from this file. `scripts/test-swimmers.js` then reads the Event director column from the events (as it reads Club admin from the clubs), with the events listed.

### 2. Event Dashboard reads the visitor

New `src/js/event-dashboard.js`, the same shape as `src/js/club-dashboard.js`:

1. Read the events from a JSON island (`<script type="application/json" id="event-central-data">`) and the visitor from `window.usmsPersona.id`.
2. Keep the events where `directorSwimmerId`, `pendingDirectorSwimmerId` or `adminSwimmerIds` matches.
3. Render the cards into the two lists (upcoming, past or canceled), with the existing card markup and status classes (`pending-approval`, `edits-needed`, …). Render in the template too (Nunjucks, for the page's default swimmer), so the page works without JavaScript and screenshots don't wait on it.
4. States to handle:
   - **Logged out** (`?swimmerid=null`): production sends them to log in. Show the log-in prompt in place of the lists.
   - **Logged in, no events** (e.g. `9EEH3`): the existing "If you do not see your event on your dashboard, please reach out to events@usmastersswimming.org" message, with both lists empty.
   - **Director** (`L4B99`, `KT2JH`): their events.
5. Support `?event=<id>` as a single-event override for testing, like Club Central's `?club=`.

### 3. Event Edit checks the director

- Link each card to `event-edit.html?event=<id>`.
- On Event Edit, read `?event=` and the visitor. When the visitor isn't the event's director, pending director or an admin, show a "You can't edit this event" message in place of the form (production's behavior to confirm, open question 3).
- Preselect "I'm the event director" when the visitor is the event's director, and fill the director contact from their record (name, email, phone), including the non-member `L4B99`.
- Leave the sanctions bundle itself alone: it's production's code. Only the page's own markup and a small script around it change.

### 4. Event Add

- Logged out: log-in prompt.
- Logged in (member or not): the form, with "I'm the event director" filling the contact from the visitor's record. The report found that production lets non-members create events.

### 5. Tests and docs

- Visual tests (`tests/usms-visual-regression-screenshots/pages.js`): the Event Dashboard as `?swimmerid=L4B99`, `?swimmerid=null` and `?swimmerid=9EEH3` (no events), and Event Edit as its director. Add the same pages to the production monitor's list where they aren't auth-gated (`tests/production-monitor/checks.js`).
- The existing `event-edit--validation` state (`states.js`) runs without a visitor: give it `?swimmerid=L4B99&event=<id>` so it stays on the form once the page checks the director.
- `docs/test-swimmers.md`: list which events each director has, and rerun `npm run personas:sheet`.
- `CLAUDE.md`: a paragraph on event director association, beside the club admin one.

## Open questions

1. **The default visitor.** Today everyone sees all seven events. Should `KT2JH` (most pages' default) direct all seven, so the page looks unchanged by default, or only some, so the default shows a realistic mix?
2. **Event admin.** The dashboard says "event director or event admin". What is an event admin in production, and is it a list on the event? Until that's known, `adminSwimmerIds` is a guess.
3. **Editing someone else's event.** Does production hide the event, show it read-only, or redirect? Ask the dev team, or have the Claude Code session on the Mac read `SanctionsController` around lines 234-253.
4. **Expired and lapsed directors.** Does an expired member keep access to their events? The report found that the club pages never check membership status; the sanctions pages may not either.
5. **Sanctions chair.** "Pending Approval" and "Edits Needed" are the sanctions chair's actions. If the chair's own views are mocked up later, the chair needs a test swimmer too (production: probably an LMSC role, not checked).
