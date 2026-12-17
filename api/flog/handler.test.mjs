// FLOG API tests: node --test api/ (npm run test:api)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from './handler.mjs';
import { memoryStore } from './stores.mjs';

const TODAY = '2026-11-07';
const seed = {
  anchor: '2026-11-01',
  swimmers: {
    KT2JH: {
      preferences: { UserDefaultView: 'month', UserDefaultCourse: 'SCY', UserDefaultDistance: 'Y' },
      prior: { NumSessions: 10, TotalMinutes: 600, TotalYards: 30000 },
      firstLogDate: '2012-01-09',
      events: { gtd: { SignedUp: true, GoalMiles: 300 } },
      pastEvents: [
        { EventID: 'gtd', Year: 2024, GoalMiles: 250, Miles: 262.4 },
        { EventID: 'vc', Year: 2025 },
        { EventID: 'gtd', Year: 2025, GoalMiles: 300, Miles: 288.1 }
      ],
      entries: [
        { EntryID: 1, Date: '2026-10-30', RawDistance: 3000, RawDistanceUnit: 'Y', RawDistanceCourse: 'SCY', DistanceYards: 3000, DurationMinutes: 60, Details: '' },
        { EntryID: 2, Date: '2026-10-31', RawDistance: 1, RawDistanceUnit: 'mi', RawDistanceCourse: 'OW', DistanceYards: 1760, DurationMinutes: 35, Details: 'Lake' }
      ]
    }
  }
};

function api(options = {}) {
  const handle = createHandler({ store: memoryStore(), seed, origins: ['https://j-place.github.io'], today: () => TODAY, ...options });
  return (method, path, { body, visitor = 'visitor-0001', swimmer = 'KT2JH', headers = {} } = {}) =>
    handle(new Request('http://localhost' + path, {
      method,
      headers: { 'X-Flog-Visitor': visitor, 'X-Flog-Swimmer': swimmer, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
    }));
}

const swim = over => ({ Date: '2026-11-06', RawDistance: 2000, RawDistanceUnit: 'M', RawDistanceCourse: 'LCM', DurationMinutes: 45, Details: 'Test', ...over });

test('starts from the seed, moved forward to today', async () => {
  const call = api();
  const res = await call('GET', '/api/flog/entries?from=2026-11-01&to=2026-11-30');
  assert.equal(res.status, 200);
  const entries = await res.json();
  // anchor 11-01 → today 11-07: six days later
  assert.deepEqual(entries.map(e => e.Date), ['2026-11-05', '2026-11-06']);
  assert.equal((await (await call('GET', '/api/flog/preferences')).json()).UserDefaultView, 'month');
});

test('logs a swim: the server sets EntryID and DistanceYards', async () => {
  const call = api();
  const res = await call('POST', '/api/flog/entries', { body: swim({ RawDistance: 1.2, RawDistanceUnit: 'mi', RawDistanceCourse: 'OW', Intensity: 7, EntryID: 999, DistanceYards: 1 }) });
  assert.equal(res.status, 201);
  const saved = await res.json();
  assert.equal(saved.EntryID, 3);
  assert.equal(saved.DistanceYards, 2112);
  assert.equal(saved.Intensity, 7);
  const back = await call('GET', '/api/flog/entries/3');
  assert.deepEqual(await back.json(), saved);
});

test('meters convert to yards', async () => {
  const saved = await (await api()('POST', '/api/flog/entries', { body: swim() })).json();
  assert.equal(saved.DistanceYards, 2187.23);
});

test('says what is wrong with a swim', async () => {
  const res = await api()('POST', '/api/flog/entries', { body: { Date: '2026-12-25', RawDistance: -1, RawDistanceUnit: 'km', RawDistanceCourse: 'Lake', DurationMinutes: 1.5, Intensity: 11 } });
  assert.equal(res.status, 400);
  const fields = (await res.json()).problems.map(p => p.field).sort();
  assert.deepEqual(fields, ['Date', 'DurationMinutes', 'Intensity', 'RawDistance', 'RawDistanceCourse']);
});

test('a pool swim is in its own unit; open water in any', async () => {
  const call = api();
  const bad = await call('POST', '/api/flog/entries', { body: swim({ RawDistanceCourse: 'SCY', RawDistanceUnit: 'mi', RawDistance: 1 }) });
  assert.equal(bad.status, 400);
  assert.deepEqual((await bad.json()).problems, [{ field: 'RawDistanceUnit', message: 'A SCY swim is in yards.' }]);
  assert.equal((await call('POST', '/api/flog/entries', { body: swim({ RawDistanceCourse: 'LCM', RawDistanceUnit: 'Y' }) })).status, 400);
  assert.equal((await call('POST', '/api/flog/entries', { body: swim({ RawDistanceCourse: 'OW', RawDistanceUnit: 'M' }) })).status, 201);
});

test('other activities: no course or stroke, distance optional and in their units', async () => {
  const call = api();
  const run = await (await call('POST', '/api/flog/entries', { body: { Date: '2026-11-06', ActivityType: 3, RawDistance: 5, RawDistanceUnit: 'km', RawDistanceCourse: 'SCY', Stroke: 'Free', DurationMinutes: 28, HeartRate: 148 } })).json();
  assert.equal(run.ActivityType, 3);
  assert.equal(run.RawDistanceCourse, undefined);
  assert.equal(run.Stroke, undefined);
  assert.equal(run.DistanceYards, 5468.07);
  assert.equal(run.HeartRate, 148);
  const weights = await (await call('POST', '/api/flog/entries', { body: { Date: '2026-11-06', ActivityType: 2, DurationMinutes: 40, Weight: 172.5 } })).json();
  assert.equal(weights.DistanceYards, 0);
  assert.equal(weights.Weight, 172.5);
  const bad = await call('POST', '/api/flog/entries', { body: { Date: '2026-11-06', ActivityType: 3, RawDistance: 5, RawDistanceUnit: 'Y', DurationMinutes: 28, HeartRate: 20, Weight: 10 } });
  assert.deepEqual((await bad.json()).problems.map(p => p.field).sort(), ['HeartRate', 'RawDistanceUnit', 'Weight']);
  assert.equal((await call('POST', '/api/flog/entries', { body: { Date: '2026-11-06', ActivityType: 99, DurationMinutes: 10 } })).status, 400);
  assert.equal((await call('POST', '/api/flog/entries', { body: { Date: '2026-11-06', ActivityType: 7, RawDistance: 2, RawDistanceUnit: 'mi', DurationMinutes: 10 } })).status, 400);
});

test('allows tomorrow (a swimmer ahead of the server’s time zone), not later', async () => {
  const call = api();
  assert.equal((await call('POST', '/api/flog/entries', { body: swim({ Date: '2026-11-08' }) })).status, 201);
  assert.equal((await call('POST', '/api/flog/entries', { body: swim({ Date: '2026-11-09' }) })).status, 400);
});

test('edits and deletes a swim', async () => {
  const call = api();
  const put = await call('PUT', '/api/flog/entries/1', { body: swim({ DurationMinutes: 50 }) });
  assert.equal(put.status, 200);
  assert.equal((await put.json()).EntryID, 1);
  assert.equal((await call('DELETE', '/api/flog/entries/1')).status, 204);
  assert.equal((await call('GET', '/api/flog/entries/1')).status, 404);
  assert.equal((await call('DELETE', '/api/flog/entries/1')).status, 404);
});

test('pages the list newest first, never splitting a day', async () => {
  const call = api();
  await call('POST', '/api/flog/entries', { body: swim({ Date: '2026-11-05' }) });
  const first = await (await call('GET', '/api/flog/entries?limit=1')).json();
  // 11-06 seed swim; then 11-05 has two (seed + new), kept together
  assert.deepEqual(first.entries.map(e => e.Date), ['2026-11-06']);
  assert.equal(first.hasMore, true);
  const second = await (await call('GET', '/api/flog/entries?limit=1&before=' + first.nextBefore)).json();
  assert.deepEqual(second.entries.map(e => e.Date), ['2026-11-05', '2026-11-05']);
  assert.equal(second.hasMore, false);
  assert.equal(second.nextBefore, null);
});

test('totals: month, year, lifetime with what came before', async () => {
  const t = await (await api()('GET', '/api/flog/totals?date=2026-11-07')).json();
  assert.deepEqual(t.month, { NumSessions: 2, TotalMinutes: 95, TotalYards: 4760, Other: { NumSessions: 0, TotalMinutes: 0 } });
  assert.equal(t.lifetime.NumSessions, 12);
  assert.equal(t.lifetime.TotalYards, 34760);
  assert.equal(t.firstLogDate, '2012-01-09');
});

test('totals: swims, and other workouts apart', async () => {
  const call = api();
  await call('POST', '/api/flog/entries', { body: { Date: '2026-11-06', ActivityType: 5, RawDistance: 20, RawDistanceUnit: 'mi', DurationMinutes: 70 } });
  const t = await (await call('GET', '/api/flog/totals?date=2026-11-07')).json();
  assert.deepEqual(t.month, { NumSessions: 2, TotalMinutes: 95, TotalYards: 4760, Other: { NumSessions: 1, TotalMinutes: 70 } });
});

test('events: Bonfire’s shape, current and available, then past years', async () => {
  const call = api();
  const { current, available, past } = await (await call('GET', '/api/flog/events')).json();
  assert.deepEqual(current, [
    { EventID: 26, EventTitle: '2026 Go The Distance', EventResultsURL: 'https://www.usms.org/events/fitness-events', GoalRawDistance: 300, GoalUnit: 'mi', Series: 'gtd' }
  ]);
  assert.deepEqual(available.map(e => e.EventID), [126, 226, 326, 426]);
  assert.deepEqual(available[0], { EventID: 126, EventTitle: '2026 Swim the Nile', EventResultsURL: 'https://www.usms.org/events/fitness-events', GoalRawDistance: 4132, GoalUnit: 'mi', Series: 'nile', Removed: false });
  assert.deepEqual([available[3].GoalRawDistance, available[3].GoalUnit], [null, null]);
  // Newest first, then in the events' order; a distance event's result in yards
  assert.deepEqual(past.map(p => p.EventID), [25, 425, 24]);
  assert.equal(past[0].EventTitle, '2025 Go The Distance');
  assert.equal(past[0].TotalYards, 507056);
  assert.equal(past[1].TotalYards, undefined);
});

test('events: sign up, remove yourself, re-enter', async () => {
  const call = api();
  const nile = await call('PUT', '/api/flog/events/126', { body: { SignedUp: true } });
  assert.equal((await nile.json()).EventID, 126);
  assert.equal((await call('PUT', '/api/flog/events/26', { body: { SignedUp: true, GoalRawDistance: 0 } })).status, 400);
  assert.equal((await call('PUT', '/api/flog/events/25', { body: { SignedUp: true } })).status, 404);
  assert.equal((await call('PUT', '/api/flog/events/gtd', { body: { SignedUp: true } })).status, 404);
  // Removed keeps the goal, so Re-enter can offer it
  const left = await (await call('PUT', '/api/flog/events/26', { body: { SignedUp: false } })).json();
  assert.deepEqual([left.Removed, left.GoalRawDistance], [true, 300]);
  // A goal from USMS's list can have a fraction
  await call('PUT', '/api/flog/events/26', { body: { SignedUp: true, GoalRawDistance: 365.25 } });
  const view = await (await call('GET', '/api/flog/events')).json();
  assert.deepEqual(view.current.map(e => [e.EventID, e.GoalRawDistance]), [[26, 365.25], [126, 4132]]);
  // Never in: not removed
  const vc = await (await call('PUT', '/api/flog/events/426', { body: { SignedUp: false } })).json();
  assert.equal(vc.Removed, false);
  // Another swimmer, with no sign-ups or past events in the seed
  const none = await (await call('GET', '/api/flog/events', { swimmer: 'SHARK' })).json();
  assert.deepEqual([none.current, none.past], [[], []]);
  assert.equal(none.available.length, 5);
});

test('gtd-awards: this year’s milestone awards, and last year’s until January 15', async () => {
  const awardsOn = async (today, steps = async () => {}, swimmer = 'KT2JH') => {
    const call = api({ today: () => today });
    await steps(call);
    return (await call('GET', '/api/flog/gtd-awards', { swimmer })).json();
  };
  const fifty = date => swim({ Date: date, RawDistance: 50, RawDistanceUnit: 'mi', RawDistanceCourse: 'OW' });

  // November: this year only, nothing earned yet
  let view = await awardsOn(TODAY);
  assert.deepEqual(view.years.map(y => [y.year, y.eventId, y.logging]), [[2026, 26, true]]);
  assert.deepEqual(view.years[0].awards[0], {
    miles: 50, title: '50-mile award', items: '50-mile cap and other items',
    url: 'https://www.usms.org/gothedistance', earned: false, earnedDate: null
  });
  assert.deepEqual([view.logBy, view.askBy, view.contact.email], ['01-10', '01-15', 'events@usmastersswimming.org']);

  // 50 miles today earns the 50-mile award, on today's date
  view = await awardsOn(TODAY, call => call('POST', '/api/flog/entries', { body: fifty(TODAY) }));
  assert.deepEqual(view.years[0].awards.map(a => [a.miles, a.earned, a.earnedDate]),
    [[50, true, '11/07'], [100, false, null], [250, false, null], [500, false, null]]);

  // January 5: both years, last year's still logging, and a December swim
  // logged now counts toward it
  view = await awardsOn('2027-01-05', call => call('POST', '/api/flog/entries', { body: fifty('2026-12-20') }));
  assert.deepEqual(view.years.map(y => [y.year, y.logging]), [[2027, true], [2026, true]]);
  assert.deepEqual(view.years[1].awards[0].earnedDate, '12/20');
  assert.equal(view.years[0].awards[0].earned, false);

  // January 12: last year's still shows, no longer logging
  view = await awardsOn('2027-01-12');
  assert.deepEqual(view.years.map(y => [y.year, y.logging]), [[2027, true], [2026, false]]);

  // January 16: this year's only
  view = await awardsOn('2027-01-16');
  assert.deepEqual(view.years.map(y => y.year), [2027]);

  // Out of Go the Distance now, but in it last year (a past event): last
  // year's in January; not in it either year: none
  const out = call => call('PUT', '/api/flog/events/27', { body: { SignedUp: false } });
  assert.deepEqual((await awardsOn('2026-01-08', call => call('PUT', '/api/flog/events/26', { body: { SignedUp: false } }))).years.map(y => y.year), [2025]);
  assert.deepEqual((await awardsOn('2027-01-08', out)).years, []);
  assert.deepEqual((await awardsOn(TODAY, async () => {}, 'SHARK')).years, []);
});

test('gtd-progress: this year’s swims against the goal, and the milestones', async () => {
  const call = api();
  let [gtd] = await (await call('GET', '/api/flog/gtd-progress')).json();
  assert.deepEqual(gtd, {
    eventId: 26, eventTitle: '2026 Go The Distance', eventResultsURL: 'https://www.usms.org/events/fitness-events',
    totalYards: 4760, goalYards: 528000, goalRawDistance: 300, goalUnit: 'mi',
    latestMilestone: null, nextMilestone: { title: '50 Miles', distanceYards: 88000 }
  });
  // 50 miles of open water today passes the first milestone
  await call('POST', '/api/flog/entries', { body: swim({ Date: TODAY, RawDistance: 50, RawDistanceUnit: 'mi', RawDistanceCourse: 'OW' }) });
  // Other activities don't count
  await call('POST', '/api/flog/entries', { body: { Date: TODAY, ActivityType: 3, RawDistance: 10, RawDistanceUnit: 'mi', DurationMinutes: 90 } });
  [gtd] = await (await call('GET', '/api/flog/gtd-progress')).json();
  assert.equal(gtd.totalYards, 92760);
  assert.deepEqual(gtd.latestMilestone, { title: '50 Miles', date: '11/07' });
  assert.deepEqual(gtd.nextMilestone, { title: '100 Miles', distanceYards: 176000 });
  // A challenge, and a goal off USMS's list is a milestone too
  await call('PUT', '/api/flog/events/26', { body: { SignedUp: true, GoalRawDistance: 75 } });
  await call('PUT', '/api/flog/events/226', { body: { SignedUp: true } });
  const rows = await (await call('GET', '/api/flog/gtd-progress')).json();
  assert.deepEqual(rows.map(r => [r.eventId, r.nextMilestone.title]), [[26, '75 Miles'], [226, '100 Miles']]);
  // A challenge counts every swim ever logged, the legacy log's included
  assert.equal(rows[1].totalYards, 30000 + 92760);
  assert.deepEqual(rows[1].latestMilestone, { title: '50 Miles', date: '11/07/2026' });
  assert.deepEqual(await (await call('GET', '/api/flog/gtd-progress', { swimmer: 'SHARK' })).json(), []);
});

test('monthly-progress: twelve months of this year’s swims', async () => {
  const call = api();
  const rows = await (await call('GET', '/api/flog/monthly-progress?eventId=26')).json();
  assert.equal(rows.length, 12);
  assert.deepEqual(rows[0], { Month: 1, MonthName: 'January', TotalYards: 0 });
  assert.deepEqual(rows[10], { Month: 11, MonthName: 'November', TotalYards: 4760 });
  assert.equal((await call('GET', '/api/flog/monthly-progress?eventId=426')).status, 400);
  assert.equal((await call('GET', '/api/flog/monthly-progress')).status, 400);
});

test('each visitor has their own copy, and reset brings back the seed', async () => {
  const call = api();
  await call('DELETE', '/api/flog/entries/1', { visitor: 'visitor-aaaa' });
  assert.equal((await call('GET', '/api/flog/entries/1', { visitor: 'visitor-bbbb' })).status, 200);
  assert.equal((await call('GET', '/api/flog/entries/1', { visitor: 'visitor-aaaa' })).status, 404);
  assert.equal((await call('POST', '/api/flog/reset', { visitor: 'visitor-aaaa' })).status, 204);
  assert.equal((await call('GET', '/api/flog/entries/1', { visitor: 'visitor-aaaa' })).status, 200);
});

test('X-Flog-Empty: the first-time state, kept apart from the sample log', async () => {
  const call = api();
  const empty = await (await call('GET', '/api/flog/totals', { headers: { 'X-Flog-Empty': '1' } })).json();
  assert.equal(empty.lifetime.NumSessions, 0);
  assert.equal(empty.firstLogDate, null);
  const full = await (await call('GET', '/api/flog/totals')).json();
  assert.equal(full.lifetime.NumSessions, 12);
});

test('preferences: saved, and checked', async () => {
  const call = api();
  const ok = await call('PUT', '/api/flog/preferences', { body: { WorkoutsPublic: true, MeasurementsPublic: 0, UserDefaultView: 'week', UserDefaultCourse: 'OW', UserDefaultDistance: 'mi' } });
  assert.deepEqual(await ok.json(), { WorkoutsPublic: 1, MeasurementsPublic: 0, UserDefaultView: 'week', UserDefaultCourse: 'OW', UserDefaultDistance: 'mi' });
  const bad = await call('PUT', '/api/flog/preferences', { body: { UserDefaultView: 'list', UserDefaultCourse: 'SCY', UserDefaultDistance: 'Y' } });
  assert.equal(bad.status, 400);
});

test('who is asking, and safe keys', async () => {
  const call = api();
  assert.equal((await call('GET', '/api/flog/preferences', { swimmer: '' })).status, 401);
  assert.equal((await call('GET', '/api/flog/preferences', { visitor: '../../etc' })).status, 400);
  assert.equal((await call('GET', '/api/flog/preferences', { swimmer: '../x' })).status, 401);
  // A member with no sample log starts empty
  assert.deepEqual(await (await call('GET', '/api/flog/entries?from=2026-01-01&to=2026-12-31', { swimmer: 'SHARK' })).json(), []);
});

test('bad requests', async () => {
  const call = api();
  assert.equal((await call('POST', '/api/flog/entries', { body: 'not json' })).status, 400);
  assert.equal((await call('POST', '/api/flog/entries', { body: 'x'.repeat(20000) })).status, 413);
  assert.equal((await call('GET', '/api/flog/entries?from=2026-11-01')).status, 400);
  assert.equal((await call('GET', '/api/flog/nothing')).status, 404);
  assert.equal((await call('PATCH', '/api/flog/entries')).status, 405);
});

test('CORS: allowed origins only, and preflight', async () => {
  const call = api();
  const pre = await call('OPTIONS', '/api/flog/entries', { headers: { Origin: 'https://j-place.github.io' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'https://j-place.github.io');
  assert.match(pre.headers.get('Access-Control-Allow-Headers'), /X-Flog-Visitor/);
  const other = await call('GET', '/api/flog/preferences', { headers: { Origin: 'https://example.com' } });
  assert.equal(other.headers.get('Access-Control-Allow-Origin'), null);
});
