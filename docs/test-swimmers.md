# Test swimmers

Who's visiting a prototype page is one URL parameter, `?swimmerid=`. Its value is a test swimmer's SwimmerId, and everything else about the visitor comes from that swimmer's record in `src/_data/users.json`: logged in or not, membership status, tier, event license, club admin, event director, coach, payment card and log. That's how production works too: the login gives the SwimmerId, and the SwimmerId fetches the member record.

- **`?swimmerid=null`** is the logged-out visitor (the record keyed `null`).
- **Every other value looks like a real SwimmerId** (five characters). The use-case swimmers are made up. The named swimmers' race history comes from published results ([race-tools.md](race-tools.md)). To test a case, pick the swimmer who has it (table below). To test a case nobody has, add a record; don't add a parameter.
- **Non-members** are the expired and lapsed members, plus the two non-member roles, club admin and event director. Those two have "L" ids (L plus four characters), as production gives non-member contacts. There's no logged-in visitor without a SwimmerId (decided 2026-12-28).
- **With no parameter**, a page uses the swimmer saved for the tab (`sessionStorage.activeUser`, set by the last `?swimmerid=`), else its own default (`swimmerId` in its frontmatter). A page with `pinSwimmer: true` skips the saved swimmer.
- **`src/js/persona.js` is the only code that reads the parameter.** It runs in `<head>` on every page and sets `window.usmsPersona` (`id`, `user`, `loggedIn`, `isMember`); page scripts read that, never the URL. A current member is a record with a `membershipTier`: records carry one only while the membership is current (production's Registered, Renewed or Returned).

Page parameters that aren't about the visitor are unchanged: `?club=`, `?bulkReg=`, registration's `?date=`, Training Plan Generator's plan settings, `?swimtools=api`, the Fitness Log's `?empty=1`.

## The test swimmers

Generated from the data by `npm run personas:sheet`, which also writes [test-swimmers.csv](test-swimmers.csv) for Excel or Google Sheets. Rerun it after changing `users.json`, `clubsLocal.json` or `raceHistory.json`, and don't edit the table by hand.

<!-- BEGIN test-swimmers (npm run personas:sheet) -->
| SwimmerId | URL | Use case | Name | Logged in | Membership status | Current member | Tier | Event license | Club admin | Event director | Coach | Payment card expired | Race history | Fitness Log | Swim Tools |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `null` | `?swimmerid=null` | Logged out |  | No |  | No |  |  | No | No | No | No | No | No (not a member) | Preview with Log in |
| `KT2JH` | `?swimmerid=KT2JH` | Member, Standard with event license, with race history and a log (most pages' default) | Jay Place | Yes | Renewed | Yes | Standard | Yes | No | No | No | No | Yes | Sample swims, up to yesterday | Full tools |
| `GAT0R` | `?swimmerid=GAT0R` | Member, Plus, and club admin of SHARK (not its contact); race history in meters | Kyle Deery | Yes | Renewed | Yes | Plus | No | SHARK | No | No | No | Yes | Sample swims, up to yesterday | Full tools |
| `SHARK` | `?swimmerid=SHARK` | Member, Standard, with race history | Rick Walker | Yes | Renewed | Yes | Standard | No | No | No | No | No | Yes | Sample swims, up to yesterday | Full tools |
| `RDS0X` | `?swimmerid=RDS0X` | Member, Standard, with race history | Tracy Grilli | Yes | Renewed | Yes | Standard | No | No | No | No | No | Yes | Sample swims, up to yesterday | Full tools |
| `VM5P5` | `?swimmerid=VM5P5` | Member, Standard, with race history | Colton Martin | Yes | Renewed | Yes | Standard | No | No | No | No | No | Yes | Sample swims, up to yesterday | Full tools |
| `08FHJ` | `?swimmerid=08FHJ` | Member, Standard, with race history | Onshalee Promchitmart | Yes | Renewed | Yes | Standard | No | No | No | No | No | Yes | Sample swims, up to yesterday | Full tools |
| `9EEH3` | `?swimmerid=9EEH3` | Member, Standard | Alex Rivera | Yes | Renewed | Yes | Standard | No | No | No | No | No | No | Sample swims, up to yesterday | Full tools |
| `ZH4RG` | `?swimmerid=ZH4RG` | Member, Standard with event license | Taylor Nguyen | Yes | Renewed | Yes | Standard | Yes | No | No | No | No | No | Sample swims, up to yesterday | Full tools |
| `B5YAJ` | `?swimmerid=B5YAJ` | Member, Plus | Riley Chen | Yes | Renewed | Yes | Plus | No | No | No | No | No | No | Sample swims, up to yesterday | Full tools |
| `Z5NHV` | `?swimmerid=Z5NHV` | Member, Year Plus | Jordan Blake | Yes | Renewed | Yes | Year Plus | No | No | No | No | No | No | Sample swims, up to yesterday | Full tools |
| `Z34YE` | `?swimmerid=Z34YE` | Member, Year Plus with event license | Casey Brooks | Yes | Renewed | Yes | Year Plus | Yes | No | No | No | No | No | Sample swims, up to yesterday | Full tools |
| `VE5DG` | `?swimmerid=VE5DG` | Expired member (former member, membership not renewed) | Sam Jordan | Yes | Expired | No |  |  | No | No | No | No | No | No (not a member) | Preview with Join |
| `J5SZJ` | `?swimmerid=J5SZJ` | Lapsed member | Jamie Lindqvist | Yes | Lapsed | No |  |  | No | No | No | No | No | No (not a member) | Preview with Join |
| `F4935` | `?swimmerid=F4935` | Member, coach (self-identified and certified), no race history | Bob Coach | Yes | Renewed | Yes | Standard | No | No | No | Certified | No | No | Sample swims, up to yesterday | Full tools |
| `2GH2E` | `?swimmerid=2GH2E` | Member whose auto-renew payment card has expired | Pat Okafor | Yes | Renewed | Yes | Standard | No | No | No | No | Yes | No | Sample swims, up to yesterday | Full tools |
| `KMFW5` | `?swimmerid=KMFW5` | Member with no Fitness Log entries and no race results | Robin Ellery | Yes | Renewed | Yes | Standard | No | No | No | No | No | No | Empty | Full tools |
| `D9CBT` | `?swimmerid=D9CBT` | Member with race results but no Fitness Log entries | Kendall Price | Yes | Renewed | Yes | Standard | No | No | No | No | No | Yes | Empty | Full tools |
| `85HXA` | `?swimmerid=85HXA` | Member with Fitness Log entries but no race results (has never competed) | Drew Halloran | Yes | Renewed | Yes | Standard | No | No | No | No | No | No | Sample swims, up to yesterday | Full tools |
| `4QPW7` | `?swimmerid=4QPW7` | Member who logged swims and other workouts, but none in the last 6 weeks; no race results | Quinn Marsh | Yes | Renewed | Yes | Standard | No | No | No | No | No | No | Older swims only (last 75+ days ago) | Full tools |
| `LZ9JG` | `?swimmerid=LZ9JG` | Club admin, not a member (PACMS, GGA and RFS) | Owen Castillo | Yes | None (non-member) | No |  |  | PACMS, GGA, RFS | No | No | No | No | No (not a member) | Preview with Join |
| `L4B99` | `?swimmerid=L4B99` | Event director, not a member | Corey Halvorsen | Yes | None (non-member) | No |  |  | No | Yes | No | No | No | No (not a member) | Preview with Join |
<!-- END test-swimmers -->

The named swimmers (`KT2JH`, `GAT0R`, `SHARK`, `RDS0X`, `VM5P5`, `08FHJ`) carry race history and a log, and pages default to them. The others each stand for one case.

## Old persona keys

`?user=` still works for old links and screenshots, as an alias:

| Old `?user=` | Now `?swimmerid=` |
|---|---|
| `NEW` | `null` |
| `NEW01`, `NONMEMBER` | `VE5DG` (expired member) |
| `STNDRD` | `9EEH3` |
| `EVTLIC` | `ZH4RG` |
| `YRPLUS` | `Z5NHV` |
| `YRPLIC` | `Z34YE` |
| `COACH` | `F4935` |
| `NOFLOG` | `KMFW5` |
| `CLBADM`, `CLUBADMINONLY` | `LZ9JG` (club admin, not a member) |

Any other old key (`KT2JH`, `GAT0R`, …) was already its SwimmerId. The aliases live in `persona.js`; remove them once nothing links to the old keys (the visual tests' registration page still uses `?user=NEW`, so its baseline keeps its name).

## Adding a test swimmer

1. Add a record to `users.json`, keyed by a made-up SwimmerId: five characters, letters and digits, or "L" plus four for a non-member contact. Check it isn't already used anywhere in `src/_data/`. Give it a `testCase` (what it's for), `membershipStatus` (`Registered`, `Renewed`, `Returned`, `Expired`, `Lapsed`, or `null` for a non-member contact) and a `membershipTier` only if the membership is current.
2. Club admin: add its id to a club's `contact.userKey` or `adminUserKeys` in `clubsLocal.json`.
3. A member gets a sample Fitness Log: run `npm run flog:seed` (`"flogLog": false` for none, `"flogStopDaysAgo": 75` for a log that stopped 75 days ago).
4. Run `npm run personas:sheet`.

Test data is made up, but a made-up SwimmerId could still match a real member's. Before these ids reach production systems or the dev team's test data, have them checked against the membership database.

## Production fields the records stand in for

From a read-only review of the Sitecore code (2026-12-28):

| Record field | Production |
|---|---|
| `loggedIn` | Sitecore login |
| `swimmerId` | SwimmerId on the Sitecore user profile; "L…" for a non-member club or event contact |
| `membershipStatus` | MembershipStatus: Registered, Renewed or Returned is current; Expired and Lapsed aren't |
| `membershipTier` | No single field: UsmsPlus, YearPlus and EligibleToCompete (the event license) are separate flags |
| `clubAdmin` | Club contact or editor, looked up from the club side by SwimmerId |
| `eventDirector` | The event's director or pending director, matched by SwimmerId (not yet used by Event Central: [event-sanctions-personas-plan.md](event-sanctions-personas-plan.md)) |
| `isLapsed` | Not a member field in production (a registration-session flag); here, true for the expired and lapsed swimmers |
| `cardExpired` | The auto-renew payment card has expired, whatever the membership status |
| `coachSelfIdentified`, `coachCertification` | Self-identified coach; certification levels. Production's Designated Coach isn't modeled yet |
