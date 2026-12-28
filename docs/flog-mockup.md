# Fitness Log (FLOG) mockup

The new Fitness Log replaces today's PHP FLOG. **Bonfire builds it** in their React/Next.js app. This repo builds the mockup they convert, working from their brief (`FLOG-MOCKUP-PRIMER.md`, sent 2026-11-07; not in the repo). It's a set of real prototype pages with the site's chrome, handed over as a locked snapshot with `docs/flog-mockup-notes.md` served as `/NOTES.md`.

Like Race Tools, Training Tools and the Workout Generator, FLOG is a stand-alone tool: its own pages, under no other tool.

## Pages

| Page | URL | File |
|---|---|---|
| Home (week, month) | `/myusms/flog/?view=&date=` | `src/pages/myusms/flog/index.njk` |
| Log an activity | `/myusms/flog/log-swim/?date=` | `log-swim.njk` |
| Edit an activity | `/myusms/flog/edit-swim/?id=` | `edit-swim.njk` |
| Totals | `/myusms/flog/totals/?show=all` | `totals.njk` |
| Events | `/myusms/flog/events/` | `events.njk` |
| Preferences | `/myusms/flog/preferences/` | `preferences.njk` |

My Account's Fitness Log link already points to `/myusms/flog/`.

**Page structure:**
- Each page extends `layouts/base.njk` and fills the breadcrumb block: Home / My USMS / Fitness Log.
- `src/pages/myusms/flog/flog.json` gives every page `swimmerId: KT2JH` and `flogRoot: /myusms/flog/`.
- `partials/Flog/Page.njk` holds the shared body: the icon sprite, `partials/Flog/Header.njk` (Log an activity, and FLOG's four-tab nav, icons only on phones; the swimmer's name was removed 2026-11-18), and the mount point that `app.js` renders into.

**Who's visiting:** the `?swimmerid=` test swimmer (`persona.js`), then `sessionStorage.activeUser`, then the page's `swimmerId` (the same order as `current-user.js`).
- A logged-out visitor (`?swimmerid=null`) gets a log-in prompt.
- A non-member (`VE5DG`, an expired member; also `J5SZJ`, `LZ9JG`, `L4B99`) gets a join prompt.
- A member with no Fitness Log data (`KMFW5`, Robin Ellery, a standard member; since 2026-12-17) gets the first-time state everywhere: the welcome on Home, no event sign-ups, and empty logs on Training Tools and Race Tools. Unlike `?empty=1`, which only the FLOG pages read, it's a persona, so every page that reads the log sees it empty. `"flogLog": false` in `users.json` keeps `npm run flog:seed` from giving it a log.
- `?empty=1` shows the first-time state for any member, with its own empty data.

**Virtual events (since 2026-11-18; the primer's shapes since 2026-11-30):** Events lists this year's events, Go the Distance and three distance challenges (the Virtual Championships card went 2026-12-17; its past results still list), with Sign up, Remove yourself and Re-enter, then past years'. A distance event you're in shows progress and milestones: Go the Distance this year's swims, a challenge (since 2026-12-17) every swim ever logged, the lifetime total. Since 2026-12-17 Go the Distance's cards are one group at the top (its event card, Monthly progress beside it from 992px, Awards across under both) and the three challenges a row below, then Past events. In Go the Distance, a Monthly progress card follows its event (`#monthly-progress`), and Home shows a Go the Distance card under the calendar (above it until 2026-12-04). Since 2026-12-04, Go the Distance's milestone awards (50, 100, 250 and 500 miles, ordered from SwimOutlet; usms.org/gothedistance) are a card on Events after Monthly progress (`#awards`), with last year's too from January 1 to 15, and Home's card shows the award earned (the legacy FLOG's awards graphic) or the next one. Home's list view went 2026-11-12 and stays out (a deliberate change, in the notes).

## Files

- **`src/css/pages/flog/tokens.css`:** every colour, type size, radius and spacing step, scoped to `.flog`. The primer's brand tokens come first; the mockup's additions are listed in the notes.
- **`src/css/pages/flog/flog.css`:**
  - Uses tokens only; `grep -E "#[0-9a-f]{3,6}|rgb\(" flog.css` must find nothing.
  - Phone first, with breakpoints at 576, 768 and 992px. At 992px the week becomes seven columns.
  - Uses `.flog__container` and a plain `<section class="flog">`, because production styles `.usms-container p`/`li` at 2rem and makes `.section` a table.
- **`src/js/flog/app.js`:**
  - Helpers: local dates, `formatDistance` (totals and summaries, in `UserDefaultDistance`, the Totals default unit) and `formatRaw` (a workout in its own logged unit), `formatDuration`, and `esc`. Comments are typed by swimmers, so they're escaped before they go into HTML.
  - Render functions: `renderWorkout`, `renderDay`, `renderWeek`, `renderMonth`, `renderTotals`, `renderWorkoutForm`, `renderEvents` (with `renderEvent`, `renderChallengeMap`, `renderPastEvent`), `renderMonthlyProgress`, `renderAwards` (with `renderAward`), `renderGtdCard` (with `renderAwardBadge`), `renderPreferences`.
  - One small controller per page.
- **`src/js/flog/flog-api.js`:** see Data, below.
- **`src/js/flog/challenge-maps.js`** (since 2026-12-17; Events only): the challenge cards' maps as SVG path data, generated by `scripts/flog-maps.mjs` (don't edit it). Coastlines are Natural Earth's, via world-atlas; the Nile, its lakes, the Blue Nile and the Atlantic route's ends are hand-placed waypoints in the script. The map packages aren't the site's dependencies: install them in a scratch folder and run `FLOG_MAPS_DEPS=<that folder> node scripts/flog-maps.mjs` (the script's header has the commands). Each map carries its route's point at every whole percent, so `renderChallengeMap` draws the part swum through those points, no measuring in the browser. The Nile and the Atlantic are square (320 × 320) so they match; the globe is its own size. Routes: the Nile from the Kagera's source through Lake Victoria to the Mediterranean; the Atlantic as a great circle, Cape Cod to Lisbon (our pick, about 3,100 miles against the challenge's 3,000); Around the World along the equator on a globe seen from 20°N, the front half first, then the back, seen through.
- **`scripts/flog-seed.js`** (`npm run flog:seed [-- --anchor=YYYY-MM-DD]`): writes `api/flog/seed.mjs`, which is generated, so don't edit it. Every logged-in member persona gets a made-up log. KT2JH and GAT0R get 14 months of it, with lifetime totals from before that (`prior`, `firstLogDate`); the rest get 3 months. Since 2026-11-18 members also log other workouts (KT2JH runs, lifts and does yoga, is in Go the Distance with a 400-mile goal, has removed themselves from the Virtual Championships and has six past events, so Show more shows; GAT0R cycles and walks, and is in no event), with average heart rate and weight on some, from a second random stream so the swims don't change. KT2JH swims yards. GAT0R swims long course and short course meters, with open water in miles. Both have two-swim days, long comments, and the optional fields on some swims. The run is seeded, so the same anchor writes the same file.

## Data: the mockup's own API

Built in two stages: on 2026-11-07 the pages ran on local data behind `flog-api.js` (stage 1), and the same day that module switched to `fetch()` calls to our own API (stage 2), with no change to the pages. The API exists so the mockup works, and so Training Tools and the Workout Generator can log swims and read them back in the prototype. It isn't a proposal: Bonfire builds the new FLOG and everything behind it, and has the specs we don't (since 2026-11-30, we don't ask them for those specs).

### The pages' side: `flog-api.js`

The only file that knows where data comes from. Each function returns a Promise, uses FLOG's field names, and makes one call:

| Function | Call |
|---|---|
| `getEntries({from, to, course})` | `GET /api/flog/entries?from=&to=[&course=]` |
| `getEntriesPage({limit, before})` | `GET /api/flog/entries?limit=&before=` (newest first; never splits a day across pages) |
| `getEntry(id)` | `GET /api/flog/entries/{EntryID}` |
| `saveEntry(entry)` | `POST /api/flog/entries`, or `PUT /api/flog/entries/{EntryID}` when it has one |
| `deleteEntry(id)` | `DELETE /api/flog/entries/{EntryID}` |
| `getTotals(date)` | `GET /api/flog/totals?date=` |
| `getEvents()` / `saveEvent(id, value)` | `GET /api/flog/events` (`{ current, available, past }`, the primer's shape) / `PUT /api/flog/events/{EventID}` (sign up, remove yourself, re-enter: mockup only) |
| `getGtdProgress()` | `GET /api/flog/gtd-progress` (the primer's `gtdProgress`, with USMS's milestones) |
| `getGtdAwards()` | `GET /api/flog/gtd-awards` (the milestone awards the swimmer can order; not in the primer) |
| `getMonthlyProgress(eventId)` | `GET /api/flog/monthly-progress?eventId=` (the primer's `monthlyProgress`) |
| `getPreferences()` / `savePreferences(p)` | `GET` / `PUT /api/flog/preferences` |
| `reset()` | `POST /api/flog/reset` (mockup only) |

- **Where it calls:** `/api/flog` on the same site (the dev server, Netlify, snapshots). On GitHub Pages (`j-place.github.io`) it calls `https://usms-mockup.netlify.app/api/flog`, which needs `deploy:prototype` to have run with the function.
- **Who's asking:** `X-Flog-Swimmer` (the `?swimmerid=` test swimmer), `X-Flog-Visitor` (a random id kept in `localStorage` as `flog.visitor`, so each browser gets its own copy of the sample data) and `X-Flog-Empty: 1` for `?empty=1`.
- **Errors:** a failed call rejects with `{ status, problems: [{ field, message }] }`, the API's own body (`status` 0 when it couldn't be reached). The form shows the problems in a summary that links to each field, and under the field itself.

### The server's side: `api/flog/`

- **Contract:** `docs/api/flog.openapi.yaml`. Postman can import it (servers: the Netlify site and `localhost:8080`).
- **`api/flog/core.mjs`:** the rules, pure. Validation (dates not in the future, with a day's grace for swimmers ahead of the server's time zone; the legacy FLOG's activities (`ActivityType`, 1 Swimming); a pool swim in its own unit only (SCY yards, SCM and LCM meters); another activity's distance optional and in its own units; average heart rate 30–250; weight 50–700 lb; whole minutes 1 to 1440; at most 100,000 yards for a swim; comments up to 2,000 characters), `DistanceYards`, totals, paging, and moving the seed's dates forward so the latest swim is yesterday.
- **`api/flog/handler.mjs`:** one web-standard `(Request) => Response` handler, the same shape as a Next.js route handler: routing, the headers above (checked, so they're safe as storage keys), JSON errors, CORS for `https://j-place.github.io` and `http://localhost:8080`, a 16 KB body limit and 3,000 swims per visitor.
- **`api/flog/stores.mjs`:** one record per visitor and swimmer (`<visitor>/<swimmer>`, `-empty` for the first-time state), copied from the seed on first use. Three adapters with the same calls: memory (tests), a JSON file (`.data/flog/`, gitignored; the dev server) and Netlify Blobs (store `flog`, read with strong consistency: Blobs' default, eventual, could serve the record from before a save for up to a minute, so the calendar missed a swim just logged).
- **Where it runs:** `netlify/functions/flog.mjs` on Netlify (`config.path` `/api/flog/*`; `netlify.toml` `[functions]`), so `deploy:prototype` and every snapshot carry it. On the dev server, `.eleventy.js`'s `flogApi` middleware runs the same handler. A change to `api/flog/` needs a dev server restart.
- **Tests:** `npm run test:api` (`node --test`): seed dates, logging, conversions, validation, editing and deleting, paging, totals, per-visitor copies and reset, the empty state, preferences, bad requests, unsafe keys and CORS.

**Changing data:**
- **Everyone's starting data:** edit `scripts/flog-seed.js` and run `npm run flog:seed`. A reset (`POST /api/flog/reset`, or `FlogApi.reset()` in the browser console on a FLOG page; Preferences' Reset demo data card went 2026-11-08) picks up the new seed.
- **One live record:** use the API from Postman, `netlify blobs:get` / `netlify blobs:set flog <key>` from the Mac, or the files in `.data/flog/` locally.

**Other tools on the same log (2026-11-08):** Training Tools' Add to Log and Training Metrics (`race-tools.js`, through `flog-api.js`) and the Workout Generator's Add to Log (the Swim Tools app's static adapter, given `flogApi` by `src/js/swim-tools-host.js`) all use this API, so one log feeds every tool.

**Can't be tested from the container:** Netlify itself (the firewall blocks it). On the Mac, after `deploy:prototype`: Postman against `https://usms-mockup.netlify.app/api/flog`, and the GitHub Pages FLOG pages calling it without CORS errors.

## Snapshot

```
npm run build:snapshot -- --page=/myusms/flog --notes=docs/flog-mockup-notes.md
```

This packages the whole `/myusms/flog/` folder:
- Links within it are rebased for the alias root (`/myusms/flog/totals/` → `/totals/`), along with `data-flog-root`.
- `docs/flog-mockup-notes.md` is copied into the snapshot as `/NOTES.md`.

Deploy it from the Mac (`--deploy`, or `/snapshot /myusms/flog`). The container's firewall blocks Netlify and the CSS vendoring.

## Checks

Playwright at 375px and 1280px, as KT2JH, GAT0R, NEW01 (now `VE5DG`), NEW (now `null`) and with `?empty=1`. Checks:
- No console errors (in the container, ignore the unreachable outside hosts).
- No sideways scroll from FLOG. The site footer overflows by 5px on phones on every page.
- Visible focus.
- Every field labelled.

The flows:
1. **Log a swim:** an open-water swim in miles shows in week, month and Totals, and is still there after a reload.
2. **Edit, then delete:** delete uses the in-page confirm, and Keep it puts focus back on Delete.
3. **Preferences:** a new default view and unit change Home.
4. **Reset** (`FlogApi.reset()`) brings back the samples.
5. **Errors:** an empty form shows the error summary, with focus on it.

## On hold

- **Month view on phones (proposed 2026-11-23, on hold).** At 375px each day is about 46 by 52px with 1–2px between them: just over a 44px target, but easy to mis-tap and too crowded to read. The proposal: on phones, a small overview grid (day numbers, a blue fill that deepens with distance, tap to jump) over a full-width list of the month's days with activity, newest first ("Sat 21 · Swimming 3,600 yd · Swimming 1,500 yd"), each row at least 48px tall and opening its day; today always listed. Desktop keeps the grid with names. The alternatives were taller squares with only a total, or weeks only on phones.
