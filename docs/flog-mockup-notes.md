# Fitness Log (FLOG) mockup: notes for Bonfire

These notes go with the FLOG mockup snapshot. The pages are U.S. Masters Swimming prototype pages, with the site's header, meganav and footer around FLOG's own part.

## Pages

| Page | Path in the snapshot | What it does |
|---|---|---|
| Home (Calendar) | `/` | Week and month views. `?view=week\|month&date=YYYY-MM-DD`. A member in Go the Distance sees its card under the calendar: percent of goal, distance against the goal, the latest and next milestone, the highest Go the Distance award earned (linked to the awards on Events) or the next to reach, and links to Monthly progress, the event's results and Events. A member in no virtual event sees a short prompt toward Events instead |
| Log an activity | `/log-swim/` | Any activity. `?date=` pre-fills the date (from a day's "Log an activity"; the header button reads "Log an activity") |
| Edit an activity | `/edit-swim/?id=EntryID` | Same form, filled in, with Delete and an in-page "are you sure?" |
| Totals | `/totals/` | This month, this year, lifetime: swims, or all workouts (`?show=all`) |
| Events | `/events/` | This year's events: Go the Distance, Swim the Nile, Swim the Atlantic, Swim Around the World and the Virtual Championships. Each has Sign up, Remove yourself (after a confirm) and Re-enter, and the distance events show your progress. The events are cards in a grid: three across on desktop, two on tablets, one on phones, with each card's button at its foot so a row's buttons line up. A distance event you're in shows your miles against the goal and your milestones, and Go the Distance's card also shows the highest award earned (or the next to reach), linked to the Awards card below. In Go the Distance, a Monthly progress card follows the events: a bar a month, with the year's total. Then the Awards card (`#awards`): the 50, 100, 250 and 500-mile awards, each earned with its day and Order on SwimOutlet, or the miles to go, then the program's dates and who to ask. From January 1 to 15 it shows last year's awards too: until January 10 with "Log your last swims by January 10", then with the year's total marked final. Then Past events, each linked to its results: the latest five, and Show more |
| Preferences | `/preferences/` | Sharing, the unit you mostly enter distances in, the course you mostly swim and the calendar default view. Save is off until something changes and goes to the calendar; Cancel goes back to it unsaved |

The nav is four tabs, Calendar, Totals, Events and Preferences, each with an icon (calendar, list, flag, gear). On phones (under 768px) only the icons show; their names stay for screen readers.

On the prototype site they live at `/myusms/flog/`.

To see other states:
- `?swimmerid=GAT0R` shows another member, who logs in meters, long course and open water.
- `?swimmerid=VE5DG` shows a non-member (an expired member).
- `?swimmerid=null` shows a logged-out visitor.
- `?empty=1` shows the first-time state with no swims.

## Which files are FLOG's

Everything else in the snapshot is the site's chrome, which you already have.

- `css/pages/flog/tokens.css`: every color, font size, radius and spacing step, as custom properties scoped to `.flog`. Nothing else uses a raw color.
- `css/pages/flog/flog.css`: all of FLOG's styles, scoped under `.flog`, phone-first (375px) with breakpoints at 768 and 992px.
- `js/flog/app.js`: the pages. Each repeated thing has one render function, which takes data and returns HTML. Each one is meant to become one React component:
  - `renderWorkout`
  - `renderDay`
  - `renderWeek`
  - `renderMonth`
  - `renderTotals`
  - `renderWorkoutForm`
  - `renderEvents`, `renderEvent` and `renderPastEvent`
  - `renderMonthlyProgress`
  - `renderAwards` and `renderAward`
  - `renderGtdCard` and `renderAwardBadge`
  - `renderChallengeMap` (from `js/flog/challenge-maps.js`, generated)
  - `renderPreferences`
- `js/flog/flog-api.js`: the **only** place that knows where data comes from. Every function returns a Promise and uses FLOG's field names. Each function's comment names the REST call it stands for (for example `GET /api/flog/entries?from=&to=`). Today it calls our own mockup API (below). Replace this one file with however the real FLOG serves its data, and the pages don't change.
- The icons are Lucide, as one inline SVG sprite at the top of each page (`#flog-i-*`).

## Data

Entries use the Fitness Log's own field names:
- `EntryID`
- `Date` (`YYYY-MM-DD`, a plain calendar date)
- `RawDistance`
- `RawDistanceUnit` (`Y`, `M` or `mi`)
- `ActivityType`: the legacy FLOG's own activity ids, with 1 for Swimming (the full list is in `flog.openapi.yaml`). An entry without one is a swim.
- `RawDistanceCourse` (`SCY`, `SCM`, `LCM`, `OW` or `Other`): swims only.
  - A pool swim has one unit: yards for SCY, meters for SCM and LCM. Open water and Other take yards, meters or miles. The form shows a pool's unit as plain text, and our API rejects a pool swim in any other unit.
- Other activities have no course or stroke. Their distance is optional, for the activities that have one: miles or kilometers for running, cycling, walking, hiking, cross-country skiing and snowshoeing; meters, kilometers or miles for rowing and paddling. The rest (weights, yoga and so on) are time only.
- `DistanceYards`
- `DurationMinutes`
- `Details`

`DistanceYards` is set by the data source, never by the page:
- meters × 1.0936
- miles × 1760
- kilometers × 1093.61

It's 0 for an activity logged without a distance.

Each workout shows in the unit it was logged in, in the month calendar's day cells too (since 2026-12-18; swims there were in the Totals unit before). Totals and the calendar's week and month total lines use the swimmer's Totals default unit.

Preferences are `WorkoutsPublic`, `MeasurementsPublic` (heart rate and weight; not on the page since 2026-11-23, kept as it was), `UserDefaultView` (`week` or `month`), `UserDefaultCourse` and `UserDefaultDistance`. The page labels them in the legacy FLOG's words:
- `UserDefaultDistance`: **Enter my swim distances mostly in this unit of measure** (you may change this for individual workouts). It's the unit a new open-water or Other swim starts in (a pool course has one unit), and the unit totals and the calendar show.
- `UserDefaultCourse`: **My swim workouts are mostly done in this course** (you may change this for individual workouts). The course a new swim starts in.
- `UserDefaultView`: **Calendar default view**.

The month calendar names each activity before its distance ("Swimming 3,000 yd", "Swimming 1,500 m", "Running 3 mi"; a time-only activity by name). On phones an icon (Lucide) stands for the name.

Totals are, for the month, the year and lifetime, the swims' `NumSessions`, `TotalMinutes` and `TotalYards`, plus `Other: { NumSessions, TotalMinutes }` for every other activity, and `firstLogDate`. Other workouts' distances aren't added up, because they're in different sports.

Events, Go the Distance progress and monthly progress use the primer's shapes and names:
- **Events** (`GET /api/flog/events`): `{ current, available, past }`. `current` is the events the member is in this year, `available` the rest of this year's, and `past` earlier years', newest first. Each is `{ EventID, EventTitle, EventResultsURL, GoalRawDistance, GoalUnit }`: Go the Distance with the member's own goal, the three distance challenges with a fixed goal, and the Virtual Championships with no goal (`null`).
- **Go the Distance progress** (`GET /api/flog/gtd-progress`): the primer's `gtdProgress`, in its camelCase names. There's one row per distance event the member is in, so the challenges use it too. Milestones are USMS's list (50, 100, 150, 200, 250, 300, 365.25, 400, 500, 750, 1,000, 1,250 and 1,500 miles) plus the member's goal; `latestMilestone.date` is the day the running total reached it.
- **Monthly progress** (`GET /api/flog/monthly-progress?eventId=`): the primer's `monthlyProgress`, always twelve rows.

The mockup adds three event fields:
- `Series` (`gtd`, `nile`, `atlantic`, `world` or `vc`): which event it is, whatever the year. The page uses it to pick each card's text and to give Go the Distance its goal field.
- `Removed`, on an available event: the member was in and took themselves out, so the page offers Re-enter.
- `TotalYards`, on a past distance event: that year's swims, the result. The primer's past events have no result.

`EventID`s are made up: one a year, the year's last two digits plus 100 for each series after Go the Distance (2026: 26, 126, 226, 326, 426), so 2026 Go The Distance is 26, as in the primer. `EventResultsURL` is usms.org's fitness events page for now.

Left out on purpose:
- `Value1` and `Value2`, because we don't know what they hold.
- `SwimmerId`, which should come from the login, never from the page.

## What the design shows that isn't in the primer's data

These are **new, optional fields**. A swim without them is complete.

- `Intensity` (1 to 10): how hard the swim felt, set with a slider (the same as Race Tools' Pace and calories). Until it's moved, the swim isn't rated. The page shows a word with it: 1–2 Very easy, 3–4 Easy, 5–6 Moderate, 7–8 Hard, 9 Very hard, 10 Max. Training Tools' Training Effect uses the same scale.
- `Stroke`: the swim's main stroke (`Free`, `Back`, `Breast`, `Fly`, `IM`, `Mixed`).
- `HeartRate`: the workout's average heart rate, in beats a minute (30–250).
- `Weight`: body weight that day, in pounds (50–700). The legacy FLOG logged heart rate and weight on their own; here they're optional fields on any workout.
- `Calories`: a whole number. The form doesn't ask for it (since 2026-11-08); swims that have it show it, and editing a swim keeps it. Training Tools' pace and calories calculator, or a watch import, could fill it in later.

Beyond the primer's swims-only log:
- **Other activities** (`ActivityType`, see Data): USMS added them back during prototyping. The primer says the log is always swimming, so the real data may not support them.
- `km`, for other activities' distances.
- **Swim the Nile, Swim the Atlantic and Swim Around the World**, beside Go the Distance. Their progress is lifetime (since 2026-12-17): every swim ever logged, the legacy log's included, so `gtdProgress`'s `totalYards` is lifetime for them and a milestone's `date` is MM/DD/YYYY (null when it was reached in the legacy log). Go the Distance's stays this year's. The primer's gtdProgress doesn't say which. A challenge's card leads with the percentage done (rounded down, one decimal under 1%), the miles under it, since its distance is the same for everyone; Go the Distance's leads with the miles toward the swimmer's own goal. Since 2026-12-17 a challenge's card has a map in place of the bar: the Nile, the Atlantic or a globe, in blues, with the route thin and the part swum thick (signed out of it: the route alone). The routes are ours; USMS hasn't said where each challenge goes.
- **Sign up, Remove yourself and Re-enter** on Events (`PUT /api/flog/events/{EventID}`, mockup only).
- **A link to Swim Tools' Stroke Check** on the log and edit forms ("Did something hurt while you swam? Check your stroke", 2026-12-08 to 2026-12-18): removed when Something hurts? left Workout Generator and Training Plans. FLOG keeps no pain data.
- **Go the Distance's milestone awards** (`GET /api/flog/gtd-awards`): USMS sells them through SwimOutlet, and in the legacy FLOG an awards graphic leads to them. `{ years, logBy, askBy, contact }`: each year is `{ year, eventId, totalYards, logging, awards }`, and each award `{ miles, title, items, url, earned, earnedDate }` (`earnedDate` is MM/DD, the day the running total reached it). `logging` is false once a year's swims no longer count (after January 10).

Also not in the primer's data, but worked out on the page from what's there:
- The week and month summary lines (swims, distance, time).
- The "Average swim" on Totals (`TotalYards / NumSessions`).

## Deliberate changes from the primer

- **Delivery**: a Netlify snapshot of the prototype pages, with the site's header, meganav and footer and a working API, instead of a zipped folder of standalone files. Download the pages from the snapshot.
- **No list view**: Home has week and month views only (since 2026-11-12).
- **A lean week** (since 2026-12-17): the week shows each workout's top line and its stats (12/14px), without its comments or the pencil; the workout still links to Edit. A month's picked day shows both. The month shows each distance's unit (yd, m, mi).
- **No Virtual Championships card** on Events (since 2026-12-17); past years' results still list it.
- **Monthly progress is a card on Events**, under the events, not a page of its own. Home's Go the Distance card links to it.

## Token changes

FLOG is styled to match USMS's other new tools (Race Tools, Training Tools, Workout Generator), so a few of the primer's tokens are swapped for those tools' values. The primer's are kept in comments in `tokens.css`:

- `--flog-bg: #ffffff`: a white page (primer `#f4f4f4`).
- `--flog-border: #dddddd`, `--flog-light-blue: #e7f5ff`, `--flog-muted-text: #595959`, `--flog-red: #cc2030` (primer `#cccccc`, `#eaf4ff`, `#555555`, `#d2202e`).
- `--flog-font: arial, sans-serif`: the site's font (primer Helvetica Neue).
- `--flog-radius: 8px` for cards, fields and choice tracks (primer 3px), `--flog-radius-inner: 5px` for the pill inside a track, and `--flog-radius-btn: 3px` (the primer's) for buttons.
- `--flog-label: 13px`: field labels.

The page title takes the site's own `h1` style, the same as the other tools. Selects show the choice as a blue pill on a white track, and button-like choices sit together in one track.

The mockup adds:

- `--flog-ink: #262627`: body text, the site's own ink color.
- `--flog-on-color: #ffffff`: text on blue and red.
- `--flog-red-tint: #fdeced` and `--flog-red-dark: #a8141f`: the delete confirmation's background, and the red button's hover.
- `--flog-intensity-1` to `-5`: Intensity's slider, light blue (`#d6e9f6`, `#8cc0e3`), blue, orange (`#ff7f00`) and red, the same as Race Tools' slider. `--flog-shadow` is its thumb's shadow.
- Type sizes (14, 16, 20, 28, 36px), spacing steps (4–32px), a 44px minimum tap size, and the focus ring.

Gold (`--flog-gold`) marks today. It sits behind dark text, never as text on white, because it's too light for that.

## The mockup's API

So the pages work with made-up data, the mockup runs on a small API of its own, served by the snapshot itself at `/api/flog/`. It's scaffolding for the mockup, not a proposal for the new FLOG's. Its contract is an OpenAPI file, `flog.openapi.yaml` (Postman can import it). It's REST, in FLOG's field names:

| Call | What it does |
|---|---|
| `GET /api/flog/entries?from=&to=` | Workouts in a date range (week, month) |
| `GET /api/flog/entries?limit=&before=` | The newest workouts, a page at a time |
| `GET`, `PUT`, `DELETE /api/flog/entries/{EntryID}` | One workout |
| `POST /api/flog/entries` | Log a workout |
| `GET /api/flog/totals?date=` | Month, year and lifetime totals, swims and other workouts |
| `GET /api/flog/events` | This year's virtual events, the ones the swimmer is in and the rest, then past years' |
| `GET /api/flog/gtd-progress` | Progress in each distance event the swimmer is in, with milestones |
| `GET /api/flog/gtd-awards` | Go the Distance's milestone awards the swimmer can order: this year's, and last year's from January 1 to 15 |
| `GET /api/flog/monthly-progress?eventId=` | This year's swims by month |
| `PUT /api/flog/events/{EventID}` | Sign up, remove yourself or re-enter (mockup only: in production that's the event's registration) |
| `GET`, `PUT /api/flog/preferences` | Preferences |

- The server sets `EntryID` and `DistanceYards`.
- Errors are `{ "problems": [{ "field", "message" }] }`, with messages written for the swimmer.
- In the mockup, headers say who's asking (`X-Flog-Swimmer`, and `X-Flog-Visitor` so each tester gets their own copy). In production the login should say, and the page shouldn't send it.
- `POST /api/flog/reset` is for the mockup only.

## What the mockup assumes

Where the primer gave no spec, the mockup fills in with placeholders. They're only there so the pages work:

- **Events**: the challenges' miles (Nile 4,132, Atlantic 3,000, around the world 24,901), the made-up `EventID`s and results addresses, and Sign up, Remove yourself and Re-enter, which stand in for each event's registration.
- **Go the Distance goals**: any number of miles from 1 to 5,000.
- **Go the Distance awards**: every award links to usms.org/gothedistance until we have SwimOutlet's page for each one, and each award's items read "cap and other items". Who can order last year's: someone in Go the Distance that year, or, since the mockup's sign-ups don't roll over, someone in it now. The mockup can't tell when a swim was logged, so after January 10 last year's total is shown as final but a late-logged swim would still move it.
- **Other tools**: Training Tools and the Workout Generator post swims to the mockup's API, and Training Tools reads them back, so the prototype works end to end.
- **`Value1` and `Value2`**: left out (see Data).
- **Comments**: up to 2,000 characters.
- **Course and unit**: a pool swim takes its pool's unit only (see Data).
- **Other activities**: the legacy FLOG's 23 activities, by their ids.
