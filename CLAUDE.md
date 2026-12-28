# USMS Mockup — Eleventy

Static prototype site for U.S. Masters Swimming, built with Eleventy (Nunjucks templates).

## Commands

```bash
npm run dev              # dev server at http://localhost:8080
npm run build            # build to _site/, then check-asset-hosts (postbuild)
npm run check:asset-hosts   # rerun just the dead-host check against _site/
npm run check:overrides  # list local CSS rules production now duplicates (see Override Lifecycle)
npm run test:visual      # Playwright visual regression — manual only, see below
npm run test:visual:update  # accept new baselines
npm run test:visual:report  # open the HTML diff viewer for the last run
```


## Dead Asset Host Check

`npm run build` runs `scripts/check-asset-hosts.js` afterwards (npm `postbuild`), so it also runs in both deploy workflows. It collects every external host the built `_site/` loads resources from (`src`/`srcset`/`<link href>`/CSS `url()` in `.html` and `.css` files; plain `<a href>` links and JS files aren't scanned) and **fails the build** if any no longer resolves in DNS. It only checks DNS, not per-URL 200s. Added after `usms-cdn.azureedge.net` died on 2026-10-08 unnoticed except where a visual-regression screenshot happened to include a broken image.

- Offline or flaky DNS doesn't fail it: if `www.usms.org` itself won't resolve, the check is skipped, and any lookup error other than `ENOTFOUND` is a warning only.
- Dead hosts that can't be fixed locally are acknowledged in `scripts/asset-hosts-known-dead.json`, **scoped to `_site/` path prefixes**: currently `usms-cdn.azureedge.net` and `usms-test-cdn.azureedge.net` in vendored production CSS (`vendor/css/`, rules overridden in `src/css/`) and legacy Sergey output (`public/` and its passthrough-copied CSS). A new reference to an acknowledged host outside those paths still fails. `public/college-club/` is deliberately not acknowledged, since it's edited directly.
- When it fails: point the reference at a live host (for USMS media, `www-usms-hhgdctfafngha6hr.z01.azurefd.net`, same paths). Only add an acknowledgment if the file can't be fixed locally.

## Top Times Data (Swim Tools v4)

Static JSON rankings at `/data/top-times/{season}/{gender}-{age}/scy/{stroke}/{distance}.json` plus `available.json`, contract in `docs/api/top-times.openapi.yaml`. Every file and index entry carries `provenance`: `usms` (real) or `synthetic` (modeled, never anyone's result; pages must label it).

- **Real scrapes are committed** in `src/data/top-times/` (`npm run top-times:scrape`, then `top-times:json`). Only SCY men 40-44 and 50-54, 2017-2026 so far.
- **Everything else is generated before every build**, never committed: `npm run build`/`dev` run `scripts/top-times-synthetic.js` first (`prebuild`/`predev`, ~7 s), which empties and rewrites the gitignored `src/data/top-times-generated/`: synthetic rankings for the personas' age groups, Top 10 history back to 1970-71, and `available.json`. Same inputs, same bytes. A dataset in the real folder is never generated, so a new scrape displaces synthetic data on the next build.
- The generator reads `src/_data/timeStandards.json` (USMS percentile cuts) and `topTens.json` (real decade Top 10s), so don't delete those without moving them.

## Dev container

`.devcontainer/` runs this repo in a firewalled container for working with Claude Code in auto mode (how to: `~/dev/usms/swim-tools/docs/dev-container.md`). **`production/` is covered by an empty volume inside**, so its credentials don't exist there. `node_modules/` and `src/data/top-times-generated/` are volumes too, so `top-times-synthetic.js` empties that folder rather than deleting it (deleting a mount point fails, in the container and on the Mac while it runs). Its `Dockerfile` and `init-firewall.sh` are identical to swim-tools' and sergey's; change all three together. Inside, nothing can reach GitHub or www.usms.org: push, deploy snapshots (`/snapshot` stops and hands over the command), run the visual tests, `vendor:refresh`, `top-times:scrape` and `monitor:prod` from the Mac.

## Swim Tools App (separate repo)

The member-facing Swim Tools app (Workout Generator, Training Plans, Workout Library, How We Build Your Workouts) lives in its own repo, **`~/dev/usms/swim-tools`** (Next.js + TypeScript). Its workout library, rules registry, references, ingest scripts and handoff doc (`docs/swim-tools-app.md`) are all there, not here. It is not production's *Workout Composer*, which is the coaches' authoring tool.

This repo plays Sitecore's part: the Swim Tools v2 pages, Race Tools (`/events/race-tools/`) and Training Tools (`/fitness-and-training/training-tools/`, since 2026-10-27), are the dashboard, and each view is an Eleventy page that renders the chrome plus a mount point (`data-usms-component="SwimTools"` with a `data-view`) for the app's embed bundle. Workout Generator is the first: `src/pages/fitness-and-training/swim-tools-workouts.njk` at `/fitness-and-training/workout-generator/` (Training Tools' Workout Library tile's Browse links to it). Training Plan Generator (Training Plans until 2026-12-18) is the second: `src/pages/fitness-and-training/swim-tools-plans.njk` at `/fitness-and-training/training-plan-generator/` (Training Tools' Create a plan links to it; not the six-week plans' information page the mega menu's Training Plans links to). A plan's choices are in its address, so a bookmark keeps it. Each tool is a stand-alone page (no tool sits under another), and each extends `layouts/base.njk` with the breadcrumb block and the site's plain page title (`partials/Common/PageTitle.njk`, as on My Account: no banner, in the `pageHeader` block, from `pageTitle`); none has a layout of its own. The title is Sitecore's template's, never inside a tool's own markup.

- **Synced, never hand-edited:** `src/js/swim-tools/` (the bundle, plus `source.json` naming the swim-tools commit) and `src/data/swim-tools/` (library, rules registry, references; served at `/data/swim-tools/`). Refresh them from the app repo with `npm run sync:eleventy`, then commit them here. ESLint ignores the bundle.
- **`src/js/swim-tools-host.js`** mounts each view with the visitor from `window.usmsPersona` (`persona.js`: `?swimmerid=` → `sessionStorage.activeUser` → the page's `swimmerId`; a member is a swimmer with a `membershipTier`), and the app's **static** adapter, whose Add to Log posts to the persona's Fitness Log through the FLOG API (`flogApi`: `/api/flog`, or the Netlify site's from GitHub Pages), the same log the FLOG pages and Training Tools use. `?swimtools=api` (kept for the tab in `sessionStorage.swimToolsAdapter`; `?swimtools=static` clears it) switches to the app's own server on `localhost:3000` (`npm run dev` in the app repo), for testing its API.
- **The component's styles win over production's:** every rule in its stylesheet starts with `.st-root`, because `common.min.css` sets `.usms-container p` and `li` to 2rem. The host page sets `display: block` on its section (`src/css/pages/swim-tools-host.css`), as v2 does, against production's `section { display: table }`.

## Fitness Log (FLOG) mockup

The new Fitness Log is Bonfire's React/Next.js app; this repo mocks it up for them (their brief: `FLOG-MOCKUP-PRIMER.md`, not in the repo). Five pages at `/myusms/flog/` (`src/pages/myusms/flog/`, on `base.njk` with the breadcrumb and `PageTitle.njk` for the title, shared body in `partials/Flog/Page.njk`), FLOG's own files in `src/css/pages/flog/` (`tokens.css` holds every colour; `flog.css` uses only tokens) and `src/js/flog/`. **All data goes through `flog-api.js`** (Promises, FLOG's field names); `app.js` has one `renderX(data)` function per repeated thing, for Bonfire to turn into React components. `flog-api.js` calls our own FLOG API (`api/flog/handler.mjs`, contract `docs/api/flog.openapi.yaml`): Netlify runs it as `netlify/functions/flog.mjs` (Blobs storage), the dev server runs it through `.eleventy.js`'s `flogApi` middleware (a JSON file per visitor in the gitignored `.data/flog/`; restart the server after changing `api/flog/`). Tests: `npm run test:api`. The sample data is generated: change `scripts/flog-seed.js` and run `npm run flog:seed`, never edit `api/flog/seed.mjs`. FLOG uses its own `.flog__container` and `<section class="flog">` (block), not `.usms-container`/`.section`: production's `.usms-container p`/`li` rules and `section { display: table }` would restyle it (see Swim Tools App above). Handoff is a snapshot: `npm run build:snapshot -- --page=/myusms/flog --notes=docs/flog-mockup-notes.md`. Plan, stages and API: `docs/flog-mockup.md`.

## NEVER EVER DO

These rules are ABSOLUTE:

### NEVER Publish Sensitive Data
- NEVER publish passwords, API keys, tokens to git/npm/docker
- Before ANY commit: verify no secrets included

### NEVER Commit .env Files
- NEVER commit `.env` to git
- ALWAYS verify `.env` is in `.gitignore`



## Browser Verification

Playwright is configured for visual regression testing (`playwright.config.js`, `tests/usms-visual-regression-screenshots/`) — see `tests/usms-visual-regression-screenshots/screenshots.spec.js` for how pages are captured (clock frozen, images awaited, captured at full device-pixel resolution — 2× Desktop, ~2.6× Mobile) and `tests/usms-visual-regression-screenshots/pages.js` for the page list. The home hero carousel is pinned to slide 0 (not masked) so its typography stays visible in the baseline — its off-screen autoplay-video slide is explicitly paused and its CSS background-image is explicitly awaited (not an `<img>`, so it's outside the normal image-await step) to keep that slide deterministic. Both home carousels are stopped during a test run: the spec sets `window.USMS_VISUAL_TEST` before load, which makes `carousel.js` and `image-slider.js` skip their autoplay `setInterval`, and it pins the partner-logo slider to its first logo. **The home page is compared with no masks at all** (`UNMASKED_PAGES` in the spec). Its images are vendored locally (see Key Conventions), and its ad slot is a local placeholder. It is also the single place the sitewide header and footer are diffed: every other page masks them (`tests/lib/region-checks.js`), so a header/footer change fails only the home test. On other pages, regions that genuinely can't be pinned are still masked out of the pixel comparison: Google Maps embeds (`#club-detail-map`, `.club-map-new`), ad slots (`.advertising-dc`), and the SWIMMER "Also in this Issue" strip (`.articleStepper`).

**This is a manual-only process.** It does not run on `npm run build`, in the GitHub Actions deploy workflow, or anywhere else automatically — it only runs when someone explicitly invokes `npm run test:visual` (or `npx playwright test`). If that ever changes (e.g. wired into CI), update this note.

The most recently published report and baseline set *are* shipped as static content on the deployed site, but publishing is itself a separate, explicit, manual step — running the tests does not do it. After reviewing a local run (`npm run test:visual:report`), publish it with `npm run publish:visual-report` (copies `playwright-report/` → the committed `reports/visual-regression/`, replacing the previous "latest" report) and commit the result. The screenshot list (`src/pages/visual-regression-gallery.njk`, fed by `src/_data/visualBaselines.js`) needs no separate publish step — it renders directly from the already-committed baseline PNGs on every Eleventy build. Interaction states (currently Club Edit and Event Edit with Submit validation shown) are listed in `tests/usms-visual-regression-screenshots/states.js`, driven by `STATE_ACTIONS` in the spec, captured as `state--<name>-*` baselines, and shown in the gallery as variants of their base page.

**The pipeline, step by step:**
1. `npm run test:visual` — runs Playwright, screenshots every page in `pages.js` (Desktop + Mobile), diffs against committed baselines, writes results to `playwright-report/` (gitignored, local only), and auto-opens that HTML report. The report UI defaults to showing only failed/flaky tests — passing tests are in there too, just filtered out until you clear the filter.
2. `npm run test:visual:report` — reopens that same local `playwright-report/` without rerunning anything. Purely a convenience for looking again later; the next `test:visual` run overwrites the folder it reads from.
3. `npm run publish:visual-report` — snapshots whatever `playwright-report/` currently holds into the tracked `reports/visual-regression/` directory and stamps it with a "Last run: ..." banner. It does not rerun tests — it packages the last run's output as-is.
4. Commit and push `reports/visual-regression/` — this is what actually puts it on GitHub. Once pushed to `master` and deployed, it's reachable at `https://j-place.github.io/reports/visual-regression/` for stakeholders, with no local setup needed on their end.

**Local vs. published:** `playwright-report/` is a live working copy that gets clobbered on every rerun and is visible only on your machine. `reports/visual-regression/` is a deliberate, frozen snapshot that only changes when someone repeats steps 3–4 — it can silently go stale (script/config changes don't retroactively touch it), which is exactly what the banner's timestamp is there to surface.

Do not install Playwright, Chromium, or any other browser-automation tooling beyond what's already configured here on your own initiative (e.g. `npm install playwright`, `npx playwright install`) just to visually verify a change. If visual verification in a real browser is needed for something the existing Playwright setup doesn't cover, and no browser tool is already available in the session, say so and ask the user rather than provisioning one — installing a browser is slow (large download, repeated per session since the scratchpad is ephemeral) and should be an explicit decision, not a fallback.

**Always run the full suite.** The visual run you report on and the HTML report you leave up must cover **every** page in `pages.js` — the `list` console output and the `playwright-report/` only ever contain the *last* run's tests, so a filtered run silently produces a partial report. Never invoke `npm run test:visual` / `npx playwright test` with `--grep`, `--project`, or a path filter for a run you're reporting. The one exception: a filtered `--update-snapshots` pass to accept specific baselines — and that must be immediately followed by an unfiltered `npm run test:visual` to refresh the report to the full page set.

**Reporting results.** Whenever you run the visual test, report the outcome for **every** page in `pages.js`, each as pass / fail / skipped (both the Desktop and Mobile project) — a full enumeration, never just a summary count like "22 failed, 2 passed". The `list` reporter in `playwright.config.js` prints this per-test; keep it enabled. For any failure, note the pixel-diff magnitude and, if known, the likely cause. Do not run `npm run test:visual:update` / `--update-snapshots` without explicit user agreement, even when a diff looks self-evidently correct. The report shows images only for failing tests (standard Playwright behavior) — passing tests carry no screenshot.

**Club Finder, Calendar of Events, and Club Detail location are pinned to Sarasota, FL.** `src/js/lib/geo.js` is the shared geo helper (Haversine distance + IP-based location lookup) used by `clubs-filter.js`, `events-filter.js`, and `club-detail-map.js`. All three open at "Sarasota, FL" (USMS HQ, `UsmsGeo.DEFAULT_LAT`/`DEFAULT_LNG` — `27.3288505, -82.5368164`, matching production's own hardcoded fallback in `GeoService.GetDefaultGeo()`) then override it with the runner's IP-based city via an `ipinfo.io` fetch — non-deterministic per machine/network. The spec aborts every `ipinfo.io` request so every page is always captured at the Sarasota default (Club Finder: 2 Sarasota clubs, 25 mi; Events: 4 events within the default 250 mi range, soonest is "2026 Shark Tank SCM Meet"; Club Detail: distance-to-me figures computed from the Sarasota default). Keep that route block deterministic across runs; only `geo.js` calls `ipinfo.io` (all three consumers funnel through it, so the blanket abort still covers everything with one route).

**`?lat=&long=` pins the viewer's location, same pattern as `?user=`/`?date=`/`?club=` elsewhere in this project.** `geo.js` reads it ahead of the Sarasota default and ahead of any `ipinfo.io` lookup, persisting to `sessionStorage.activeGeo` so it carries forward across navigation without repeating the param. This param never appears in any real link on the site — it only exists in `pages.js`'s test URLs — so it has no effect on live behavior: every visitor to Club Finder, Sarasota Sharks, or Indy Aquatic Masters still resolves their real location through `ipinfo.io` exactly the same as before. All three of `pages.js`'s club entries are pinned with it, deliberately using the *same* mechanism instead of two of them relying on "default constant + the spec's `ipinfo.io` block happens to still be in place":
- Club Finder and Sarasota Sharks: `?lat=27.3288505&long=-82.5368164` — geo.js's own Sarasota HQ default, so a no-op vs. their old bare URLs.
- Indy Aquatic Masters: `?lat=39.76909&long=-86.158018` — a real Indianapolis coordinate, verified against production's own Club Finder result for that exact location (production shows "1 mi." for Indy Aquatic Masters there, matching our Haversine output for its closest location, IU Natatorium at IU Indianapolis — confirms both the coordinate and the distance formula are correct). Using the Sarasota default here instead would show every Indy location as ~900 mi away — technically correct but not a meaningful baseline.

Pinning changes each baseline's filename (`slug()` folds the query string in, e.g. `clubs--indy-aquatic-masters-1745--lat-39-76909-long--86-158018-*`) — the old bare-URL baseline files for all three pages were removed since they're no longer referenced by any test.

**Club Detail's distance-to-me is computed client-side, not stored club data.** Production computes `ClubLocation.Distance` per-request server-side (`ClubSearchRepository.GetLocationDistance`, great-circle distance from the visitor's resolved geo to the location's lat/long) — it's a response-shape field, never persisted against the club/location record. `src/_data/clubs.json`'s `distance` field is just whatever that calculation output at scrape time from whatever origin the scraper used (e.g. 1269 mi for Sarasota Sharks scraped from a non-local IP) — frozen, and not meaningful for any other viewer. `club-detail-content.njk` no longer reads it: `.club-location__map-pin` now carries `data-lat`/`data-lng`, and `club-detail-map.js` (via `UsmsGeo.locate`) computes and injects the real distance client-side, same pattern as `clubs-filter.js` already does for the Club Finder list. The stale `clubs.json` `distance` field is still read as a no-JS/pre-geo fallback by `ClubList.njk` and `clubs-filter.js`'s initial render — that fallback path is unchanged.

**`npm run test:visual` targets the deployed GitHub Pages site by default** (`playwright.config.js`'s `baseURL: process.env.PW_BASE_URL || 'https://j-place.github.io'`), not the local working tree. To verify uncommitted local changes before they're deployed, run the dev server and override the target: `npm run dev` in one terminal, then `PW_BASE_URL=http://localhost:8080 npx playwright test` in another. Forgetting the override silently tests whatever was last deployed to `master` — not your current edits.

**Calendar of Events fetches production's live event search API at runtime.** `events-filter.js` calls production's public `/apis/v1/ctsearch` endpoint (CORS-open, no key needed) on load so the event list tracks production instead of a stale build-time scrape — falling back to the baked-in `src/_data/events.json` scrape if that fetch fails, and using that same scrape to fill in venue/course/sanction fields the search API doesn't return (matched by event URL; events added to production since the last scrape just show without those fields). Because production's real list changes daily, the spec intercepts `/apis/v1/ctsearch` and fulfills it from the committed `src/_data/events.json` fixture so the Events baseline stays deterministic. Only `events-filter.js` calls this endpoint. To refresh the fixture (and re-scrape venue/course/sanction data for new events), re-run the enrichment scrape against `https://www.usms.org/apis/v1/ctsearch?contentType[0]=event&filterType=showall&perPage=200` and each event's own detail page.

**Event rankings are fetched live from production, one set at a time.** `src/js/lib/event-rank.js` (`UsmsEventRank`) posts the Event Ranking form's fields (season, course, gender, stroke, distance, age group, how many) to `https://www.usms.org/comp/meets/eventrank.php` and parses its `table.meet_event-rank`. The reusable card is `partials/EventRank.njk` + `src/js/event-rank-card.js` + `src/css/Common/event-rank.css` (usage in the partial's header comment); it's on Swim Tools v3. **It can't load from this site yet:** the response only allows `Access-Control-Allow-Origin: https://www.usms.org`, and the Azure WAF gives anything that hasn't passed its JavaScript challenge a 403. Until production allows our origin and exempts that path, the card says so and links to the same set on usms.org (the endpoint takes GET too). If a page with the card is added to `pages.js`, intercept `eventrank.php` in the spec with a committed fixture, the same way as `ctsearch`.

**Event card images: real photos are hotlinked; the rest need our own Static Maps key.** Each event's own detail page has a `.hero-image--event-detail` div whose background-image is either (a) the event's real uploaded photo (`.../-media/sanctions/events/<name> - <timestamp>.jpg` on `www-usms-hhgdctfafngha6hr.z01.azurefd.net`) or, when no photo was uploaded, (b) production's own generated Static Maps fallback carrying *their* key. Only case (a) was kept in `src/_data/eventsEnriched.json`'s `image` field (35 of 97 events); case (b) is discarded because that key is referrer-locked to usms.org and 403s from any other origin at runtime (confirmed from a real browser, not `curl` — a bare `curl` with no referrer slips through, which is misleading during testing). Real photos are hotlinked directly — same pattern as club badges elsewhere in this project (`src/_data/clubs.json`) — no local copies are kept; nothing is vendored for this feature. For the other 62 events, `ResultTypeEvent.njk` and `events-filter.js` build a *live* Static Maps URL from the event's lat/long using our own `keys.googleMaps` key (already exposed client-side for the club-detail Maps JS embed — exposed via a `google-maps-key` script data island for JS to read). **This requires that key's own "API restrictions" allowlist in Google Cloud Console to include Static Maps API — enabling the API at the project level is a separate setting and isn't sufficient on its own**; until both are done, those 62 events' images 403 in the browser exactly like production's key did. Production interestingly doesn't always show even its own real photo on the *list* card (falls back to a generated map there for some events that do have one on their detail page — a production inconsistency, not worth replicating); this project always prefers the real photo when the detail page has one. Events added to production after the last scrape have neither field populated and fall through to the live Static Maps call the same as any other imageless event. Because the hotlinked photo's crop query params (`cw`/`ch`) are signed with a hash tied to those exact dimensions, we can't request our own 360×270 crop — we hotlink the original as scraped and fit it client-side (`background-size: cover` in `src/css/Event/events.css`). To refresh: re-run the enrichment scrape above, re-scrape each event's `hero-image--event-detail` background-image, and keep it only if the host is `www-usms-hhgdctfafngha6hr.z01.azurefd.net`.

**Club Central mock clubs live in `src/_data/clubsLocal.json`, keyed by club abbreviation** (`PACMS`, `GGA`, `RFS`). Each record carries both the dashboard identity fields and the full club-edit persona (LMSC SF id, description, practice details, totalSwimmers, insurance/membership/bundle answers, `contact`, `coach`, `locations[]`). It's embedded on club-dashboard / club-manage / club-edit / manage-members / expired-members pages as `<script id="clubs-local-data">` and read client-side. `membersLocal.json` and `potentialMembersLocal.json` roster entries key to the same abbreviations via their `clubId` field. There are no `local-00x` ids anymore.

**The active club flows through the URL as `?club=<abbr>`** (was `?clubId=local-00x`), persisted in `sessionStorage.activeClub`:
- `club-dashboard.html` → no club shown, just "Add a New Club". `?club=PACMS` → one club button, or with a `?swimmerid=` (or saved) visitor instead, one button per club that swimmer administers (`?swimmerid=LZ9JG`: three) (`club-dashboard.js` — see "Simulating the current user and date" below for the `contact.userKey` lookup). Click a club button → `club-manage.html?club=PACMS`.
- `club-manage.html?club=PACMS` → heading names the club; the three action buttons get `&club=PACMS` appended.
- "Manage Club" → `club-edit.html?club=PACMS`.

**Club Edit is create-or-edit, decided purely by the presence of `?club=`.** No `mode` param. `src/js/club-edit-mode.js` (loaded non-deferred on `club-edit.html`, every env): `?club=<abbr>` that matches a key in the embedded `clubsLocal.json` data → edit mode (populate the form, swap Finish & Pay for Submit-for-Approval, mirroring production's `ClubEditBottom.cshtml`); anything else, including the bare URL → create mode (blank form, the default — the script does nothing). `club-dashboard`'s "Add a New Club" links the bare `club-edit.html`.

**Visual regression captures create mode.** `pages.js` uses the bare `/club-central/club-edit.html` — no `?club=`, so it's create mode. To baseline edit mode, add explicit `?club=<abbr>` URLs to `pages.js` and get the new baselines approved.

## Production Monitor

A second Playwright suite, separate from visual regression: it screenshots **live www.usms.org** (not our mockup) and diffs against its own baselines, so a real layout/component change shipped by the dev team surfaces as a failure. Config: `playwright.production-monitor.config.js`; checks: `tests/production-monitor/checks.js`; spec: `tests/production-monitor/production-monitor.spec.js`.

```bash
npm run monitor:prod                     # run against www.usms.org (PROD_MONITOR_BASE_URL overrides)
npm run monitor:prod:update              # accept new baselines — needs explicit user approval, same rule as test:visual:update
npm run monitor:prod:report              # open the last local report (production-monitor-report/, gitignored)
npm run publish:production-monitor-report  # snapshot it into the committed reports/production-monitor/
```

- **Page list mirrors `pages.js`.** One full-page check per `pages.js` page, using production's real URL for the same content (no `.html`, no `?lat=`/`?user=` pins — production doesn't read them). Event/article detail paths have **no trailing slash** (production 404s them with one). Auth-gated pages are excluded — registration, club-edit, event-edit, and the SWIMMER root index and article (production redirects them to `/myusmslogin`). When a page is added/removed/swapped in `pages.js`, make the matching change in `checks.js`.
- **Content churn is masked, not pinned.** Each check's `mask` hides regions whose content changes daily (carousel, news grid, listings, ads, maps), and `presence` asserts those masked regions still contain at least N real items so a broken-but-masked region can't pass silently. A mask hides pixels, not layout shift — where a masked region's *height* varies between loads (home's Latest grid, the articles listing grid, an article's Related Articles strip), the check's `style` pins it to a fixed height before capture. Ad networks and `ipinfo.io` are blocked in the spec. Club detail distance-to-me is computed server-side from the requester's IP (blocking `ipinfo.io` doesn't affect it), so `.club-location__map-pin--distance` is masked.
- **Local and manual only, same as visual regression.** Nothing runs it automatically. Run it yourself after you learn production deployed, against the committed `-darwin.png` baselines. It used to run in the Production Update GitHub workflow; that was removed 2026-10-08 because CI would have needed a separate set of `-linux.png` baselines, which never existed. If it's ever moved back into CI, generate and approve a Linux baseline set first.
- **Screenshot list:** `/production-monitor-gallery.html` ("Screenshots Production" on the index page, fed by `src/_data/productionMonitorBaselines.js`) renders directly from the committed baselines on every build — no publish step, same as the mockup's "Screenshots Development" list.
- **Reporting** follows the visual-regression rules: full unfiltered run, report every check as pass/fail/skip for both Desktop and Mobile, and never run `monitor:prod:update` without explicit approval.

## Project Structure

```
src/
  pages/          # Page templates (.njk) — defines permalink, frontmatter, layout
  _includes/
    layouts/      # Base and page-type layouts (base, home, article, clubs, events, search, swimmer, swimmer-library)
    partials/     # Reusable HTML fragments (header, footer, page-header, head-css, head-js, etc.)
    components/   # Nunjucks macros/components (article-stepper)
  js/             # Local JS (megamenu.js, clubs.js, events.js, filters.js, home-personalize.js, search.js)
  css/            # Local CSS overrides (clubs.css, events.css, home.css)
public/           # Legacy Sergey mockup files — passthrough copied as-is
  college-club/   # EXCEPTION: edit directly here, not in the Sergey project (see below)
_site/            # Build output (gitignored)
```

## Updating Legacy Sergey Pages (`public/`)

Pages in `public/` originate from the separate Sergey repo at `~/USMS-Github-JPlace`. To make changes:

1. Edit source files in `~/USMS-Github-JPlace/`
2. Start the Sergey dev server if not already running: `cd ~/USMS-Github-JPlace && npm run dev` (serves at `http://localhost:8888`)
3. Fetch the compiled output from the dev server and write it to `public/`:
   ```bash
   curl -s http://localhost:8888/registration/welcome-member.html \
     > public/registration/welcome-member.html
   ```
4. Eleventy passthrough-copies `public/` into its own `_site/` unchanged

**Why curl and not `_site/`:** Sergey 0.0.13 only pre-builds `home/` and `index.html` to `_site/`. All other pages are compiled on-the-fly by the dev server as requests come in. Fetching from `localhost:8888` is the reliable way to get fully resolved HTML (all `<sergey-import>` tags expanded) for any page.

Do not edit files directly inside `public/` — they will be overwritten the next time a Sergey page is synced.

### Exception: `public/college-club/`

**Edit `public/college-club/` directly — do not use the Sergey project for college-club pages.**

The college-club section has been graduated from the Sergey workflow. The Sergey source at `/Users/jplace/dev/usms/sergey/college-club/` is no longer the canonical source. If asked to edit college-club files, work in `public/college-club/` directly. The Sergey project path is also `~/dev/usms/sergey/` (not `~/USMS-Github-JPlace/` as listed above).

## CSS Framework

The production site uses a **split Bootstrap strategy**:

- **Grid system: Bootstrap 3** — `col-xs-*`, `col-sm-*`, `col-md-*`, `col-lg-*` naming throughout. `bootstrap.min.css` and `bootstrap-3-usms-patch.css` provide this.
- **Utility classes: Bootstrap 5** — flex utilities (`d-flex`, `flex-row`, `justify-content-*`, `align-items-*`), spacing, and text utilities are compiled into `usms.min.css` (and/or `common.min.css`). No separate BS5 stylesheet is needed — these classes work out of the box.

When writing layout markup: use BS3 grid classes for columns, BS5 utility classes for alignment and spacing. Do not add a Bootstrap 5 CDN link — it is already present via the production bundles.

**Exception: Swim Tools v2** (Race Tools at `/events/race-tools/` and Training Tools at `/fitness-and-training/training-tools/`, enhancement pages, not a production mockup) lays out every module with CSS Grid rather than BS3 columns: the tiles, and the Race Metrics, Training Metrics and Calculators sections (`.swim-deck__grid`, `--8-4` / `--5-7`). Keep it to one system there; don't mix BS3 column classes back in.

## Building Production Page Mockups

Use the `/mockup [url]` skill for all production page builds. It handles the full workflow: JSX structure, TDS CSS load order, live label fetch, structural verification. Do not build production pages manually.

Key rules that apply project-wide (not just inside the skill):

1. **Never use `public/` as a reference.** Files in `public/` are stale Sergey snapshots. Only open a file in `public/` if the user explicitly asks to work with that specific file.
2. **Production CSS is authoritative.** Production stylesheets (`usms.min.css`, `clubDetail.min.css`, etc.) load directly from `www.usms.org` in the mockup. Do not add rules to `src/css/` unless the gap is confirmed — remove the local rule and verify the page still looks correct before deciding it's needed. Audit local overrides page by page against the TDS CSS assets for that page.
3. **No embedded styles or scripts.** Never put `<style>` or `<script>` blocks directly in a page template. All page-specific CSS goes in `src/css/<name>.css` (referenced via `{% block pageCSS %}`); all page-specific JS goes in `src/js/<name>.js` (referenced via `{% block pageJS %}`).
4. **Faithful vs. intentional.** When a page needs both a faithful production copy and an improved version, snapshot the faithful build first — that snapshot URL is the permanent reference. The live page in `master` is then free to evolve.
5. **Name local override files after their production source, not the local page.** Production CSS is authored in per-component files (e.g. `production/src/App/views/Sanctions/sanctionsAddEvent.css`) but compiled into shared per-view bundles (`club2.min.css`, `sanctions.min.css`, etc.) — a single component file's rules can spill into multiple compiled bundles, and a single compiled bundle pulls from many component files. Grouping local overrides by *our* page (e.g. a catch-all `location-list-results.css` loaded on both `club-edit` and `event-edit`) erases that lineage and makes it impossible to tell which production source a rule actually came from without re-grepping `production/` from scratch. Instead: before adding a local override, `grep` `production/` for the exact selector to find its true source file, then place the override in a local file whose path mirrors that source (e.g. `src/css/Sanctions/sanctionsAddEvent.css`), and reference it from `{% block pageCSS %}` on every page that needs it — same as production reuses the source across bundles. Note the exact production file + line in a comment above the rule.

## Key Conventions

- All pages extend a layout via `{% extends "layouts/foo.njk" %}` and set `permalink` in frontmatter.
- The base layout (`layouts/base.njk`) wraps everything: loads shared CSS/JS, includes `header.njk` (meganav), wraps content in `<main role="main">`, includes footer, and loads `megamenu.js` deferred.
- Page-specific CSS/JS goes in `{% block pageCSS %}` / `{% block pageJS %}`.
- Page headers (breadcrumbs + hero) go in `{% block pageHeader %}` via the appropriate partial.
- Production USMS styles and scripts are **vendored locally** under `src/vendor/{css,js}/`, referenced as `/vendor/{css,js}/<host>-<basename>.css?v=<version>` — not loaded live from `www.usms.org`/`usms-cdn.azureedge.net` in page templates. Local files in `src/css/` and `src/js/` remain overrides and additions only; they don't replace the vendored copies.
  - **How it stays in sync**: `.github/workflows/production-update.yml` (triggered manually once you know production deployed — no schedule) checks production's own self-reported `?version=YYYYMMDD.N` query string (stamped on every CSS/JS URL on every production page — one global, site-wide deploy stamp). When it has changed, `npm run vendor:refresh` re-fetches every URL in `scripts/vendor-manifest.json` into `src/vendor/`, bumps the `?v=` cache-busting suffix in every referencing template, and commits the result to `master` — see `scripts/detect-production-deploy.js`, `scripts/vendor-refresh.js`.
  - **Adding a new page's production CSS/JS**: author against the live production URL first (as before), then run `npm run vendor:discover` (regenerates `scripts/vendor-manifest.json` from every `src/**/*.njk` reference, both live production URLs and already-migrated `/vendor/...` paths, which it maps back to their production URL through the existing manifest. It warns about any `/vendor/...` path the manifest doesn't know) → review the diff → `npm run vendor:migrate` (rewrites the new template reference(s) to the local vendored path) → `npm run vendor:refresh` (fetches the file). Only `www.usms.org/styles|scripts/*` and `usms-cdn.azureedge.net/scripts/*` are in scope — third-party CDN libraries (jQuery, Bootstrap's JS, Font Awesome) are deliberately excluded, they never change on a USMS deploy.
  - **Images stay live** (`<img src="www.usms.org/...">` etc.) — unrelated, deliberate, unchanged policy; not vendored. **Exception: the home page.** Its images (hero, Personalize icons, Latest grid, partner logos) are downloaded into `src/vendor/img/home/` so its visual baseline doesn't depend on a CDN. `sources.json` there maps each file to its origin URL. The CDN serves WebP regardless of the original extension, so most files are `.webp`. `vendor:refresh` doesn't touch them; to refresh, re-download from `sources.json`. The hero's slide-2 video is still loaded live.
  - This is a separate mechanism from the `/snapshot` workflow's own vendoring (`.claude/skills/snapshot/SKILL.md`, `scripts/snapshot.js`), which freezes a single page's assets *permanently* at snapshot time. That one exists to keep an immutable snapshot from drifting; this one exists to keep the main site's assets *in sync* with current production — opposite goals, so they stay independent (though they share the low-level fetch primitive, `scripts/lib/vendor-assets.js`).

## Layouts

| Layout | Used for | Page header partial |
|--------|----------|-------------------|
| `base.njk` | Root layout, not used directly | — |
| `home.njk` | Homepage | `home-carousel.njk` |
| `article.njk` | General articles | `page-header.njk` |
| `clubs.njk` | Club Finder | `page-header.njk` |
| `events.njk` | Events calendar | `page-header.njk` |
| `search.njk` | Search results | `page-header.njk` |
| `swimmer.njk` | SWIMMER Magazine articles | `swimmer-page-header.njk` |
| `swimmer-library.njk` | SWIMMER Magazine index/TOC | `swimmer-library-header.njk` |

## `filters.js` — Shared list-control UI

`src/js/filters.js` is loaded by the `clubs.njk` and `events.njk` layouts, and explicitly by `pool-lookup.njk`. It owns three generic UI behaviors shared across Club Finder, Events, and Pool Lookup:

1. **Mobile search toggle** — `.list-control-search-mobile__toggle` shows/hides `.list-control-search__content` (as `display:flex`) and the entire `.list-control-filter` section together. Collapsing always resets More Filters to closed.
2. **More Filters toggle** — `.toggle-filters` toggles `.show-filters` on `.list-control-filter`, animating the content in/out. Button text updates to "Fewer Filters" / "More Filters".
3. **Checkbox tag pills** — watches all `input[type="checkbox"]` inside `.list-control-filter__content`. On change or tag-pill click, syncs `.list-control-search--tags` and dispatches a `filtersChanged` custom event on `document`. Label text is read from the associated `<label>` element — no hardcoded value maps needed.

Page-specific filter logic (e.g. `pool-lookup.js`) listens for `filtersChanged` to re-run its own `applyFilters()`.

### Desktop filter display

By default, filters are always visible on desktop and the More Filters header is hidden via CSS. To opt a page into the desktop toggle (show/hide on desktop too), add `data-desktop-filters="toggle"` to the `.list-control-filter` element:

```html
<!-- Always open on desktop (default) -->
<div class="list-control-filter">

<!-- Toggle on desktop as well as mobile -->
<div class="list-control-filter" data-desktop-filters="toggle">
```

`filters.js` reads the attribute and adds `.filters--desktop-toggle` to the element; the page's CSS uses that class to re-enable the animated show/hide on desktop. Pool Lookup's desktop toggle CSS is in `src/css/pool/pool-list-control.css`; clubs/events would add equivalent rules to `src/css/clubs.css`.

## Megamenu (`src/js/megamenu.js`)

Custom JS replacement for the production React megamenu (from `common.min.js`). Matches production behavior:
- Click to open/close a dropdown
- Mouseleave from the nav items list closes the dropdown (150ms delay to bridge the gap to the overlay, which is a DOM sibling rather than a child of the `<ul>` like in the React version)
- Mouseenter on the overlay cancels the close timer
- Closes on scroll and on click outside the nav

## Dev Environment

Previewing personas, dates and other states is done with URL parameters, read by scripts that load in every build. The old `dev.json` switch and dev-overlay mechanism (`src/_data/devOverlays/`, `src/js/dev/`) were removed on 2026-10-28.

### Simulating the current user and date

**Who's visiting is one URL parameter, `?swimmerid=`, read only by `src/js/persona.js`** (decided 2026-12-28; the test swimmers and their use cases: `docs/test-swimmers.md`, generated by `npm run personas:sheet`). `base.njk` embeds `users`/`membershipTiers` as a JSON data island (`#site-users-data`, with the page's `swimmerId` frontmatter as `data-default-swimmer`), then loads `persona.js` in `<head>`, so it runs before every page script; it sets `window.usmsPersona` (`id`, `user`, `source`, `loggedIn`, `isMember`). Page scripts read that, never the URL or sessionStorage. `current-user.js`, loaded last, applies it to the nav, the Join button, the renewal ribbon and the registration form. Each value is a made-up SwimmerId keying a record in `src/_data/users.json`; everything else about the visitor is on that record (`loggedIn`, `membershipStatus`, `membershipTier`, `clubAdmin`, `eventDirector`, `isLapsed`, `cardExpired`, coach fields, `flogLog`, plus a `testCase` saying what the record is for), as production reads the member record from the login's SwimmerId. To test a case, use the swimmer who has it, or add a record: never add a parameter. `?swimmerid=null` is logged out (the record keyed `null`). A current member has a `membershipTier`, carried only while the membership is current (production's Registered, Renewed or Returned): expired and lapsed swimmers have none. The only non-member roles are club admin and event director, with "L" ids (L plus four characters, as production gives non-member contacts); there's no logged-in visitor without a SwimmerId. Each page's `swimmerId` frontmatter sets its default visitor at build time (`currentUser`/`swimmer` in Nunjucks, both the same object). A `?swimmerid=` is written to `sessionStorage.activeUser`, so it carries forward across navigation in the same tab; an invalid or absent param falls back to sessionStorage, then to the page's default. There is no visible switcher UI. A page with `pinSwimmer: true` skips the sessionStorage step (base.njk marks `#site-users-data` with `data-pin-default`); Swim Tools v4 uses this to always open as Jay Place (KT2JH). `?user=` still works as an alias for the old persona keys (`NEW`, `NEW01`, `STNDRD`, `CLBADM`, …; the table is in `persona.js` and `docs/test-swimmers.md`).

`current-user.js` also patches the meganav Join button (`.menu-item-login-button` on both the desktop and mobile-overlay Join `<li>`, toggling the `.menu-item-login-button--hidden` modifier) — mirrors production's `NavigationRepository.ShouldShowLoginButton`: hidden only when the active persona is `loggedIn: true` **and** `isLapsed: false` (a current, active member); shown for logged-out or lapsed personas, since production keeps Join/Renew visible to lapsed members.

**Club admin association mirrors production's `ClubDashModel.Clubs` (a list, looked up from the club side, not a field on the member):** each club in `src/_data/clubsLocal.json` carries `contact.userKey`, pointing at a test SwimmerId (a `users.json` key). `club-dashboard.js` takes the visitor from `window.usmsPersona` and renders one club button per club whose `contact.userKey` matches, or whose optional `adminUserKeys` array lists the visitor (for admins who aren't the club's contact) — so a swimmer can administer zero, one, or several clubs, and club admin status never depends on the admin's own membership (`contact.isMember` on the club record is independent of membership on the swimmer). Today: `LZ9JG` (Owen Castillo, not a member) administers `PACMS`, `GGA` and `RFS` (multi-club and admin-but-not-a-member cases); `GAT0R` (Kyle Deery, a member) administers `SHARK` via `adminUserKeys` while Renee Calloway is its contact (admin-but-not-the-contact case). `?club=<abbr>` still works as a direct single-club override, bypassing the lookup — useful for testing/snapshotting one club in isolation. Event directors will work the same way from the event side: `docs/event-sanctions-personas-plan.md`.

`/club-central/manage-members.html`'s bulk-registration state works the same way: append `?bulkReg=closed` (or `?bulkReg=open`) — default is open. Resolved by `src/js/bulk-reg-state.js` (non-deferred), carried forward via `sessionStorage.bulkRegState`. Closed adds `body.bulk-reg-closed`, which hides Select All, the checkbox column and the payment section (`src/css/Club/manage-members.css`); the member lookup stays visible in both states.

`/registration/index.html`'s membership-tier date-availability windows work the same way: append `?date=YYYY-MM-DD` (e.g. `?date=2026-07-15`) to simulate a date; omit it to use the real current date. Resolved in `registration.js`'s init, also carried forward via `sessionStorage.activeDate`.

## Branching

`development` is where all work happens, including regenerating and committing visual-regression baselines/reports and production-monitor reports. `master` only ever receives a merge *from* `development` — never the reverse, and never its own independent commits — so the two branches don't end up with parallel, differently-hashed copies of the same change (baseline PNGs and reports are binary/generated, so that kind of drift can't be merged away cleanly). A hotfix genuinely needed on `master` still has to land on `development` first (or get cherry-picked back immediately), otherwise this guarantee breaks and the branches diverge again.

**Exception: the Production Update workflow's bot commits.** `.github/workflows/production-update.yml` commits refreshed `src/vendor/` assets directly to `master`. That's allowed. Bring those commits back with `git checkout development && git pull && git merge origin/master` before the next `development` → `master` merge, so the two branches don't carry diverging copies of those generated files. This exception covers only that workflow's commits. Human commits (including `reports/production-monitor/`) still go to `development` first.

A tracked pre-commit hook enforces this locally: it blocks a plain `git commit` while `master` is checked out (a merge commit — `git merge development` — is let through). One-time setup per clone, since `.git/hooks/` itself isn't tracked by git:

```bash
git config core.hooksPath .githooks
```

Forgot to switch and need to override anyway: `git commit --no-verify`.

## Override Lifecycle

Local overrides in `src/css/` hold two kinds of rules: **fixes** (closing a gap between the mockup and production) and **enhancements** (intentional improvements waiting on dev handoff). Once production ships one, the vendored bundle picks it up on the next `vendor:refresh` and the local rule becomes dead code. Retire it on `development` and merge up like any other change. Don't split the branches by content (e.g. a `master` with overrides removed). A file deleted on only one branch either comes back or conflicts on every `development` → `master` merge.

**Retire, don't delete, and do it one file at a time.** Keeping the code makes it easy to bring back for a later fix or enhancement:
- **Whole file duplicated:** `git mv x.css x.retired.css`, add a `RETIRED <date>` header that names the production bundle, the vendored version and how to restore it, and replace its `<link>` with a Nunjucks `{# Retired ... #}` note.
- **Some rules in a live file duplicated:** comment out just those rules in place, under a `RETIRED <date>` note. A comment can't contain another comment, so remove or rewrite any `/* */` inside the rule first.

- `npm run check:overrides` (needs a current `npm run build`) lists local rules whose selector and declarations the vendored production CSS now already contains. It only counts bundles loaded on every page that loads the local file, and it also lists local CSS files no built page loads. `--partial` adds rules where only some declarations are duplicated. The command reports only and never edits.
- Run it after each Production Update, once you've merged `origin/master` back into `development`.
- **Some duplicates still matter.** Production can override its own copy of a rule later in the cascade, and the local copy, which loads after it, puts the value back. Keep those declarations and put a comment containing "Kept" directly above them, saying why. The check skips anything marked that way.
- A match is a candidate, not proof. Retire it, then run the full visual suite against localhost (`PW_BASE_URL=http://localhost:8080`). An unchanged baseline confirms production absorbed the rule.
- When writing an override, say in its source comment whether it's a fix or an enhancement and cite the production file and line (see "Building Production Page Mockups" rule 5), so whoever retires it knows what it was for.

## Deployment

GitHub Actions deploys `_site/` to `gh-pages` on push to `master`. To ship what's on `development`: `git checkout master && git merge development && git push`.

## Custom Skills

| Skill | Command | Purpose |
|---|---|---|
| Mockup | `/mockup [url]` | Build a mockup of a production page. Pass a URL to auto-fetch, or paste markup when prompted. Strips noise, diffs against any existing local version, asks for target path, then builds. |
| Snapshot | `/snapshot [/path/to/page]` | Build and deploy a finished page as an immutable Netlify alias, then update `snapshot-registry.json` and commit. The index page auto-generates from the registry — no separate link step needed. |
| Audit | `/audit [/path/to/page]` | Bidirectional structural audit of a local Nunjucks page against its production JSX. Finds gaps (production has, we don't), extras (we have, production doesn't), suspect CSS overrides, and JS selector drift. |
| Compare | `/compare [path-a] [path-b]` | Bidirectional structural diff between two local mockup pages. Finds class, attribute, and hierarchy differences without a production source of truth. |
| Commit | `/commit` | Review uncommitted changes, group into logical commits with messages, and commit immediately |
