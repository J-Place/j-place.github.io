// FLOG mockup: the pages. Each repeated thing has one render function that
// takes data and returns its HTML (renderWorkout, renderDay, renderWeek,
// renderMonth, renderTotals, renderWorkoutForm, renderEvents, renderEvent,
// renderPastEvent, renderMonthlyProgress, renderAwards, renderGtdCard,
// renderPreferences):
// each is meant to become one React component. Data only ever comes from
// flog-api.js (window.FlogApi), in the Fitness Log's own field names.
(function () {
  'use strict';

  var root = document.querySelector('[data-flog-page]');
  if (!root) return;
  var app = root.querySelector('[data-flog-app]');
  var PAGE = root.getAttribute('data-flog-page');
  // FLOG's own URL, from the page (snapshots rewrite it)
  var ROOT = root.getAttribute('data-flog-root');
  var params = new URLSearchParams(location.search);
  var api = window.FlogApi;

  // ---------- Who's visiting (the ?user= persona, as current-user.js) ----------

  var USERS = {};
  try {
    USERS = JSON.parse(document.getElementById('site-users-data').textContent).users;
  } catch (e) {}
  function swimmerId() {
    var id = params.get('user');
    try {
      if (!(id && USERS[id])) id = sessionStorage.getItem('activeUser');
    } catch (e) {}
    return id && USERS[id] ? id : root.getAttribute('data-default-persona');
  }
  var SWIMMER = swimmerId();
  var USER = USERS[SWIMMER] || {};
  var EMPTY = params.get('empty') === '1';
  // Swim Tools' Stroke Check lives in Training Plans, on the same site (in
  // Workout Generator until 2026-12-18)
  var STROKE_CHECK_URL = '/fitness-and-training/training-plans/';
  api.use(SWIMMER, { empty: EMPTY });

  // ---------- Words ----------

  var COURSES = [
    { id: 'SCY', label: 'SCY', name: 'Short course yards' },
    { id: 'SCM', label: 'SCM', name: 'Short course meters' },
    { id: 'LCM', label: 'LCM', name: 'Long course meters' },
    { id: 'OW', label: 'Open water', name: 'Open water' },
    { id: 'Other', label: 'Other', name: 'Other' }
  ];
  var UNITS = [
    { id: 'Y', label: 'yd', name: 'Yards' },
    { id: 'M', label: 'm', name: 'Meters' },
    { id: 'mi', label: 'mi', name: 'Miles' },
    { id: 'km', label: 'km', name: 'Kilometers' }
  ];
  // Totals' unit (UserDefaultDistance): a swimmer's, so no km
  var TOTALS_UNITS = UNITS.slice(0, 3);
  // The legacy FLOG's activities, by its own ids (ActivityType), Swimming
  // first and the rest A to Z, as api/flog/core.mjs. `units`: the distance
  // units an activity offers (its distance is optional); none, time only.
  var SWIMMING = 1;
  // icon: its Lucide icon (Icons.njk's act- symbols), for the month on phones
  var ACTIVITIES = [
    { id: 1, name: 'Swimming', icon: 'waves' },
    { id: 25, name: 'Barre', icon: 'music-2' },
    { id: 19, name: 'Canoeing', units: ['M', 'km', 'mi'], icon: 'sailboat' },
    { id: 18, name: 'Cross-Country Skiing', units: ['mi', 'km'], icon: 'snowflake' },
    { id: 5, name: 'Cycling', units: ['mi', 'km'], icon: 'bike' },
    { id: 12, name: 'Dancing', icon: 'music' },
    { id: 17, name: 'Downhill Skiing', icon: 'mountain-snow' },
    { id: 13, name: 'Elliptical', icon: 'orbit' },
    { id: 24, name: 'Hiking', units: ['mi', 'km'], icon: 'mountain' },
    { id: 20, name: 'Kayaking', units: ['M', 'km', 'mi'], icon: 'sailboat' },
    { id: 15, name: 'Lawn Mowing', icon: 'sprout' },
    { id: 9, name: 'Other', icon: 'activity' },
    { id: 8, name: 'Pilates', icon: 'accessibility' },
    { id: 22, name: 'Rowing', units: ['M', 'km', 'mi'], icon: 'ship' },
    { id: 3, name: 'Running', units: ['mi', 'km'], icon: 'footprints' },
    { id: 16, name: 'Snowshoeing', units: ['mi', 'km'], icon: 'trees' },
    { id: 6, name: 'Spinning', icon: 'disc-3' },
    { id: 14, name: 'Stairs', icon: 'chevrons-up' },
    { id: 21, name: 'Stand-Up Paddleboarding', units: ['M', 'km', 'mi'], icon: 'sailboat' },
    { id: 23, name: 'Steps', icon: 'step-forward' },
    { id: 4, name: 'Walking', units: ['mi', 'km'], icon: 'person-standing' },
    { id: 2, name: 'Weights', icon: 'dumbbell' },
    { id: 7, name: 'Yoga', icon: 'flower-2' }
  ];
  function activityOf(id) {
    return ACTIVITIES.filter(function (a) { return a.id === id; })[0] || ACTIVITIES[0];
  }
  // An entry without an ActivityType is a swim (it was logged before
  // other activities, or by another tool)
  function isSwim(e) {
    return (e.ActivityType == null ? SWIMMING : e.ActivityType) === SWIMMING;
  }
  var STROKES = ['Free', 'Back', 'Breast', 'Fly', 'IM', 'Mixed'];
  var INTENSITY_WORDS = { 1: 'Very easy', 2: 'Very easy', 3: 'Easy', 4: 'Easy', 5: 'Moderate', 6: 'Moderate', 7: 'Hard', 8: 'Hard', 9: 'Very hard', 10: 'Max' };
  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function courseOf(id) {
    return COURSES.filter(function (c) { return c.id === id; })[0] || { id: id, label: id, name: id };
  }
  function unitOf(id) {
    return UNITS.filter(function (u) { return u.id === id; })[0] || UNITS[0];
  }

  // ---------- Helpers ----------

  // Swimmers type their own comments: never put them into HTML unescaped
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function icon(name, cls) {
    return '<svg class="flog-icon' + (cls ? ' ' + cls : '') + '" aria-hidden="true" focusable="false"><use href="#flog-i-' + name + '"></use></svg>';
  }

  // Dates are plain calendar dates ('2026-10-28'), built as local dates so a
  // time zone never moves one to the day before
  function parseDate(s) {
    var p = s.split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function isoDate(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function today() {
    return isoDate(new Date());
  }
  function addDays(s, n) {
    var d = parseDate(s);
    d.setDate(d.getDate() + n);
    return isoDate(d);
  }
  function validDate(s) {
    return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && isoDate(parseDate(s)) === s;
  }
  function weekStart(s) {
    return addDays(s, -parseDate(s).getDay()); // weeks start on Sunday
  }
  function monthStart(s) {
    return s.slice(0, 8) + '01';
  }
  function monthEnd(s) {
    var d = parseDate(monthStart(s));
    return isoDate(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  }
  function addMonths(s, n) {
    var d = parseDate(monthStart(s));
    return isoDate(new Date(d.getFullYear(), d.getMonth() + n, 1));
  }
  function shortDate(s) {
    var d = parseDate(s);
    return MONTH_NAMES[d.getMonth()].slice(0, 3) + ' ' + d.getDate();
  }
  function longDate(s) {
    var d = parseDate(s);
    return DAY_NAMES[d.getDay()] + ', ' + MONTH_NAMES[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear();
  }
  function monthLabel(s) {
    var d = parseDate(s);
    return MONTH_NAMES[d.getMonth()] + ' ' + d.getFullYear();
  }
  function weekLabel(start) {
    var end = addDays(start, 6);
    var a = parseDate(start);
    var b = parseDate(end);
    if (a.getFullYear() !== b.getFullYear()) return shortDate(start) + ', ' + a.getFullYear() + ' – ' + shortDate(end) + ', ' + b.getFullYear();
    if (a.getMonth() !== b.getMonth()) return shortDate(start) + ' – ' + shortDate(end) + ', ' + b.getFullYear();
    return shortDate(start) + ' – ' + b.getDate() + ', ' + b.getFullYear();
  }

  function number(n, digits) {
    return n.toLocaleString('en-US', { minimumFractionDigits: digits || 0, maximumFractionDigits: digits || 0 });
  }

  // Distances: totals and summaries in the swimmer's Totals default unit
  // (UserDefaultDistance), from DistanceYards; each workout in the unit it
  // was logged in (formatRaw)
  function distanceIn(yards, unit) {
    if (unit === 'M') return yards * 0.9144;
    if (unit === 'mi') return yards / 1760;
    if (unit === 'km') return yards * 0.0009144;
    return yards;
  }
  function distanceText(n, unit) {
    return unit === 'mi' || unit === 'km' ? number(n, n >= 100 ? 1 : 2).replace(/\.?0+$/, '') : number(Math.round(n));
  }
  function formatDistance(yards, unit, options) {
    var text = distanceText(distanceIn(yards, unit), unit);
    return options && options.bare ? text : text + ' ' + unitOf(unit).label;
  }
  function formatRaw(e) {
    return e.RawDistance != null ? distanceText(e.RawDistance, e.RawDistanceUnit) + ' ' + unitOf(e.RawDistanceUnit).label : '';
  }

  function formatDuration(minutes) {
    var h = Math.floor(minutes / 60);
    var m = Math.round(minutes % 60);
    if (h >= 100) return number(Math.round(minutes / 60)) + ' h';
    if (!h) return m + ' min';
    return m ? h + ' h ' + m + ' min' : h + ' h';
  }

  // Swims and their distance; other workouts counted apart (their
  // distances are other sports'); time for all
  function totalOf(entries) {
    return entries.reduce(function (t, e) {
      if (isSwim(e)) {
        t.swims += 1;
        t.yards += e.DistanceYards;
      } else {
        t.other += 1;
      }
      t.minutes += e.DurationMinutes;
      return t;
    }, { swims: 0, yards: 0, other: 0, minutes: 0 });
  }
  function plural(n, one, many) {
    return number(n) + ' ' + (n === 1 ? one : many);
  }

  function summaryText(entries, prefs, period) {
    var t = totalOf(entries);
    if (!t.swims && !t.other) return 'No workouts ' + period;
    var parts = [];
    if (t.swims) parts.push(plural(t.swims, 'swim', 'swims'), formatDistance(t.yards, prefs.UserDefaultDistance));
    if (t.other) parts.push(plural(t.other, 'other workout', 'other workouts'));
    parts.push(formatDuration(t.minutes));
    return parts.join(' · ');
  }

  function homeUrl(view, date) {
    var q = [];
    if (view) q.push('view=' + view);
    if (date) q.push('date=' + date);
    if (EMPTY) q.push('empty=1');
    return ROOT + (q.length ? '?' + q.join('&') : '');
  }
  function pageUrl(page, query) {
    var q = Object.keys(query || {}).map(function (k) { return k + '=' + encodeURIComponent(query[k]); });
    if (EMPTY) q.push('empty=1');
    return ROOT + page + '/' + (q.length ? '?' + q.join('&') : '');
  }

  // A message for the next page ("Swim logged."), shown once
  function setFlash(text) {
    try {
      sessionStorage.setItem('flog.flash', text);
    } catch (e) {}
  }
  function takeFlash() {
    var text = null;
    try {
      text = sessionStorage.getItem('flog.flash');
      sessionStorage.removeItem('flog.flash');
    } catch (e) {}
    return text;
  }

  // ---------- Render functions ----------

  // One workout: on the calendar, on a day. A swim leads with its distance
  // and course; another activity with its name and any distance. compact
  // (the week): no details and no pencil.
  function renderWorkout(w, compact) {
    var swim = isSwim(w);
    var course = courseOf(w.RawDistanceCourse);
    var meta = [];
    meta.push(esc(formatDuration(w.DurationMinutes)));
    if (w.Intensity) meta.push('Intensity ' + w.Intensity + ' <span class="flog-swim__word">' + esc(INTENSITY_WORDS[w.Intensity]) + '</span>');
    if (w.Stroke) meta.push(esc(w.Stroke));
    if (w.HeartRate) meta.push('Avg ' + number(w.HeartRate) + ' bpm');
    if (w.Weight) meta.push(esc(String(w.Weight)) + ' lb');
    if (w.Calories != null) meta.push(number(w.Calories) + ' cal');
    var top = swim
      ? '<span class="flog-swim__distance">' + esc(formatRaw(w)) + '</span>' +
        '<span class="flog-swim__course" title="' + esc(course.name) + '">' + esc(course.id === 'OW' ? 'OW' : course.label) + '</span>'
      : '<span class="flog-swim__distance">' + esc(activityOf(w.ActivityType).name) + '</span>' +
        (w.RawDistance != null ? '<span class="flog-swim__amount">' + esc(formatRaw(w)) + '</span>' : '');
    return '<li class="flog-swim' + (swim ? '' : ' flog-swim--other') + '">' +
      '<a class="flog-swim__link" href="' + pageUrl('edit-swim', { id: w.EntryID }) + '">' +
        '<span class="flog-swim__top">' + top + (compact ? '' : icon('pencil', 'flog-swim__edit')) + '</span>' +
        '<span class="flog-swim__meta">' + meta.join('<span aria-hidden="true"> · </span>') + '</span>' +
        (w.Details && !compact ? '<span class="flog-swim__details">' + esc(w.Details) + '</span>' : '') +
        '<span class="visually-hidden">Edit this activity</span>' +
      '</a>' +
    '</li>';
  }

  // One day: its workouts, or a way to log one. options: long (a month's
  // picked day: the full date); compact (the week's workouts, renderWorkout)
  function renderDay(date, workouts, options) {
    var isToday = date === today();
    var past = date <= today();
    var heading = options && options.long
      ? '<h3 class="flog-day__title">' + esc(longDate(date)) + (isToday ? ' <span class="flog-badge">Today</span>' : '') + '</h3>'
      : '<h3 class="flog-day__title"><span class="flog-day__name">' + DAY_NAMES[parseDate(date).getDay()].slice(0, 3) + '</span> <span class="flog-day__date">' + esc(shortDate(date)) + '</span>' + (isToday ? ' <span class="flog-badge">Today</span>' : '') + '</h3>';
    var body = workouts.length
      ? '<ul class="flog-day__swims">' + workouts.map(function (w) { return renderWorkout(w, options && options.compact); }).join('') + '</ul>'
      : '<p class="flog-day__none">' + (past ? 'No activity' : '') + '</p>';
    var add = past
      ? '<a class="flog-day__add" href="' + pageUrl('log-swim', { date: date }) + '">' + icon('plus') + 'Log an activity' + '<span class="visually-hidden"> on ' + esc(longDate(date)) + '</span></a>'
      : '';
    return '<li class="flog-day' + (isToday ? ' is-today' : '') + (workouts.length ? ' has-swims' : '') + (past ? '' : ' is-future') + '">' +
      '<div class="flog-day__head">' + heading + add + '</div>' + body +
    '</li>';
  }

  function workoutsOn(entries, date) {
    return entries.filter(function (e) { return e.Date === date; });
  }

  // A week, Sunday to Saturday
  function renderWeek(start, entries) {
    var days = [];
    for (var i = 0; i < 7; i++) {
      var date = addDays(start, i);
      days.push(renderDay(date, workoutsOn(entries, date), { compact: true }));
    }
    return '<ol class="flog-week">' + days.join('') + '</ol>';
  }

  // A month as a calendar; pick a day to see its workouts below. Each
  // swim's distance is in the Totals default unit; another workout is a dot.
  // A month cell's amount: a swim in the Totals unit, another activity in
  // its own; null when it has no distance. { number: '3,000', unit: 'yd' }
  function monthAmount(w, unit) {
    if (isSwim(w)) return { number: formatDistance(w.DistanceYards, unit, { bare: true }), unit: unitOf(unit).label };
    if (w.RawDistance == null || !w.RawDistance) return null;
    return { number: distanceText(w.RawDistance, w.RawDistanceUnit), unit: unitOf(w.RawDistanceUnit).label };
  }

  function renderMonth(anyDay, entries, prefs, selected) {
    var first = monthStart(anyDay);
    var last = monthEnd(anyDay);
    var lead = parseDate(first).getDay();
    var unit = prefs.UserDefaultDistance;
    var cells = [];
    for (var i = 0; i < lead; i++) cells.push('<td class="flog-month__blank"></td>');
    for (var date = first; date <= last; date = addDays(date, 1)) {
      var workouts = workoutsOn(entries, date);
      var said = workouts.map(function (w) {
        var amount = monthAmount(w, unit);
        return activityOf(w.ActivityType || SWIMMING).name + (amount ? ' ' + amount.number + ' ' + amount.unit : '');
      });
      var label = longDate(date) + ', ' + (said.length ? said.join(', ') : 'no activity');
      cells.push('<td>' +
        '<button type="button" class="flog-month__day' + (date === today() ? ' is-today' : '') + (workouts.length ? ' has-swims' : '') + '" data-day="' + date + '" aria-pressed="' + (date === selected) + '" aria-label="' + esc(label) + '"' + (date > today() ? ' disabled' : '') + '>' +
          '<span class="flog-month__num">' + parseDate(date).getDate() + '</span>' +
          // Each activity, stacked: its name then its distance (since
          // 2026-11-23; on phones its icon for the name). Swims in the
          // Totals unit, others in their own; time-only ones by name alone
          (workouts.length ? '<span class="flog-month__dists">' + workouts.map(function (w) {
            var a = activityOf(w.ActivityType || SWIMMING);
            var amount = monthAmount(w, unit);
            return '<span class="flog-month__dist' + (isSwim(w) ? '' : ' flog-month__dist--other') + '">' +
              icon('act-' + a.icon, 'flog-month__icon') +
              '<span class="flog-month__name">' + esc(a.name) + '</span>' +
              (amount ? '<span class="flog-month__amount">' + esc(amount.number) + '<span class="flog-month__unit"> ' + esc(amount.unit) + '</span></span>' : '') +
            '</span>';
          }).join('') + '</span>' : '') +
        '</button>' +
      '</td>');
    }
    while (cells.length % 7) cells.push('<td class="flog-month__blank"></td>');
    var rows = [];
    for (var r = 0; r < cells.length; r += 7) rows.push('<tr>' + cells.slice(r, r + 7).join('') + '</tr>');
    var head = DAY_NAMES.map(function (d) { return '<th scope="col" abbr="' + d + '">' + d.slice(0, 1) + '<span class="flog-month__dow-rest">' + d.slice(1, 3) + '</span></th>'; }).join('');
    var pick = selected && selected >= first && selected <= last ? selected : null;
    return '<table class="flog-month">' +
        '<caption class="visually-hidden">' + esc(monthLabel(first)) + '. Swim distances in ' + esc(unitOf(unit).name.toLowerCase()) + '. Choose a day to see its workouts.</caption>' +
        '<thead><tr>' + head + '</tr></thead><tbody>' + rows.join('') + '</tbody>' +
      '</table>' +
      (pick ? '<ul class="flog-week flog-month__picked" aria-live="polite">' + renderDay(pick, workoutsOn(entries, pick), { long: true }) + '</ul>' : '');
  }

  // This month, this year, lifetime: swims only, or all workouts (swims
  // and other workouts, side by side)
  function renderTotals(totals, prefs, show) {
    var unit = prefs.UserDefaultDistance;
    var all = show === 'all';
    var d = parseDate(today());
    var periods = [
      { key: 'month', title: 'This month', sub: MONTH_NAMES[d.getMonth()] + ' ' + d.getFullYear() },
      { key: 'year', title: 'This year', sub: String(d.getFullYear()) },
      { key: 'lifetime', title: 'Lifetime', sub: totals.firstLogDate ? 'Since ' + MONTH_NAMES[parseDate(totals.firstLogDate).getMonth()] + ' ' + parseDate(totals.firstLogDate).getDate() + ', ' + parseDate(totals.firstLogDate).getFullYear() : 'No workouts yet' }
    ];
    return '<div class="flog-seg flog-totals__show" role="group" aria-label="Show totals for">' +
        '<button type="button" data-show="swims" aria-pressed="' + !all + '">Swims</button>' +
        '<button type="button" data-show="all" aria-pressed="' + all + '">All workouts</button>' +
      '</div>' +
      '<ul class="flog-totals">' + periods.map(function (p) {
        var t = totals[p.key];
        var other = t.Other || { NumSessions: 0, TotalMinutes: 0 };
        var stats = all
          ? '<div><dt>Swims</dt><dd>' + number(t.NumSessions) + '</dd></div>' +
            '<div><dt>Other workouts</dt><dd>' + number(other.NumSessions) + '</dd></div>' +
            '<div><dt>Time</dt><dd>' + esc(formatDuration(t.TotalMinutes + other.TotalMinutes)) + '</dd></div>'
          : '<div><dt>Swims</dt><dd>' + number(t.NumSessions) + '</dd></div>' +
            '<div><dt>Time</dt><dd>' + esc(formatDuration(t.TotalMinutes)) + '</dd></div>' +
            '<div><dt>Average swim</dt><dd>' + (t.NumSessions ? esc(formatDistance(t.TotalYards / t.NumSessions, unit)) : '–') + '</dd></div>';
        return '<li class="flog-total">' +
          '<h2 class="flog-total__title">' + esc(p.title) + ' <span class="flog-total__sub">' + esc(p.sub) + '</span></h2>' +
          (all
            ? '<p class="flog-total__distance">' + number(t.NumSessions + other.NumSessions) + ' <span class="flog-total__unit">' + (t.NumSessions + other.NumSessions === 1 ? 'workout' : 'workouts') + '</span></p>'
            : '<p class="flog-total__distance">' + esc(formatDistance(t.TotalYards, unit, { bare: true })) + ' <span class="flog-total__unit">' + esc(unitOf(unit).name.toLowerCase()) + ' swum</span></p>') +
          '<dl class="flog-total__stats">' + stats + '</dl>' +
        '</li>';
      }).join('') + '</ul>';
  }

  // The virtual events: Go the Distance (a yearly goal in miles that this
  // year's swims count toward) and the challenges (Nile, Atlantic, Around
  // the World: every swim ever logged counts). Signed up: where you stand;
  // not: what it is and a way in. No Virtual Championships card (since
  // 2026-12-17); its past results still list.
  // Events (since 2026-11-23): this year's virtual events, each with Sign up,
  // Remove yourself (after a confirm) and Re-enter, then past years'
  // results, the latest five and Show more. view: GET /events' { events, past }.
  var PAST_SHOWN = 5;
  var EVENT_NAME = { gtd: 'Go the Distance', nile: 'Swim the Nile', atlantic: 'Swim the Atlantic', world: 'Swim Around the World', vc: 'Virtual Championships' };
  var EVENT_PITCH = {
    gtd: function (year) { return 'Set your own distance goal for ' + year + ' and watch your logged swims add up toward it.'; },
    nile: function (year, e) { return 'Swim the length of the Nile, ' + number(e.GoalRawDistance) + ' miles.'; },
    atlantic: function (year, e) { return 'Swim across the Atlantic, ' + number(e.GoalRawDistance) + ' miles.'; },
    world: function (year, e) { return 'Swim around the world, ' + number(e.GoalRawDistance) + ' miles.'; },
    vc: function () { return 'Swim the championship events in your own pool or open water during the event window, then submit your results to see how you place.'; }
  };

  // A share of a goal as a percentage: whole numbers, rounded down so 100%
  // means done; one decimal under 1%, so a start shows
  function percentText(share) {
    var pct = share * 100;
    if (pct > 0 && pct < 1) return (Math.floor(pct * 10) / 10) + '%';
    return Math.floor(pct) + '%';
  }

  // A challenge's map (challenge-maps.js, from scripts/flog-maps.mjs): the
  // Nile, the Atlantic or the globe in blues, the route as a thin line, and
  // the part swum as a thick one with a marker at its end. share: 0 to 1, or
  // null (not signed up: the route alone). The text beside it says the same,
  // so the picture is hidden from screen readers. Globe: the route's first
  // half is the front, the second the back, drawn as if seen through.
  var MAP_CAPTION = {
    nile: 'From the Kagera’s source, through Lake Victoria, to the Mediterranean',
    atlantic: 'Cape Cod to Lisbon',
    world: 'Around the equator'
  };
  function renderChallengeMap(series, share) {
    var m = window.FlogChallengeMaps && window.FlogChallengeMaps[series];
    if (!m) return '';
    var on = share != null;
    var pct = on ? Math.max(0, Math.min(100, share * 100)) : 0;
    // The route, and the part swum through the route's points at each
    // whole percent, from..to (0–100)
    function line(d, cls, from, to) {
      var done = to - from >= 1 ? 'M' + m.marks.slice(from, to + 1).join('L') : '';
      return '<path class="flog-map__route ' + cls + '" d="' + d + '" vector-effect="non-scaling-stroke"/>' +
        (done ? '<path class="flog-map__done" d="' + done + '" vector-effect="non-scaling-stroke"/>' : '');
    }
    function dot(xy, cls) {
      var d = '" d="M' + xy[0] + ',' + xy[1] + 'h0" vector-effect="non-scaling-stroke"/>';
      return (cls === 'flog-map__marker' ? '<path class="flog-map__halo' + d : '') + '<path class="' + cls + d;
    }
    var n = Math.floor(pct);
    var at = m.marks[n];
    var svg = '<svg class="flog-map__svg" viewBox="' + m.viewBox + '" aria-hidden="true" focusable="false">';
    if (series === 'world') {
      var back = n > 50;
      svg += '<path class="flog-map__water" d="' + m.sphere + '"/>' +
        '<path class="flog-map__grid" d="' + m.graticule + '" vector-effect="non-scaling-stroke"/>' +
        '<path class="flog-map__land" d="' + m.land + '" vector-effect="non-scaling-stroke"/>' +
        '<g class="flog-map__back">' + line(m.routeBack, '', 50, Math.max(50, n)) + (on && back ? dot(at, 'flog-map__marker') : '') + '</g>' +
        line(m.route, '', 0, Math.min(50, n)) +
        dot(m.marks[0], 'flog-map__start') +
        (on && !back ? dot(at, 'flog-map__marker') : '');
    } else {
      svg += '<rect class="flog-map__water" width="100%" height="100%"/>' +
        '<path class="flog-map__land" d="' + m.land + '" vector-effect="non-scaling-stroke"/>' +
        (m.lakes ? '<path class="flog-map__lake" d="' + m.lakes + '" vector-effect="non-scaling-stroke"/>' : '') +
        (m.rivers ? '<path class="flog-map__river" d="' + m.rivers + '" vector-effect="non-scaling-stroke"/>' : '') +
        line(m.route, series === 'atlantic' ? 'flog-map__route--sea' : '', 0, n) +
        dot(m.marks[0], 'flog-map__start') +
        dot(m.marks[100], 'flog-map__finish') +
        (on && n > 0 && n < 100 ? dot(at, 'flog-map__marker') : '');
    }
    svg += '</svg>';
    return '<figure class="flog-map flog-map--' + series + '">' + svg +
      '<figcaption class="flog-map__caption">' + esc(MAP_CAPTION[series]) + '</figcaption></figure>';
  }

  // A milestone line: the latest reached and the next to go
  function milestoneText(p) {
    var parts = [];
    if (p.latestMilestone) parts.push('Reached ' + esc(p.latestMilestone.title) + (p.latestMilestone.date ? ' on ' + esc(p.latestMilestone.date) : ''));
    if (p.nextMilestone) parts.push('next: ' + esc(p.nextMilestone.title));
    var text = parts.join(', ');
    return text ? text.charAt(0).toUpperCase() + text.slice(1) + '.' : '';
  }

  // One event's card. e: an event (Bonfire's shape; Series is which one);
  // signedUp: it's in current; progress: its gtdProgress row (this year's
  // swims for Go the Distance, lifetime for a challenge); swum: { year,
  // lifetime } yards, for the pitch; awards: getGtdAwards, or null (Go the
  // Distance's card shows the award earned, linked to the Awards card below)
  function renderEvent(e, year, signedUp, progress, swum, awards) {
    var distance = e.GoalUnit === 'mi';
    var gtd = e.Series === 'gtd';
    var body;
    if (signedUp) {
      body = '<p class="flog-event__status">' + icon('check-circle') + 'You’re signed up' + (gtd ? ' for ' + year : '') + '.</p>';
      if (distance && progress) {
        var miles = progress.totalYards / 1760;
        var share = Math.min(1, progress.totalYards / progress.goalYards);
        var milestones = milestoneText(progress);
        var ofGoal = esc(distanceText(miles, 'mi')) + ' of ' + number(progress.goalRawDistance) + ' miles';
        // Go the Distance leads with the miles (each swimmer's own goal); a
        // challenge with how far along (its distance is the same for all)
        body += (gtd
          ? '<p class="flog-event__progress"><strong>' + esc(distanceText(miles, 'mi')) + '</strong> of ' + number(progress.goalRawDistance) + ' miles</p>'
          : '<p class="flog-event__progress"><strong>' + esc(percentText(share)) + '</strong> complete</p>' +
            '<p class="flog-event__distance">' + ofGoal + '</p>') +
          (gtd
            ? '<div class="flog-meter" role="img" aria-label="' + Math.round(share * 100) + '% of your goal"><span class="flog-meter__fill" style="width: ' + (share * 100).toFixed(1) + '%"></span></div>'
            : renderChallengeMap(e.Series, share)) +
          (milestones ? '<p class="flog-event__milestone">' + icon('flag') + milestones + '</p>' : '') +
          (e.Series === 'gtd' ? renderAwardBadge(awards, '#awards') : '') +
          '<p class="flog-event__note">' + (gtd ? 'Every swim you log this year counts' : 'Every swim you’ve ever logged counts') + ', pool and open water.</p>';
      } else {
        body += '<p class="flog-event__note">Swim your events in your own pool or open water during the event window, then submit your results.</p>';
      }
      body += '<p class="flog-event__actions"><button type="button" class="flog-btn flog-btn--quiet flog-btn--small" data-remove="' + e.EventID + '">Remove yourself</button></p>' +
        '<div class="flog-confirm" data-confirm="' + e.EventID + '" role="group" aria-labelledby="flog-confirm-' + e.EventID + '" hidden>' +
          '<h3 class="flog-confirm__title" id="flog-confirm-' + e.EventID + '" tabindex="-1">Remove yourself from ' + esc(e.EventTitle) + '?</h3>' +
          '<p class="flog-confirm__text">Your swims stay in your log, and you can re-enter any time this year.</p>' +
          '<div class="flog-actions">' +
            '<button type="button" class="flog-btn flog-btn--danger-solid" data-event="' + e.EventID + '" data-signed-up="false">Remove me</button>' +
            '<button type="button" class="flog-btn flog-btn--quiet" data-keep="' + e.EventID + '">Keep me in</button>' +
          '</div>' +
        '</div>';
    } else {
      var verb = e.Removed ? 'Re-enter' : 'Sign up';
      var already = (gtd ? swum.year : swum.lifetime) / 1760;
      body = (e.Removed ? '<p class="flog-event__status flog-event__status--out">You removed yourself from this event.</p>' : '') +
        '<p class="flog-event__pitch">' + EVENT_PITCH[e.Series](year, e) +
          (distance ? ' Every swim you' + (gtd ? ' log' : '’ve ever logged') + ' counts, pool and open water' + (already ? ': you’ve swum ' + esc(distanceText(already, 'mi')) + ' miles' + (gtd ? ' this year' : '') + ' already.' : '.') : '') +
        '</p>' +
        (distance && !gtd ? renderChallengeMap(e.Series, null) : '');
      body += e.Series === 'gtd'
        ? '<form class="flog-event__join" data-event-form="' + e.EventID + '"' + (e.Removed ? ' data-reenter' : '') + ' novalidate>' +
            '<div class="flog-field">' +
              '<label class="flog-label" for="flog-GoalRawDistance">Your goal <span class="flog-label__note">(miles)</span></label>' +
              '<input class="flog-input flog-input--number" type="number" inputmode="decimal" min="1" max="5000" step="any" id="flog-GoalRawDistance" name="GoalRawDistance" value="' + (e.GoalRawDistance || 100) + '" required aria-describedby="flog-error-GoalRawDistance">' +
              fieldError('GoalRawDistance') +
            '</div>' +
            '<button type="submit" class="flog-btn flog-btn--primary">' + verb + '</button>' +
          '</form>'
        : '<p class="flog-event__actions"><button type="button" class="flog-btn flog-btn--primary" data-event="' + e.EventID + '" data-signed-up="true"' + (e.Removed ? ' data-reenter' : '') + '>' + verb + '</button></p>';
    }
    return '<li class="flog-card flog-event' + (signedUp ? ' is-in' : '') + '" data-event-card="' + e.EventID + '">' +
      '<h2 class="flog-card__title">' + icon('flag') + esc(EVENT_NAME[e.Series]) + '</h2>' + body + '</li>';
  }

  // A past year's result, its event linked to the results: Go the Distance
  // and the challenges by miles against the goal; the Virtual
  // Championships as taking part
  function renderPastEvent(p, i) {
    var title = /^(\d{4}) (.*)$/.exec(p.EventTitle) || [null, '', p.EventTitle];
    var miles = (p.TotalYards || 0) / 1760;
    var result = p.GoalRawDistance
      ? esc(distanceText(miles, 'mi')) + ' of ' + number(p.GoalRawDistance) + ' miles' +
        (miles >= p.GoalRawDistance ? ' <span class="flog-past__met">' + icon('check-circle') + 'Goal met</span>' : '')
      : 'Took part';
    return '<li class="flog-past__item"' + (i >= PAST_SHOWN ? ' data-past-more hidden' : '') + '>' +
      '<span class="flog-past__year">' + esc(title[1]) + '</span>' +
      '<a class="flog-past__name" href="' + esc(p.EventResultsURL) + '">' + esc(title[2]) + '<span class="visually-hidden"> results</span></a>' +
      '<span class="flog-past__result">' + result + '</span>' +
    '</li>';
  }

  // Go the Distance by month (Bonfire's monthlyProgress), as bars in the
  // Totals default unit, with the year's total. Each bar's distance is also
  // its text, so the chart reads without the picture.
  function renderMonthlyProgress(rows, unit, year) {
    var max = rows.reduce(function (m, r) { return Math.max(m, r.TotalYards); }, 0);
    var total = rows.reduce(function (t, r) { return t + r.TotalYards; }, 0);
    return '<section class="flog-card flog-monthly" id="monthly-progress" aria-labelledby="flog-monthly-title">' +
      '<h2 class="flog-card__title" id="flog-monthly-title">' + year + ' Go the Distance by month</h2>' +
      '<p class="flog-monthly__total"><strong>' + esc(formatDistance(total, unit)) + '</strong> this year</p>' +
      '<ol class="flog-monthly__bars">' + rows.map(function (r) {
        var share = max ? r.TotalYards / max : 0;
        return '<li class="flog-monthly__month">' +
          '<span class="flog-monthly__value">' + esc(formatDistance(r.TotalYards, unit, { bare: true })) + '<span class="visually-hidden"> ' + esc(unitOf(unit).label) + '</span></span>' +
          '<span class="flog-monthly__track" aria-hidden="true"><span class="flog-monthly__bar" style="height: ' + (share * 100).toFixed(1) + '%"></span></span>' +
          '<span class="flog-monthly__name"><abbr title="' + esc(r.MonthName) + '">' + esc(r.MonthName.slice(0, 3)) + '</abbr></span>' +
        '</li>';
      }).join('') + '</ol>' +
    '</section>';
  }

  // Go the Distance's milestone awards (usms.org/gothedistance): MM/DD or
  // MM-DD as 'Nov 7' or 'January 10'
  var MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function monthDay(md, long) {
    var p = md.split(/[\/-]/).map(Number);
    return (long ? MONTH_LONG : MONTH_SHORT)[p[0] - 1] + ' ' + p[1];
  }

  // One award: earned, with the day and where to order it, or the miles to
  // go (Not reached, once its year's total is final)
  function renderAward(a, y) {
    var toGo = Math.max(0, a.miles * 1760 - y.totalYards) / 1760;
    return '<li class="flog-award' + (a.earned ? ' is-earned' : '') + '">' +
      icon(a.earned ? 'check-circle' : 'award', 'flog-award__icon') +
      '<span class="flog-award__text">' +
        '<strong class="flog-award__title">' + esc(a.title) + '</strong>' +
        '<span class="flog-award__status">' + (a.earned
          ? 'Reached ' + esc(monthDay(a.earnedDate))
          : y.logging ? esc(distanceText(toGo, 'mi')) + ' miles to go' : 'Not reached') + '</span>' +
        '<span class="flog-award__items">' + esc(a.items) + '</span>' +
      '</span>' +
      (a.earned ? '<a class="flog-btn flog-btn--primary flog-btn--small flog-award__order" href="' + esc(a.url) + '">Order on SwimOutlet<span class="visually-hidden">: ' + esc(y.year + ' ' + a.title) + '</span></a>' : '') +
    '</li>';
  }

  // The awards card on Events (#awards): each year the swimmer can order
  // awards for (getGtdAwards), newest first, then the program's dates and
  // who to ask. Nothing when there's no year.
  function renderAwards(view) {
    var years = (view && view.years) || [];
    if (!years.length) return '';
    var thisYear = parseDate(today()).getFullYear();
    var logBy = monthDay(view.logBy, true);
    var askBy = monthDay(view.askBy, true);
    var two = years.length > 1;
    return '<section class="flog-card flog-awards" id="awards" aria-labelledby="flog-awards-title">' +
      '<h2 class="flog-card__title" id="flog-awards-title">' + icon('award') + 'Go the Distance awards</h2>' +
      '<p class="flog-awards__lead">Reach a milestone and you can order its award, a cap and other items, from SwimOutlet.</p>' +
      years.map(function (y) {
        var last = y.year < thisYear;
        return '<div class="flog-awards__year">' +
          (two ? '<h3 class="flog-awards__year-title">' + y.year + ' awards</h3>' : '') +
          (last && y.logging ? '<p class="flog-awards__deadline">' + icon('calendar') + 'Log your last ' + y.year + ' swims by ' + esc(logBy) + ' to count them toward its awards.</p>' : '') +
          (last && !y.logging ? '<p class="flog-awards__deadline flog-awards__deadline--closed">' + icon('check') + 'Your ' + y.year + ' total is final: ' + esc(distanceText(y.totalYards / 1760, 'mi')) + ' miles.</p>' : '') +
          '<ul class="flog-awards__list">' + y.awards.map(function (a) { return renderAward(a, y); }).join('') + '</ul>' +
        '</div>';
      }).join('') +
      '<div class="flog-awards__notes">' +
        '<p>Go the Distance ends December 31. Log all of a year’s swims by ' + esc(logBy) + ' to order its awards.</p>' +
        '<p>Questions? Send them by ' + esc(askBy) + ' for the year before: <a href="mailto:' + esc(view.contact.email) + '">' + esc(view.contact.email) + '</a> or <a href="tel:+1' + esc(view.contact.phone.replace(/\D/g, '')) + '">' + esc(view.contact.phone) + '</a>.</p>' +
      '</div>' +
    '</section>';
  }

  // view: getEvents; progress: getGtdProgress; swum: { year, lifetime }
  // swim yards; monthly: { rows, unit } when the swimmer is in Go the
  // Distance; awards: getGtdAwards, or null. Since 2026-12-17 Go the
  // Distance's cards are one group (its event, Monthly progress, Awards),
  // and the challenges a row of their own below it.
  function renderEvents(view, progress, swum, monthly, awards) {
    function shown(e) { return e.Series !== 'vc'; }
    var current = (view.current || []).filter(shown);
    var list = current.concat((view.available || []).filter(shown));
    var past = view.past || [];
    var year = parseDate(today()).getFullYear();
    var none = !current.length;
    var more = past.length - PAST_SHOWN;
    function progressOf(e) {
      return progress.filter(function (p) { return p.eventId === e.EventID; })[0] || null;
    }
    function isGtd(e) { return e.Series === 'gtd'; }
    function cards(events) {
      return events.length ? '<ul class="flog-events">' + events.map(function (e) {
        return renderEvent(e, year, current.indexOf(e) >= 0, progressOf(e), swum, awards);
      }).join('') + '</ul>' : '';
    }
    return (none ? '<p class="flog-events__lead">You’re not signed up for a virtual event yet. Join one and swim it on your own schedule.</p>' : '') +
      '<div class="flog-errors" data-errors tabindex="-1" hidden></div>' +
      '<div class="flog-events__gtd">' +
        cards(list.filter(isGtd)) +
        (monthly ? renderMonthlyProgress(monthly.rows, monthly.unit, year) : '') +
        renderAwards(awards) +
      '</div>' +
      cards(list.filter(function (e) { return !isGtd(e); })) +
      (past.length
        ? '<section class="flog-card flog-past" aria-labelledby="flog-past-title">' +
            '<h2 class="flog-card__title" id="flog-past-title">Past events</h2>' +
            '<ul class="flog-past__list">' + past.map(renderPastEvent).join('') + '</ul>' +
            (more > 0 ? '<p class="flog-past__more"><button type="button" class="flog-btn flog-btn--quiet flog-btn--small" data-past-show aria-expanded="false">Show ' + more + ' more</button></p>' : '') +
          '</section>'
        : '');
  }

  // The award line on Home's Go the Distance card (the legacy FLOG's awards
  // graphic): the highest award earned, this year's or, in January, last
  // year's, linked to the awards on Events; else the next award to reach.
  // awards: getGtdAwards, or null; href: where it links (Events' Awards card
  // by default; '#awards' on Events itself)
  function renderAwardBadge(awards, href) {
    var years = (awards && awards.years) || [];
    if (!years.length) return '';
    href = href || pageUrl('events') + '#awards';
    for (var i = 0; i < years.length; i++) {
      var earned = years[i].awards.filter(function (a) { return a.earned; });
      if (earned.length) {
        var top = earned[earned.length - 1];
        var label = i ? 'Your ' + years[i].year + ' ' + top.title + ' is ready to order' : 'You’ve earned the ' + top.title;
        return '<a class="flog-gtd__award" href="' + href + '">' + icon('award') + '<span>' + esc(label) + '. <span class="flog-gtd__award-cta">Order it</span></span></a>';
      }
    }
    var next = years[0].awards.filter(function (a) { return !a.earned; })[0];
    if (!next) return '';
    var toGo = (next.miles * 1760 - years[0].totalYards) / 1760;
    return '<p class="flog-gtd__next-award">' + icon('award') + '<span>Next award: ' + esc(next.title) + ', ' + esc(distanceText(toGo, 'mi')) + ' miles to go. <a href="' + href + '">See the awards</a></span></p>';
  }

  // Home's Go the Distance card (Bonfire's gtdProgress): how far toward the
  // goal, the milestones, the award earned, and links to the months, the
  // results and Events. awards: getGtdAwards, or null
  function renderGtdCard(p, awards) {
    var miles = p.totalYards / 1760;
    var share = Math.min(1, p.totalYards / p.goalYards);
    var milestones = milestoneText(p);
    return '<section class="flog-card flog-gtd" aria-labelledby="flog-gtd-title">' +
      '<h2 class="flog-card__title" id="flog-gtd-title">' + icon('flag') + esc(p.eventTitle) + '</h2>' +
      '<p class="flog-gtd__share"><strong>' + Math.floor(share * 100) + '%</strong> of your goal</p>' +
      '<p class="flog-event__progress"><strong>' + esc(distanceText(miles, 'mi')) + '</strong> of ' + number(p.goalRawDistance) + ' miles</p>' +
      '<div class="flog-meter" role="img" aria-label="' + Math.round(share * 100) + '% of your goal"><span class="flog-meter__fill" style="width: ' + (share * 100).toFixed(1) + '%"></span></div>' +
      (milestones ? '<p class="flog-event__milestone">' + icon('flag') + milestones + '</p>' : '') +
      renderAwardBadge(awards) +
      '<ul class="flog-gtd__links">' +
        '<li><a href="' + pageUrl('events') + '#monthly-progress">Monthly progress</a></li>' +
        '<li><a href="' + esc(p.eventResultsURL) + '">Event results</a></li>' +
        '<li><a href="' + pageUrl('events') + '">All events</a></li>' +
      '</ul>' +
    '</section>';
  }

  // A set of choices that look like buttons (radio inputs underneath)
  function choices(name, options, value, extraClass) {
    return '<div class="flog-choices' + (extraClass ? ' ' + extraClass : '') + '">' + options.map(function (o) {
      var id = 'flog-' + name + '-' + o.id;
      return '<input type="radio" class="flog-choices__input" id="' + id + '" name="' + name + '" value="' + esc(o.id) + '"' + (String(value) === String(o.id) ? ' checked' : '') + '>' +
        '<label class="flog-choices__option" for="' + id + '"' + (o.title ? ' title="' + esc(o.title) + '"' : '') + '>' + esc(o.label) + '</label>';
    }).join('') + '</div>';
  }

  // A select drawn as Race Tools' are: a white track with the choice in a
  // blue pill. The pill is a span over the select's hidden text; the change
  // listener below keeps its text in step. options: [{ id, label }]
  // With no options (a time-only activity's unit, its field hidden) it's
  // empty, so the form still draws
  function select(name, options, value, describedBy) {
    var chosen = options.filter(function (o) { return String(o.id) === String(value); })[0] || options[0] || { id: '', label: '' };
    return '<div class="flog-select">' +
      '<select class="flog-select__input" id="flog-' + name + '" name="' + name + '"' + (describedBy ? ' aria-describedby="' + describedBy + '"' : '') + '>' +
        options.map(function (o) {
          return '<option value="' + esc(o.id) + '"' + (o === chosen ? ' selected' : '') + '>' + esc(o.label) + '</option>';
        }).join('') +
      '</select>' +
      '<span class="flog-select__value" aria-hidden="true">' + esc(chosen.label) + '</span>' +
    '</div>';
  }

  // How hard a swim felt, 1 to 10, as Race Tools' Pace and calories slider:
  // a track shaded light blue to red. Not rated: faded, with no thumb, and
  // clicking or dragging on it rates; × clears. wireSlider keeps it in step.
  function slider(name, value, describedBy) {
    return '<div class="flog-slider' + (value ? '' : ' is-unrated') + '" data-slider>' +
      '<span class="flog-slider__end" aria-hidden="true">1</span>' +
      '<input type="range" class="flog-slider__input" id="flog-' + name + '" name="' + name + '" min="1" max="10" step="1" value="' + esc(value || 5) + '"' + (describedBy ? ' aria-describedby="' + describedBy + '"' : '') + '>' +
      '<span class="flog-slider__end" aria-hidden="true">10</span>' +
      '<button type="button" class="flog-slider__clear" data-slider-clear aria-label="Clear intensity"' + (value ? '' : ' hidden') + '>' + icon('x') + '</button>' +
    '</div>';
  }

  // Each rating's shade (tokens.css), for the thumb's ring
  var INTENSITY_SHADES = { 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4, 9: 5, 10: 5 };

  // The slider's behaviour; onChange(value) gets '' when it's cleared.
  // The mouse wheel steps it while it's focused (one step a notch,
  // trackpads one per 30px), as on Race Tools.
  function wireSlider(el, onChange) {
    var range = el.querySelector('input');
    var clear = el.querySelector('[data-slider-clear]');
    var value = el.classList.contains('is-unrated') ? '' : range.value;
    function set(v) {
      value = v;
      el.classList.toggle('is-unrated', !v);
      clear.hidden = !v;
      if (v) range.value = v;
      el.style.setProperty('--flog-slider-now', v ? 'var(--flog-intensity-' + INTENSITY_SHADES[v] + ')' : 'transparent');
      range.setAttribute('aria-valuetext', v ? v + ', ' + INTENSITY_WORDS[v] : 'Not rated');
      onChange(v);
    }
    range.addEventListener('input', function () { set(range.value); });
    // A click on the unrated track where the thumb already sits fires no input
    range.addEventListener('pointerup', function () { set(range.value); });
    clear.addEventListener('click', function () {
      set('');
      range.focus();
    });
    var spin = 0;
    range.addEventListener('wheel', function (e) {
      if (range !== document.activeElement) return;
      e.preventDefault();
      spin += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : -e.deltaY;
      if (Math.abs(spin) < 30) return;
      var now = Number(value) || (spin > 0 ? 0 : 11);
      set(String(Math.min(10, Math.max(1, now + (spin > 0 ? 1 : -1)))));
      spin = 0;
    }, { passive: false });
    set(value);
  }

  document.addEventListener('change', function (e) {
    if (!e.target.matches || !e.target.matches('.flog-select__input')) return;
    var sel = e.target;
    sel.parentNode.querySelector('.flog-select__value').textContent = sel.options[sel.selectedIndex].text;
  });

  function fieldError(name) {
    return '<p class="flog-field__error" id="flog-error-' + name + '" hidden></p>';
  }

  // Log an activity, or edit one (with Delete). Activity first; a swim has a
  // course, a stroke and a distance, another activity maybe a distance
  // (wireWorkoutForm shows and hides them as the activity changes)
  function renderWorkoutForm(entry, prefs, mode) {
    var editing = mode === 'edit';
    var activity = activityOf(entry.ActivityType == null ? SWIMMING : entry.ActivityType);
    var swim = activity.id === SWIMMING;
    var optional = ' <span class="flog-label__note">(optional)</span>';
    return '<form class="flog-form" novalidate data-swim-form>' +
      '<div class="flog-errors" data-errors tabindex="-1" hidden></div>' +
      '<div class="flog-card">' +
        // Activity and date, side by side
        '<div class="flog-row flog-row--fields">' +
          '<div class="flog-field">' +
            '<label class="flog-label" for="flog-ActivityType">Activity</label>' +
            select('ActivityType', ACTIVITIES.map(function (a) { return { id: a.id, label: a.name }; }), activity.id, 'flog-error-ActivityType') +
            fieldError('ActivityType') +
          '</div>' +
          '<div class="flog-field">' +
            '<label class="flog-label" for="flog-Date">Date</label>' +
            '<input class="flog-input flog-input--date" type="date" id="flog-Date" name="Date" value="' + esc(entry.Date || '') + '" max="' + today() + '" required aria-describedby="flog-error-Date">' +
            fieldError('Date') +
          '</div>' +
        '</div>' +
        // Course, main stroke and distance, side by side (wrapping on phones)
        '<div class="flog-row flog-row--fields">' +
          '<div class="flog-field" data-swim-only' + (swim ? '' : ' hidden') + '>' +
            '<label class="flog-label" for="flog-RawDistanceCourse">Course</label>' +
            select('RawDistanceCourse', COURSES.map(function (c) { return { id: c.id, label: c.id }; }), entry.RawDistanceCourse || prefs.UserDefaultCourse, 'flog-error-RawDistanceCourse') +
            fieldError('RawDistanceCourse') +
          '</div>' +
          '<div class="flog-field" data-swim-only' + (swim ? '' : ' hidden') + '>' +
            '<label class="flog-label" for="flog-Stroke">Main stroke' + optional + '</label>' +
            select('Stroke', [{ id: '', label: '–' }].concat(STROKES.map(function (st) { return { id: st, label: st }; })), entry.Stroke || '') +
          '</div>' +
          '<div class="flog-field flog-field--distance" data-distance' + (swim || activity.units ? '' : ' hidden') + '>' +
            '<label class="flog-label" for="flog-RawDistance">Distance<span data-distance-note>' + (swim ? '' : optional) + '</span></label>' +
            '<div class="flog-row">' +
              '<input class="flog-input flog-input--number" type="number" inputmode="decimal" min="0" step="any" id="flog-RawDistance" name="RawDistance" value="' + esc(entry.RawDistance != null ? entry.RawDistance : '') + '" aria-describedby="flog-error-RawDistance">' +
              '<label class="visually-hidden" for="flog-RawDistanceUnit">Unit</label>' +
              select('RawDistanceUnit', unitOptions(activity.id, entry.RawDistanceCourse || prefs.UserDefaultCourse), entry.RawDistanceUnit, 'flog-error-RawDistanceUnit') +
            '</div>' +
            fieldError('RawDistance') +
            fieldError('RawDistanceUnit') +
          '</div>' +
        '</div>' +
        // Time and intensity, side by side
        '<div class="flog-row flog-row--fields">' +
          '<div class="flog-field">' +
            '<label class="flog-label" for="flog-DurationMinutes">Time <span class="flog-label__note">(minutes)</span></label>' +
            '<div class="flog-row">' +
              '<input class="flog-input flog-input--number" type="number" inputmode="numeric" min="1" max="1440" step="1" id="flog-DurationMinutes" name="DurationMinutes" value="' + esc(entry.DurationMinutes != null ? entry.DurationMinutes : '') + '" required aria-describedby="flog-duration-as flog-error-DurationMinutes">' +
              '<span class="flog-hint flog-hint--inline" id="flog-duration-as" data-duration-as></span>' +
            '</div>' +
            fieldError('DurationMinutes') +
          '</div>' +
          '<div class="flog-field">' +
            '<label class="flog-label" for="flog-Intensity">Intensity <span class="flog-label__note" data-intensity-word></span></label>' +
            slider('Intensity', entry.Intensity, 'flog-error-Intensity') +
            fieldError('Intensity') +
          '</div>' +
        '</div>' +
        // Heart rate and weight (on the entry since 2026-11-18; the legacy
        // FLOG logged them on their own)
        '<div class="flog-row flog-row--fields">' +
          '<div class="flog-field">' +
            '<label class="flog-label" for="flog-HeartRate">Avg heart rate <span class="flog-label__note">(bpm, optional)</span></label>' +
            '<input class="flog-input flog-input--number flog-input--short" type="number" inputmode="numeric" min="30" max="250" step="1" id="flog-HeartRate" name="HeartRate" value="' + esc(entry.HeartRate != null ? entry.HeartRate : '') + '" aria-describedby="flog-error-HeartRate">' +
            fieldError('HeartRate') +
          '</div>' +
          '<div class="flog-field">' +
            '<label class="flog-label" for="flog-Weight">Weight <span class="flog-label__note">(lb, optional)</span></label>' +
            '<input class="flog-input flog-input--number flog-input--short" type="number" inputmode="decimal" min="50" max="700" step="0.1" id="flog-Weight" name="Weight" value="' + esc(entry.Weight != null ? entry.Weight : '') + '" aria-describedby="flog-error-Weight">' +
            fieldError('Weight') +
          '</div>' +
        '</div>' +
        '<div class="flog-field">' +
          '<label class="flog-label" for="flog-Details">Comments</label>' +
          '<textarea class="flog-input flog-input--text" id="flog-Details" name="Details" rows="3">' + esc(entry.Details || '') + '</textarea>' +
        '</div>' +
      '</div>' +
      '<div class="flog-actions" data-actions>' +
        '<button type="submit" class="flog-btn flog-btn--primary">' + icon('check') + (editing ? 'Save changes' : 'Log activity') + '</button>' +
        '<a class="flog-btn flog-btn--quiet" href="' + homeUrl(null, entry.Date) + '">Cancel</a>' +
        (editing ? '<button type="button" class="flog-btn flog-btn--danger flog-actions__delete" data-delete>' + icon('trash') + 'Delete</button>' : '') +
      '</div>' +
      // Stroke Check (since 2026-12-08): Swim Tools' "Something hurts?",
      // in Workout Generator. FLOG keeps no pain data; an idea for Bonfire
      '<p class="flog-form__stroke-check">Did something hurt while you swam? <a href="' + STROKE_CHECK_URL + '?symptom=open&user=' + encodeURIComponent(SWIMMER) + '">Check your stroke</a></p>' +
      (editing
        ? '<div class="flog-confirm" data-confirm role="group" aria-labelledby="flog-confirm-title" hidden>' +
            '<h2 class="flog-confirm__title" id="flog-confirm-title" tabindex="-1">Delete this activity?</h2>' +
            '<p class="flog-confirm__text">' + esc(workoutName(entry)) + ' on ' + esc(longDate(entry.Date)) + '. This can’t be undone.</p>' +
            '<div class="flog-actions">' +
              '<button type="button" class="flog-btn flog-btn--danger-solid" data-confirm-delete>' + icon('trash') + 'Delete activity</button>' +
              '<button type="button" class="flog-btn flog-btn--quiet" data-keep>Keep it</button>' +
            '</div>' +
          '</div>'
        : '') +
    '</form>';
  }

  // A workout in a few words: "1,650 yd swim", "Running, 5 mi", "Yoga"
  function workoutName(w) {
    if (isSwim(w)) return formatRaw(w) + ' swim';
    return activityOf(w.ActivityType).name + (w.RawDistance != null ? ', ' + formatRaw(w) : '');
  }

  // The swimmer's settings. Each default says what it sets: a new
  // workout's course, the unit totals are shown in, the calendar's view.
  // Preferences (since 2026-11-23): each question stacked, its label then its
  // control, in the legacy FLOG's words. Save is off until something
  // changes and takes you to the calendar; Cancel goes back to it unsaved.
  // Heart rate and weight sharing is off the page (MeasurementsPublic is
  // kept as it was).
  function renderPreferences(prefs) {
    return '<form class="flog-form flog-prefs" novalidate data-preferences-form>' +
      '<div class="flog-errors" data-errors tabindex="-1" hidden></div>' +
      '<div class="flog-card">' +
        '<h2 class="flog-card__title">Sharing</h2>' +
        '<div class="flog-check">' +
          '<input type="checkbox" class="flog-check__input" id="flog-WorkoutsPublic" name="WorkoutsPublic"' + (prefs.WorkoutsPublic ? ' checked' : '') + '>' +
          '<label class="flog-check__label" for="flog-WorkoutsPublic">Make my workouts public</label>' +
        '</div>' +
      '</div>' +
      '<div class="flog-card">' +
        '<h2 class="flog-card__title">Defaults</h2>' +
        '<fieldset class="flog-field flog-prefs__field">' +
          '<legend class="flog-label">Enter my swim distances mostly in this unit of measure <span class="flog-prefs__note">(you may change this for individual workouts)</span></legend>' +
          choices('UserDefaultDistance', TOTALS_UNITS.map(function (u) { return { id: u.id, label: u.name }; }), prefs.UserDefaultDistance) +
        '</fieldset>' +
        '<div class="flog-field flog-prefs__field">' +
          '<label class="flog-label" for="flog-UserDefaultCourse">My swim workouts are mostly done in this course <span class="flog-prefs__note">(you may change this for individual workouts)</span></label>' +
          select('UserDefaultCourse', COURSES.map(function (c) { return { id: c.id, label: c.id }; }), prefs.UserDefaultCourse) +
        '</div>' +
        '<fieldset class="flog-field flog-prefs__field">' +
          '<legend class="flog-label">Calendar default view</legend>' +
          choices('UserDefaultView', [{ id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }], prefs.UserDefaultView) +
        '</fieldset>' +
      '</div>' +
      '<div class="flog-actions">' +
        '<button type="submit" class="flog-btn flog-btn--primary" data-save disabled>' + icon('check') + 'Save preferences</button>' +
        '<a class="flog-btn flog-btn--quiet" href="' + homeUrl() + '">Cancel</a>' +
        '<p class="flog-status" role="status" data-status></p>' +
      '</div>' +
    '</form>';
  }

  // ---------- States the pages share ----------

  function renderMessage(title, text, action) {
    return '<div class="flog-card flog-message">' +
      '<h2 class="flog-message__title">' + esc(title) + '</h2>' +
      '<p>' + text + '</p>' +
      (action ? '<p>' + action + '</p>' : '') +
    '</div>';
  }

  function showLoading(el) {
    el.setAttribute('aria-busy', 'true');
    el.innerHTML = '<p class="flog-loading">Loading…</p>';
  }

  function showError(el, retry) {
    el.removeAttribute('aria-busy');
    el.innerHTML = renderMessage('We couldn’t load your Fitness Log', 'Check your connection and try again.', '<button type="button" class="flog-btn flog-btn--primary" data-retry>Try again</button>');
    el.querySelector('[data-retry]').addEventListener('click', retry);
  }

  function done(el, html) {
    el.removeAttribute('aria-busy');
    el.innerHTML = html;
  }

  // Shows what's wrong: a summary at the top linking to each field, and a
  // message under the field itself
  function showProblems(form, problems) {
    form.querySelectorAll('[aria-invalid]').forEach(function (el) { el.removeAttribute('aria-invalid'); });
    form.querySelectorAll('.flog-field__error').forEach(function (el) { el.hidden = true; el.textContent = ''; });
    var box = form.querySelector('[data-errors]');
    if (!problems.length) {
      box.hidden = true;
      return;
    }
    box.innerHTML = '<h2 class="flog-errors__title">' + (form.matches('[data-swim-form]') ? 'Check your activity' : 'Check these') + '</h2><ul>' + problems.map(function (p) {
      var target = p.field && form.querySelector('[name="' + p.field + '"]');
      return '<li>' + (target ? '<a href="#' + target.id + '">' + esc(p.message) + '</a>' : esc(p.message)) + '</li>';
    }).join('') + '</ul>';
    box.hidden = false;
    problems.forEach(function (p) {
      if (!p.field) return;
      var msg = form.querySelector('#flog-error-' + p.field);
      if (msg) {
        msg.textContent = p.message;
        msg.hidden = false;
      }
      form.querySelectorAll('[name="' + p.field + '"]').forEach(function (el) { el.setAttribute('aria-invalid', 'true'); });
    });
    box.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var el = form.querySelector(a.getAttribute('href'));
        if (el) el.focus();
      });
    });
    box.focus();
  }

  // ---------- Pages ----------

  // Home: the calendar, a week or a month
  function home() {
    var view = params.get('view');
    var date = validDate(params.get('date')) ? params.get('date') : today();
    var prefs;
    var selected = null;
    var monthEntries = [];
    var flash = takeFlash();

    function load() {
      showLoading(app);
      // Events can't stop the calendar: if they don't load, no nudge
      var events = api.getEvents().catch(function () { return null; });
      var progress = api.getGtdProgress().catch(function () { return []; });
      var awards = api.getGtdAwards().catch(function () { return null; });
      Promise.all([api.getPreferences(), api.getTotals(today()), events, progress, awards]).then(function (r) {
        prefs = r[0];
        if (['week', 'month'].indexOf(view) < 0) view = prefs.UserDefaultView || 'week';
        var lifetime = r[1].lifetime;
        var firstTime = !lifetime.NumSessions && !(lifetime.Other && lifetime.Other.NumSessions);
        // Not in a virtual event: a nudge toward Events, above the calendar.
        // In Go the Distance: its card, under the calendar (since 2026-12-04)
        var notIn = r[2] && !r[2].current.length;
        var gtd = r[2] && r[2].current.filter(function (e) { return e.Series === 'gtd'; })[0];
        var gtdProgress = gtd && r[3].filter(function (p) { return p.eventId === gtd.EventID; })[0];
        done(app,
          (flash ? '<p class="flog-flash" role="status">' + icon('check-circle') + esc(flash) + '</p>' : '') +
          (firstTime ? renderMessage('Welcome to your Fitness Log', 'Log each workout to see your weeks, months and totals add up. It only takes a few seconds after practice.', '<a class="flog-btn flog-btn--primary" href="' + pageUrl('log-swim') + '">' + icon('plus') + 'Log your first activity</a>') : '') +
          (notIn && !firstTime ? '<p class="flog-nudge">' + icon('flag') + '<span>Make your swims count: join a virtual event, from Go the Distance to Swim the Nile. <a href="' + pageUrl('events') + '">See events</a></span></p>' : '') +
          '<div class="flog-toolbar">' +
            '<div class="flog-seg" role="group" aria-label="Show your workouts by">' +
              ['week', 'month'].map(function (v) {
                return '<button type="button" data-view="' + v + '" aria-pressed="' + (v === view) + '">' + icon('calendar') + v.charAt(0).toUpperCase() + v.slice(1) + '</button>';
              }).join('') +
            '</div>' +
            '<div class="flog-pager">' +
              '<button type="button" class="flog-icon-btn" data-step="-1">' + icon('chevron-left') + '<span class="visually-hidden" data-step-label>Previous</span></button>' +
              '<h2 class="flog-pager__label" data-label aria-live="polite"></h2>' +
              '<button type="button" class="flog-icon-btn" data-step="1">' + icon('chevron-right') + '<span class="visually-hidden" data-step-label>Next</span></button>' +
              '<button type="button" class="flog-btn flog-btn--quiet flog-btn--small" data-today>Today</button>' +
            '</div>' +
          '</div>' +
          '<p class="flog-summary" data-summary></p>' +
          '<div class="flog-body" data-body></div>' +
          (gtdProgress ? renderGtdCard(gtdProgress, r[4]) : ''));
        app.querySelector('.flog-toolbar').addEventListener('click', onToolbar);
        app.querySelector('[data-body]').addEventListener('click', onBody);
        draw();
      }, function () { showError(app, load); });
    }

    // The view and date go in the page's own URL, so it can be bookmarked
    function setUrl() {
      var q = new URLSearchParams(location.search);
      q.set('view', view);
      q.set('date', date);
      history.replaceState(null, '', location.pathname + '?' + q.toString());
    }

    function range() {
      if (view === 'week') return { from: weekStart(date), to: addDays(weekStart(date), 6) };
      return { from: monthStart(date), to: monthEnd(date) };
    }

    function draw() {
      setUrl();
      app.querySelectorAll('[data-view]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-view') === view)); });
      var label = app.querySelector('[data-label]');
      var summary = app.querySelector('[data-summary]');
      var body = app.querySelector('[data-body]');
      var r = range();
      label.textContent = view === 'week' ? weekLabel(r.from) : monthLabel(r.from);
      app.querySelectorAll('[data-step-label]').forEach(function (s, i) { s.textContent = (i ? 'Next ' : 'Previous ') + view; });
      app.querySelector('[data-step="1"]').disabled = addDays(r.to, 1) > today();
      showLoading(body);
      summary.textContent = '';
      api.getEntries(r).then(function (entries) {
        summary.textContent = summaryText(entries, prefs, view === 'week' ? 'this week' : 'this month');
        if (view === 'week') {
          done(body, renderWeek(r.from, entries));
        } else {
          monthEntries = entries;
          if (!selected || selected < r.from || selected > r.to) selected = today() >= r.from && today() <= r.to ? today() : null;
          done(body, renderMonth(r.from, entries, prefs, selected));
        }
      }, function () { showError(body, draw); });
    }

    function onToolbar(e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-view')) {
        view = b.getAttribute('data-view');
      } else if (b.hasAttribute('data-step')) {
        var step = Number(b.getAttribute('data-step'));
        date = view === 'week' ? addDays(date, 7 * step) : addMonths(date, step);
        if (view === 'month') selected = null;
      } else if (b.hasAttribute('data-today')) {
        date = today();
        selected = today();
      } else {
        return;
      }
      draw();
    }

    function onBody(e) {
      var day = e.target.closest('[data-day]');
      if (day) {
        selected = day.getAttribute('data-day');
        var body = app.querySelector('[data-body]');
        body.innerHTML = renderMonth(monthStart(date), monthEntries, prefs, selected);
        body.querySelector('[data-day="' + selected + '"]').focus();
      }
    }

    load();
  }

  // Reads the workout form into a FLOG entry: a swim's course, stroke and
  // distance; another activity's distance only if it has one and it's given
  function readWorkoutForm(form) {
    var f = form.elements;
    var num = function (v) { return v === '' ? null : Number(v); };
    var activity = Number(f.ActivityType.value);
    var entry = {
      Date: f.Date.value,
      ActivityType: activity,
      DurationMinutes: num(f.DurationMinutes.value.trim()),
      Details: f.Details.value.trim(),
      Intensity: form.querySelector('[data-slider]').classList.contains('is-unrated') ? null : num(f.Intensity.value),
      HeartRate: num(f.HeartRate.value.trim()),
      Weight: num(f.Weight.value.trim())
    };
    var distance = num(f.RawDistance.value.trim());
    if (activity === SWIMMING) {
      entry.RawDistanceCourse = f.RawDistanceCourse.value;
      entry.RawDistance = distance;
      entry.RawDistanceUnit = f.RawDistanceUnit.value;
      entry.Stroke = f.Stroke.value || null;
    } else if (activityOf(activity).units && distance != null) {
      entry.RawDistance = distance;
      entry.RawDistanceUnit = f.RawDistanceUnit.value;
    }
    return entry;
  }

  // The units on offer: a pool swim's own (one: yards for SCY, meters for
  // SCM and LCM), any swimming unit in open water or Other, and another
  // activity's own (api/flog/core.mjs checks the same)
  var COURSE_UNITS = { SCY: ['Y'], SCM: ['M'], LCM: ['M'], OW: ['Y', 'M', 'mi'], Other: ['Y', 'M', 'mi'] };
  function unitOptions(activity, course) {
    var ids = activity === SWIMMING ? COURSE_UNITS[course] || COURSE_UNITS.Other : activityOf(activity).units || [];
    return ids.map(function (id) { return { id: id, label: unitOf(id).label }; });
  }

  // The unit a new choice starts in: a pool's own; open water and Other in
  // the swimmer's Totals unit; another activity in its first
  function unitFor(activity, course, prefs) {
    var ids = unitOptions(activity, course).map(function (o) { return o.id; });
    if (activity === SWIMMING && ids.length > 1 && ids.indexOf(prefs.UserDefaultDistance) >= 0) return prefs.UserDefaultDistance;
    return ids[0];
  }

  // The form's behaviour, for Log and Edit
  // `entry`: the workout being edited (null when logging a new one)
  function wireSwimForm(form, prefs, entry) {
    var entryId = entry ? entry.EntryID : null;
    var unitTouched = entryId != null;
    var durationAs = form.querySelector('[data-duration-as]');
    var word = form.querySelector('[data-intensity-word]');
    function showDuration() {
      var m = Number(form.elements.DurationMinutes.value);
      durationAs.textContent = m >= 60 && m <= 1440 ? '= ' + formatDuration(m) : '';
    }
    // The unit's options for the activity and course. The unit stays if the
    // swimmer chose it and it's still on offer; otherwise it's the new one's.
    function setUnits() {
      var activity = Number(form.elements.ActivityType.value);
      var unit = form.elements.RawDistanceUnit;
      var options = unitOptions(activity, form.elements.RawDistanceCourse.value);
      if (!options.length) return;
      var keep = unitTouched && options.some(function (o) { return o.id === unit.value; });
      var value = keep ? unit.value : unitFor(activity, form.elements.RawDistanceCourse.value, prefs);
      unit.innerHTML = options.map(function (o) {
        return '<option value="' + esc(o.id) + '">' + esc(o.label) + '</option>';
      }).join('');
      unit.value = value;
      unit.parentNode.querySelector('.flog-select__value').textContent = unit.options[unit.selectedIndex].text;
      // One unit: nothing to choose, so it reads as plain text
      unit.disabled = options.length === 1;
      unit.parentNode.classList.toggle('is-fixed', options.length === 1);
    }
    // A swim: course, stroke and a required distance. Another activity:
    // an optional distance if it has one.
    function setActivity() {
      var activity = Number(form.elements.ActivityType.value);
      var swim = activity === SWIMMING;
      form.querySelectorAll('[data-swim-only]').forEach(function (el) { el.hidden = !swim; });
      form.querySelector('[data-distance]').hidden = !swim && !activityOf(activity).units;
      form.querySelector('[data-distance-note]').innerHTML = swim ? '' : ' <span class="flog-label__note">(optional)</span>';
      form.elements.RawDistance.required = swim;
      setUnits();
    }
    form.addEventListener('change', function (e) {
      if (e.target.name === 'RawDistanceUnit') unitTouched = true;
      if (e.target.name === 'ActivityType') {
        unitTouched = false;
        setActivity();
      }
      if (e.target.name === 'RawDistanceCourse') setUnits();
    });
    setActivity();
    form.elements.DurationMinutes.addEventListener('input', showDuration);
    // Its word goes in the label, as on Race Tools
    wireSlider(form.querySelector('[data-slider]'), function (v) {
      word.textContent = v ? '· ' + INTENSITY_WORDS[v] : '(optional)';
    });
    showDuration();

    var saving = false;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (saving) return;
      var input = readWorkoutForm(form);
      if (entryId != null) input.EntryID = entryId;
      // The form doesn't ask for calories; an edit keeps the workout's own
      if (entry && entry.Calories != null) input.Calories = entry.Calories;
      saving = true;
      api.saveEntry(input).then(function (saved) {
        setFlash((entryId != null ? 'Saved: ' : 'Logged: ') + workoutName(saved) + ' on ' + shortDate(saved.Date) + '.');
        location.href = homeUrl(null, saved.Date);
      }, function (err) {
        saving = false;
        showProblems(form, (err && err.problems) || [{ field: null, message: 'We couldn’t save your activity. Try again.' }]);
      });
    });

    if (entryId == null) return;
    var actions = form.querySelector('[data-actions]');
    var confirm = form.querySelector('[data-confirm]');
    form.querySelector('[data-delete]').addEventListener('click', function () {
      actions.hidden = true;
      confirm.hidden = false;
      confirm.querySelector('#flog-confirm-title').focus();
    });
    form.querySelector('[data-keep]').addEventListener('click', function () {
      confirm.hidden = true;
      actions.hidden = false;
      form.querySelector('[data-delete]').focus();
    });
    form.querySelector('[data-confirm-delete]').addEventListener('click', function (e) {
      var date = form.elements.Date.defaultValue;
      e.currentTarget.disabled = true;
      api.deleteEntry(entryId).then(function () {
        setFlash('Activity deleted.');
        location.href = homeUrl(null, date);
      }, function (err) {
        e.currentTarget.disabled = false;
        showProblems(form, (err && err.problems) || [{ field: null, message: 'We couldn’t delete your activity. Try again.' }]);
      });
    });
  }

  function logSwim() {
    function load() {
      showLoading(app);
      api.getPreferences().then(function (prefs) {
        var date = params.get('date');
        if (!validDate(date) || date > today()) date = today();
        var entry = { Date: date, ActivityType: SWIMMING, RawDistanceCourse: prefs.UserDefaultCourse, RawDistanceUnit: unitFor(SWIMMING, prefs.UserDefaultCourse, prefs) };
        done(app, renderWorkoutForm(entry, prefs, 'new'));
        wireSwimForm(app.querySelector('[data-swim-form]'), prefs, null);
      }, function () { showError(app, load); });
    }
    load();
  }

  function editSwim() {
    var id = params.get('id');
    function load() {
      showLoading(app);
      Promise.all([api.getPreferences(), api.getEntry(id)]).then(function (r) {
        done(app, renderWorkoutForm(r[1], r[0], 'edit'));
        wireSwimForm(app.querySelector('[data-swim-form]'), r[0], r[1]);
      }, function (err) {
        if (err && err.status === 404) {
          done(app, renderMessage('We couldn’t find that activity', 'It may have been deleted.', '<a class="flog-btn flog-btn--primary" href="' + homeUrl() + '">Back to your Fitness Log</a>'));
        } else {
          showError(app, load);
        }
      }).catch(function (err) {
        // The form failed to draw: say so, never leave "Loading…"
        if (window.console) console.error(err);
        showError(app, load);
      });
    }
    load();
  }

  // Totals: swims, or all workouts (?show=all, kept in the URL)
  function totals() {
    var show = params.get('show') === 'all' ? 'all' : 'swims';
    function load() {
      showLoading(app);
      Promise.all([api.getPreferences(), api.getTotals(today())]).then(function (r) {
        function draw() {
          done(app, renderTotals(r[1], r[0], show));
          var q = new URLSearchParams(location.search);
          if (show === 'all') q.set('show', 'all');
          else q.delete('show');
          history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q.toString() : ''));
        }
        draw();
        app.addEventListener('click', function (e) {
          var b = e.target.closest('[data-show]');
          if (!b || b.getAttribute('data-show') === show) return;
          show = b.getAttribute('data-show');
          draw();
          app.querySelector('[data-show="' + show + '"]').focus();
        });
      }, function () { showError(app, load); });
    }
    load();
  }

  // Events: the virtual events, signed up, removed or neither. Signing up
  // here is the mockup's; in production it's the event's registration.
  function events() {
    // The events, their progress, this year's and lifetime swims and, in Go
    // the Distance, its months (in the Totals default unit)
    function fetchAll() {
      var awards = api.getGtdAwards().catch(function () { return null; });
      return Promise.all([api.getEvents(), api.getGtdProgress(), api.getTotals(today()), api.getPreferences(), awards]).then(function (r) {
        var gtd = r[0].current.filter(function (e) { return e.Series === 'gtd'; })[0];
        var months = gtd ? api.getMonthlyProgress(gtd.EventID).catch(function () { return null; }) : null;
        return Promise.resolve(months).then(function (rows) {
          return { view: r[0], progress: r[1], swum: { year: r[2].year.TotalYards, lifetime: r[2].lifetime.TotalYards }, monthly: rows ? { rows: rows, unit: r[3].UserDefaultDistance } : null, awards: r[4] };
        });
      });
    }
    function load() {
      showLoading(app);
      fetchAll().then(draw, function () { showError(app, load); });
    }
    function draw(d) {
      done(app, renderEvents(d.view, d.progress, d.swum, d.monthly, d.awards));
    }
    function save(id, value, flash) {
      api.saveEvent(id, value).then(fetchAll).then(function (d) {
        draw(d);
        var title = app.querySelector('[data-event-card="' + id + '"] .flog-card__title');
        title.setAttribute('tabindex', '-1');
        title.insertAdjacentHTML('afterend', '<p class="flog-flash" role="status">' + icon('check-circle') + esc(flash) + '</p>');
        title.focus();
      }, function (err) {
        showProblems(app, (err && err.problems) || [{ field: null, message: 'We couldn’t save that. Try again.' }]);
      });
    }
    app.addEventListener('click', function (e) {
      var t = e.target;
      // Remove yourself: confirm first
      var remove = t.closest('[data-remove]');
      if (remove) {
        var confirm = app.querySelector('[data-confirm="' + remove.getAttribute('data-remove') + '"]');
        remove.hidden = true;
        confirm.hidden = false;
        confirm.querySelector('.flog-confirm__title').focus();
        return;
      }
      var keep = t.closest('[data-keep]');
      if (keep) {
        var id = keep.getAttribute('data-keep');
        app.querySelector('[data-confirm="' + id + '"]').hidden = true;
        var again = app.querySelector('[data-remove="' + id + '"]');
        again.hidden = false;
        again.focus();
        return;
      }
      var show = t.closest('[data-past-show]');
      if (show) {
        app.querySelectorAll('[data-past-more]').forEach(function (li) { li.hidden = false; });
        show.parentNode.remove();
        var first = app.querySelector('[data-past-more]');
        if (first) { first.setAttribute('tabindex', '-1'); first.focus(); }
        return;
      }
      var b = t.closest('[data-event]');
      if (!b) return;
      var join = b.getAttribute('data-signed-up') === 'true';
      b.disabled = true;
      save(b.getAttribute('data-event'), { SignedUp: join }, join ? (b.hasAttribute('data-reenter') ? 'You’re back in.' : 'You’re signed up.') : 'Removed. Your swims stay in your log.');
    });
    app.addEventListener('submit', function (e) {
      var form = e.target.closest('[data-event-form]');
      if (!form) return;
      e.preventDefault();
      var goal = Number(form.elements.GoalRawDistance.value);
      save(form.getAttribute('data-event-form'), { SignedUp: true, GoalRawDistance: goal }, (form.hasAttribute('data-reenter') ? 'You’re back in.' : 'You’re signed up.') + ' Every swim you log this year counts.');
    });
    load();
  }

  function preferences() {
    function load() {
      showLoading(app);
      api.getPreferences().then(function (prefs) {
        done(app, renderPreferences(prefs));
        var form = app.querySelector('[data-preferences-form]');
        var saveButton = form.querySelector('[data-save]');
        var checked = function (name) {
          var el = form.querySelector('[name="' + name + '"]:checked');
          return el ? el.value : null;
        };
        var values = function () {
          return {
            WorkoutsPublic: form.elements.WorkoutsPublic.checked,
            // Not on the page since 2026-11-23: kept as it was
            MeasurementsPublic: !!prefs.MeasurementsPublic,
            UserDefaultDistance: checked('UserDefaultDistance'),
            UserDefaultCourse: form.elements.UserDefaultCourse.value,
            UserDefaultView: checked('UserDefaultView')
          };
        };
        // Save is on only while something differs from what's saved
        var saved = JSON.stringify(values());
        var sync = function () { saveButton.disabled = JSON.stringify(values()) === saved; };
        form.addEventListener('change', sync);
        form.addEventListener('input', sync);
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          if (saveButton.disabled) return;
          saveButton.disabled = true;
          api.savePreferences(values()).then(function () {
            setFlash('Preferences saved.');
            window.location.href = homeUrl();
          }, function (err) {
            sync();
            showProblems(form, (err && err.problems) || [{ field: null, message: 'We couldn’t save your preferences. Try again.' }]);
          });
        });
      }, function () { showError(app, load); });
    }
    load();
  }

  // ---------- Start ----------

  // FLOG is for members: logged out, or not a member, there's nothing to show
  if (!USER.loggedIn) {
    root.classList.add('is-guest');
    done(app, renderMessage('Log in to see your Fitness Log', 'Your Fitness Log keeps every workout you log, with weekly, monthly and lifetime totals.', '<a class="flog-btn flog-btn--primary" href="/account/myusmslogin/">Log in</a>'));
    return;
  }
  if (!USER.membershipTier) {
    root.classList.add('is-guest');
    done(app, renderMessage('The Fitness Log is for U.S. Masters Swimming members', 'Members log every workout and see their weekly, monthly and lifetime totals.', '<a class="flog-btn flog-btn--primary" href="/join-usms/membership-comparison.html">Join U.S. Masters Swimming</a>'));
    return;
  }

  ({ home: home, 'log-swim': logSwim, 'edit-swim': editSwim, totals: totals, events: events, preferences: preferences })[PAGE]();
})();
