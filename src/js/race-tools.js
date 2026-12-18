// Swim Tools v2: one swimmer context (course, stroke) feeds every tool on the
// page, and each tool's inputs live in an editor modal. All results are sample
// math, not USMS-approved formulas. Time Predictions works as v4's:
// your bests against your age group's USMS rankings (Top Times), projecting
// the distances you haven't raced; split strategies are a linear pace trend
// plus a dive-start allowance on the first split.
(function () {
  var root = document.querySelector('.swim-deck');
  if (!root) return;
  // Which page: Race Tools has Race Metrics and Calculators, Training Tools
  // (since 2026-10-27) Training Metrics and Pace and calories. Each renders
  // only its own.
  var RACE_PAGE = !!document.getElementById('race-planning');
  var TRAINING_PAGE = !!document.getElementById('training-metrics');

  var COURSES = {
    SCY: { factor: 1, unit: 'yd', name: 'short course yards' },
    SCM: { factor: 1.10, unit: 'm', name: 'short course meters' },
    LCM: { factor: 1.12, unit: 'm', name: 'long course meters' }
  };
  // Calorie burn: CAL_PER_MIN for freestyle at REF_PACE (per 100 yd) for a
  // 165 lb swimmer (no weight is asked for), scaled by stroke and by how much
  // faster or slower the swim was than REF_PACE. Sample math, not a
  // published formula.
  var CAL_PER_MIN = 7.2;
  var REF_PACE = 105;    // seconds per 100 yd, a moderate pace
  // No stroke (a mixed workout) burns at the freestyle rate
  var STROKE_BURN = { '': 1, Free: 1, Back: 0.9, Breast: 1.05, Fly: 1.35, IM: 1.1 };
  // Individual events by course and stroke; Back, Breast and Fly share a list.
  var FREE_YARDS = [50, 100, 200, 500, 1000, 1650];
  var FREE_METERS = [50, 100, 200, 400, 800, 1500];
  var EVENTS = {
    SCY: { Free: FREE_YARDS, stroke: [50, 100, 200], IM: [100, 200, 400] },
    SCM: { Free: FREE_METERS, stroke: [50, 100, 200], IM: [100, 200, 400] },
    LCM: { Free: FREE_METERS, stroke: [50, 100, 200], IM: [200, 400] }
  };
  // Equivalent distances, kept when switching between yards and meters
  var EQUIVALENT = { 500: 400, 1000: 800, 1650: 1500, 400: 500, 800: 1000, 1500: 1650 };
  var TREND = { even: 0, fast: 0.06, neg: -0.05 };
  var DIVE = 1.8; // seconds a dive start takes off the first split

  // USMS age groups with a slowdown factor relative to 25-29. 25-29 through
  // 65-69 match the design reference's sample times; the rest are filled in
  // along the same curve. Sample values, not USMS data.
  var AGE_GROUPS = [
    [18, '18–24', 1.000], [25, '25–29', 1.000], [30, '30–34', 1.008],
    [35, '35–39', 1.018], [40, '40–44', 1.038], [45, '45–49', 1.062],
    [50, '50–54', 1.103], [55, '55–59', 1.135], [60, '60–64', 1.170],
    [65, '65–69', 1.208], [70, '70–74', 1.270], [75, '75–79', 1.350],
    [80, '80–84', 1.460], [85, '85–89', 1.600], [90, '90–94', 1.800],
    [95, '95–99', 2.050], [100, '100+', 2.400]
  ].map(function (g) { return { min: g[0], label: g[1], factor: g[2] }; });
  var AGE_ROWS = 7; // your group plus up to three younger and three older

  var lastEvent = null; // course, distance and stroke at the last render

  var state = {
    course: 'SCY', stroke: 'Free', distance: '200', age: '27',
    // Your age group, by its youngest age, when we don't know your age
    // (logged out, or no birth date on the profile): 45-49
    ageGroup: '45',
    // Sex, when we don't know it (logged out, or no gender on the profile)
    sex: 'Men',
    view: 'chart', strategy: 'even',
    predHidden: {}, // Time Predictions: lines turned off (you, mid, low, ten, top)
    // The swim Training Metrics are worked out from (its settings modal)
    // The Training Metrics swim (Your Swim). stroke is optional: '' for a
    // mixed workout.
    // Time and pace (per 100) both show; the one changed last (source) is
    // used, and the other is worked out from it
    // effort: how hard it felt, '1' to '10', or '' (not rated; Effort's
    // buttons, data-optional)
    metrics: { course: 'SCY', distance: '1650', time: '22:30.00', pace: '', source: 'time', stroke: '', effort: '' },
    // Race history, oldest first; the predictor is built from it (loadRaces)
    races: [],
    // The Add a Race form; reset from Your Event each time it opens
    newRace: { course: 'SCY', distance: '200', stroke: 'Free', time: '', date: '' },
    // The Add to Log form's swim
    newLog: { date: '', distance: '', course: 'SCY', time: '', stroke: '', effort: '' },
    racesExpanded: false,   // Your Races: all of them, not just the newest few
    racesFilter: { course: '', stroke: '', distance: '' }, // Your Races' filters ('' is All); not saved
    // Convert a Time (Time Conversions): its own event, and a time or a pace
    // (per 100); the one changed last (source) is used and the other worked
    // out from it
    conv: { course: 'SCY', distance: '200', stroke: 'Free', time: '', pace: '', source: 'time' },
    // Top 10 by Decade's event, in the lists' course; follows Your Event
    // (followEvent) until the card's own controls change it
    tens: { stroke: 'Free', distance: '200' },
    // Race Splits goal time. Empty means use the event's time (your best,
    // projected time or the age-group median).
    goal: '',
    interval: '50' // Race Splits: every 50, or the closest interval that divides the distance (fitInterval)
  };

  // ---------- Time helpers ----------

  // "1:02.34" or "27.80" to seconds; NaN when it can't be read
  function parse(text) {
    var parts = String(text).trim().split(':');
    if (parts.length > 2 || parts[parts.length - 1] === '') return NaN;
    var secs = parts.length === 2 ? Number(parts[0]) * 60 + Number(parts[1]) : Number(parts[0]);
    return secs > 0 ? secs : NaN;
  }

  // Race time, m:ss.hh
  function race(s) {
    if (!isFinite(s)) return '—';
    s = Math.round(s * 100) / 100;
    var m = Math.floor(s / 60), r = (s - m * 60).toFixed(2);
    return m ? m + ':' + (r < 10 ? '0' : '') + r : r;
  }

  // ---------- Three-box time fields (TimeField.njk) ----------

  function timeParts(group) {
    return {
      m: group.querySelector('[data-time-part="m"]'),
      s: group.querySelector('[data-time-part="s"]'),
      h: group.querySelector('[data-time-part="h"]')
    };
  }

  // The boxes as one "m:ss.hh" value, '' when all are empty. A lone seconds
  // digit is seconds (5 is 05); a lone hundredths digit is tenths (5 is 50).
  // A field without a hundredths box (e.g. a pace) reads as .00.
  function readTimeField(group) {
    var p = timeParts(group), h = p.h ? p.h.value : '';
    if (!p.m.value && !p.s.value && !h) return '';
    return Number(p.m.value || 0) + ':' + ('0' + (p.s.value || '0')).slice(-2) +
      '.' + (h + '00').slice(0, 2);
  }

  // Split a time into the boxes (or into their placeholders); to the whole
  // second for a field without a hundredths box
  function splitTime(secs, wholeSeconds) {
    secs = wholeSeconds ? Math.round(secs) : Math.round(secs * 100) / 100;
    var m = Math.floor(secs / 60), s = Math.floor(secs - m * 60);
    var h = Math.round((secs - m * 60 - s) * 100);
    return { m: m ? String(m) : '', s: ('0' + s).slice(-2), h: ('0' + h).slice(-2) };
  }

  function fillTimeField(group, value) {
    var p = timeParts(group), v = value ? splitTime(parse(value), !p.h) : { m: '', s: '', h: '' };
    p.m.value = v.m; p.s.value = v.s;
    if (p.h) p.h.value = v.h;
  }

  function setTimePlaceholders(group, secs) {
    var p = timeParts(group), v = isFinite(secs) ? splitTime(secs, !p.h) : { m: 'mm', s: 'ss', h: 'hh' };
    p.m.placeholder = v.m || '0'; p.s.placeholder = v.s;
    if (p.h) p.h.placeholder = v.h;
  }

  function markTimeField(group, ok) {
    group.querySelectorAll('[data-time-part]').forEach(function (el) {
      el.setAttribute('aria-invalid', String(!ok));
    });
  }

  // A time value needs seconds under 60
  function validEntry(text) {
    var m = /:(\d+)/.exec(text);
    return isFinite(parse(text)) && !(m && Number(m[1]) >= 60);
  }

  // "a Free race", "an IM race"
  function aStroke(stroke) {
    return (/^[AEIOU]/.test(stroke) ? 'an ' : 'a ') + stroke;
  }

  // Pace, m:ss
  function clock(s) {
    if (!isFinite(s)) return '—';
    s = Math.round(s);
    var r = s % 60;
    return Math.floor(s / 60) + ':' + (r < 10 ? '0' : '') + r;
  }

  // ---------- Calculations ----------

  function eventsFor(course, stroke) {
    return EVENTS[course][stroke] || EVENTS[course].stroke;
  }

  // Keep the context distance a real event for its course and stroke: the
  // equivalent distance after a yards/meters switch, otherwise the nearest.
  function fitDistance(settings, list) {
    var d = Number(settings.distance);
    if (list.indexOf(d) < 0 && list.indexOf(EQUIVALENT[d]) >= 0) d = EQUIVALENT[d];
    if (list.indexOf(d) < 0) {
      d = list.reduce(function (best, x) {
        return Math.abs(Math.log(x / d)) < Math.abs(Math.log(best / d)) ? x : best;
      });
    }
    settings.distance = String(d);
  }

  // A race's time for the matching event in another course: the same
  // distance, or its yards/meters equivalent (500 yd and 400 m), scaled by
  // course and distance. NaN when that course has no matching event.
  function convertRace(r, course) {
    var d = Number(r.distance), list = eventsFor(course, r.stroke);
    var target = list.indexOf(d) >= 0 ? d : list.indexOf(EQUIVALENT[d]) >= 0 ? EQUIVALENT[d] : 0;
    if (!target) return { d: 0, secs: NaN };
    return { d: target, secs: parse(r.time) / COURSES[r.course].factor * COURSES[course].factor * target / d };
  }

  // Only races swum in the selected age group count, so a long history
  // predicts from how you swim now, not from your lifetime bests. Races
  // without an age (no birth date to work it out) always count.
  function inAgeGroup(r) {
    if (r.age == null) return true;
    return groupOf(r.age) === ageGroup();
  }

  // The age group an age falls in, or null under 18
  function groupOf(age) {
    var found = null;
    AGE_GROUPS.forEach(function (g) { if (age >= g.min) found = g; });
    return found;
  }

  function ageGroup() {
    var min = Number(state.ageGroup);
    return AGE_GROUPS.filter(function (g) { return g.min === min; })[0] || AGE_GROUPS[1];
  }

  // The same distance in another course's list, or its yards/meters
  // equivalent; 0 when there's neither
  function matchDistance(d, course, stroke) {
    var list = eventsFor(course, stroke);
    return list.indexOf(d) >= 0 ? d : list.indexOf(EQUIVALENT[d]) >= 0 ? EQUIVALENT[d] : 0;
  }

  // ---------- Rankings: USMS Top Times ----------

  // As on v4: the Top Times API's static files
  // (docs/api/top-times.openapi.yaml), one event's full ranking per season,
  // gender, age group and course, fetched as the predictor needs it. Which
  // exist is listed in available.json (fetched at start). A course with no
  // files of its own uses SCY's, converted.
  var DATA_BASE = '/data/top-times/';
  var AVAILABLE = null;  // its datasets, once available.json is in
  var RANKS = {};        // url: 'loading', null (no ranking), or the file's ranking
  var renderQueued = false;

  // "50-54", as the files name an age group
  function ageKey(group) {
    var k = AGE_GROUPS.indexOf(group), next = AGE_GROUPS[k + 1];
    return group.min + '-' + (next ? next.min - 1 : group.min + 4);
  }

  function request(url) {
    RANKS[url] = 'loading';
    fetch(url).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (data) {
      // Each swim's time, with its name and published place (Age Group
      // Rank finds yours by them)
      var swims = data && data.swimmers ? data.swimmers.filter(function (x) { return isFinite(parse(x.time)); }) : [];
      RANKS[url] = swims.length ? {
        n: data.total || swims.length, truncated: !!data.truncated, seasonLabel: data.seasonLabel,
        // 'usms' (real) or 'synthetic' (modeled), which the page must say
        synthetic: data.provenance === 'synthetic',
        times: swims.map(function (x) { return parse(x.time); }),
        names: swims.map(function (x) { return x.name || ''; }),
        places: swims.map(function (x) { return x.rank; })
      } : null;
      // One render for a batch of files arriving together
      if (!renderQueued) {
        renderQueued = true;
        setTimeout(function () { renderQueued = false; render(); }, 0);
      }
    });
  }

  // Still fetching something the page asked for
  function pending() {
    return AVAILABLE === null || Object.keys(RANKS).some(function (k) { return RANKS[k] === 'loading'; });
  }

  // An event's latest ranking (or a given season's: Race History's Top 10
  // line) for an age group and the swimmer's gender, in a course (or SCY's,
  // converted): { n, truncated, synthetic, season, times (seconds, fastest
  // first) }. null when there's none, or it isn't in yet (asking for it
  // starts the fetch).
  function groupRank(course, stroke, d, group, season) {
    var gender = swimmerGender().toLowerCase();
    if (!group || !gender || !AVAILABLE) return null;
    var age = ageKey(group), from = course.toLowerCase();
    var setsFor = function (c) {
      return AVAILABLE.filter(function (x) { return x.course === c && x.gender === gender && x.age === age; })
        .sort(function (a, b) { return b.season - a.season; });
    };
    var sets = setsFor(from);
    if (!sets.length) { from = 'scy'; sets = setsFor(from); }
    if (season) sets = sets.filter(function (x) { return x.season === season; });
    var FROM = from.toUpperCase(), fromD = matchDistance(d, FROM, stroke);
    if (!sets.length || !fromD) return null;
    var url = DATA_BASE + sets[0].season + '/' + gender + '-' + age + '/' + from + '/' + stroke.toLowerCase() + '/' + fromD + '.json';
    if (!(url in RANKS)) request(url);
    var e = RANKS[url];
    if (!e || e === 'loading') return null;
    var scale = COURSES[course].factor / COURSES[FROM].factor * d / fromD;
    return {
      n: e.n, truncated: e.truncated, synthetic: e.synthetic, seasonLabel: e.seasonLabel, converted: FROM !== course, season: sets[0].season,
      times: e.times.map(function (t) { return t * scale; }), names: e.names, places: e.places
    };
  }

  // The time at a share of the field: the slowest swim within it (NaN past
  // the end of a truncated list)
  function atShare(rank, share) {
    var i = Math.max(0, Math.ceil(rank.n * share) - 1);
    return i < rank.times.length ? rank.times[i] : NaN;
  }
  function median(rank) {
    return atShare(rank, 0.5);
  }
  function topTen(rank) {
    return rank.times[Math.min(9, rank.times.length - 1)];
  }

  // The bottom edge of a ranking: the slowest swims, without outliers. Drops
  // anything past the usual outlier fence (more than 1.5 times the middle
  // half's spread beyond its slower end), then averages the 3 slowest left.
  function typicalSlowest(rank) {
    var t = rank.times, n = t.length;
    if (!n) return NaN;
    var q = function (p) { return t[Math.min(n - 1, Math.max(0, Math.ceil(n * p) - 1))]; };
    var fence = q(0.75) + 1.5 * (q(0.75) - q(0.25));
    var kept = t.filter(function (x) { return x <= fence; }).slice(-3);
    return kept.reduce(function (a, b) { return a + b; }, 0) / kept.length;
  }

  // Why there's no ranking to compare with
  function noRankText() {
    if (pending()) return 'Loading USMS rankings…';
    if (!swimmerGender()) return 'Add your gender to your profile to compare with your age group.';
    return 'USMS rankings for ' + swimmerGender().toLowerCase() + ' ' + ageGroup().label + ' ' + state.course + ' ' + lowerStroke(state.stroke) + ' aren\'t available yet.';
  }

  // "free", "IM"
  function lowerStroke(stroke) {
    return stroke === 'IM' ? 'IM' : stroke.toLowerCase();
  }

  // ---------- Time Predictions ----------

  // Your races as the predictor reads them: { course, d, stroke, secs, date, age }
  function predRaces() {
    return state.races.map(function (r) {
      return { id: r.id, course: r.course, d: Number(r.distance), stroke: r.stroke, secs: parse(r.time), date: r.date, age: r.age };
    }).filter(function (r) { return isFinite(r.secs); });
  }
  // Only the last 8 years' races count: age adjustment covers getting
  // older, not changes in fitness or training. Undated races count.
  var WINDOW_YEARS = 8;

  // The races the predictor works from: the window's, or, when none of
  // them are in the stroke, every race in it (pool.old: all over 8 years
  // ago), so a swimmer back from a break still sees their swims, adjusted
  function predPool(stroke) {
    var all = predRaces(), t = today();
    var from = (Number(t.slice(0, 4)) - WINDOW_YEARS) + t.slice(4);
    var recent = all.filter(function (r) { return !r.date || r.date >= from; });
    var inStroke = function (r) { return r.stroke === stroke; };
    var pool = !recent.some(inStroke) && all.some(inStroke) ? all : recent;
    pool.old = pool === all && pool !== recent;
    return pool;
  }

  // The races picked in the Your Races modal, as predRaces reads them
  function pickedRaces(ids) {
    return predRaces().filter(function (r) { return ids.indexOf(r.id) >= 0; });
  }

  function fastest(list) {
    return list.reduce(function (b, r) { return !b || r.secs < b.secs ? r : b; }, null);
  }

  // "Sep 2026"
  function monthYear(date) {
    return formatDate(date).replace(/ \d+,/, '');
  }

  // A distance you've raced in this course and stroke, but not in your
  // current age group: your best earlier swim, scaled from that age group to
  // yours by how the age-group median slows (AGE_GROUPS' slowdown factors
  // where those rankings aren't in). The fastest result wins. Sets r.proj,
  // r.projFrom and r.adjusted.
  function ageAdjust(rows, races, course, stroke) {
    var group = ageGroup();
    rows.forEach(function (r) {
      if (isFinite(r.you)) return;
      races.forEach(function (x) {
        if (x.course !== course || x.stroke !== stroke || x.d !== r.d) return;
        if (x.age == null || inAgeGroup(x)) return;
        var then = groupOf(x.age);
        if (!then) return;
        var a = groupRank(course, stroke, r.d, group), b = groupRank(course, stroke, r.d, then);
        var ratio = a && b ? median(a) / median(b) : group.factor / then.factor;
        var t = x.secs * ratio;
        if (!(t >= r.proj)) {
          r.proj = t; r.adjusted = true;
          r.projFrom = 'Age-adjusted from your ' + race(x.secs) + ' at ' + x.age + (x.date ? ' (' + monthYear(x.date) + ')' : '');
        }
      });
    });
  }

  // Projected times for the distances you haven't raced in this course and
  // stroke. First your best at the same distance in another course,
  // converted; otherwise your nearest distance, scaled by how the age
  // group's median slows from that distance to this one (or by Riegel's
  // 1.06 exponent without rankings). Sets r.proj and r.projFrom.
  function project(rows, races, course, stroke) {
    rows.forEach(function (r) {
      if (isFinite(r.you)) return;
      ['SCY', 'SCM', 'LCM'].forEach(function (c) {
        if (c === course) return;
        races.forEach(function (x) {
          // only swims from your current age group (and they beat an
          // age-adjusted older swim, being real ones)
          if (x.course !== c || x.stroke !== stroke || !inAgeGroup(x)) return;
          var to = convertRace({ course: c, distance: x.d, stroke: x.stroke, time: String(x.secs) }, course);
          if (to.d === r.d && isFinite(to.secs) && (r.adjusted || !(to.secs >= r.proj))) {
            r.proj = to.secs; r.projFrom = 'your ' + c + ' ' + x.d; r.adjusted = false; r.converted = true;
          }
        });
      });
    });
    var anchors = rows.filter(function (r) { return isFinite(r.you) || isFinite(r.proj); });
    rows.forEach(function (r) {
      if (isFinite(r.you) || isFinite(r.proj) || !anchors.length) return;
      var a = anchors.reduce(function (b, x) {
        return Math.abs(Math.log(x.d / r.d)) < Math.abs(Math.log(b.d / r.d)) ? x : b;
      });
      var t = isFinite(a.you) ? a.you : a.proj;
      r.proj = isFinite(a.mid) && isFinite(r.mid) ? t * r.mid / a.mid : t * Math.pow(r.d / a.d, 1.06);
      r.projFrom = isFinite(a.you) ? 'your ' + a.d : a.adjusted ? 'your age-adjusted ' + a.d : a.projFrom;
    });
  }

  // Every event in a course and stroke (Your Event's, or Your Swim's for
  // Training Effect), as:
  //   you   your best in your current age group (NaN if you haven't raced it)
  //   proj  a projected or age-adjusted time where you haven't
  //   est   you, else proj
  //   mid, low, ten, top   your age group's median, slowest (outliers
  //         dropped), 10th place and fastest; NaN without rankings
  //   wins  est is as fast as this season's fastest: you'd have won
  // From the last 8 years' races (predPool): your current age group's are
  // real bests, earlier ones age-adjusted. rows.old: every race in the
  // stroke is older than that. ids: only these races (Race Time
  // Predictions' selection from the Your Races modal), whatever their age.
  function predictions(list, course, stroke, ids) {
    var group = ageGroup(), races = ids ? pickedRaces(ids) : predPool(stroke);
    var rows = list.map(function (d) {
      var b = fastest(races.filter(function (x) {
        return x.course === course && x.stroke === stroke && x.d === d && inAgeGroup(x);
      }));
      var r = groupRank(course, stroke, d, group);
      return {
        d: d, you: b ? b.secs : NaN, youDate: b ? b.date : '', proj: NaN,
        mid: r ? median(r) : NaN, low: r ? typicalSlowest(r) : NaN, ten: r ? topTen(r) : NaN, top: r ? r.times[0] : NaN,
        synthetic: !!(r && r.synthetic)
      };
    });
    ageAdjust(rows, races, course, stroke);
    project(rows, races, course, stroke);
    rows.forEach(function (r) {
      r.est = isFinite(r.you) ? r.you : r.proj;
      r.wins = isFinite(r.est) && isFinite(r.top) && r.est <= r.top;
    });
    rows.old = races.old;
    return rows;
  }

  function splitTimes(total, n, strategy) {
    var segs = [], sum = 0, i;
    for (i = 0; i < n; i++) {
      var x = n > 1 ? i / (n - 1) - 0.5 : 0;
      segs.push(total / n * (1 + TREND[strategy] * x));
    }
    if (n > 1) segs[0] -= DIVE;
    segs.forEach(function (s) { sum += s; });
    return segs.map(function (s) { return s * total / sum; });
  }

  // Blue ramp across the split bar, darkest first
  function rampColor(i, n) {
    var from = [0, 104, 173], to = [140, 192, 227], t = n > 1 ? i / (n - 1) : 0;
    return 'rgb(' + from.map(function (c, k) { return Math.round(c + (to[k] - c) * t); }).join(',') + ')';
  }

  // ---------- Rendering ----------

  function set(name, text) {
    document.querySelectorAll('[data-st="' + name + '"]').forEach(function (el) {
      el.textContent = text;
    });
  }

  // A text, then a "synthetic data" note in very light grey when the
  // rankings behind it are modeled (the data flags them; the page labels it)
  function setWithSynth(name, text, note) {
    document.querySelectorAll('[data-st="' + name + '"]').forEach(function (el) {
      el.textContent = text;
      if (note) {
        var span = document.createElement('span');
        span.className = 'swim-synth';
        span.textContent = ' ' + note;
        el.appendChild(span);
      }
    });
  }

  // Time Predictions' skeleton, shaped like the summary note it stands
  // in for: a kicker, a headline (two lines on phones), then the paragraph
  // (three lines on desktop, five on phones; .swim-skel--phone), and the
  // legend's pills at their usual widths
  var SKEL_LINES = '<span class="visually-hidden">Loading USMS rankings…</span>' +
    [['k', '22%'], ['l', '72%'], ['l', '40%', 1], ['b', '100%'], ['b', '96%'], ['b', '64%'], ['b', '90%', 1], ['b', '52%', 1]].map(function (x) {
      return '<span class="swim-skel swim-skel__' + x[0] + (x[2] ? ' swim-skel--phone' : '') + '" style="width: ' + x[1] + '" aria-hidden="true"></span>';
    }).join('');
  var SKEL_PILLS = [94, 94, 122, 124, 126, 127].map(function (w) {
    return '<span class="swim-skel swim-skel__pill" style="width: ' + w + 'px" aria-hidden="true"></span>';
  }).join('');

  // The pace scale. Bottom: 15 s per 100 below your shortest event (real
  // or predicted), rounded down to 5 s, but never above the fastest line
  // showing; 0:30 without a time of yours. Top: the slowest pace, at least
  // 2 s clear, rounded up to the next 15 s. Ticks on the 30 s (or minute,
  // past six) marks, plus the bottom itself.
  function paceScale(anchor, slowest, fastestPace) {
    var lo = isFinite(anchor) ? Math.floor((anchor - 15) / 5) * 5 : 30;
    if (isFinite(fastestPace)) lo = Math.min(lo, Math.floor((fastestPace - 2) / 5) * 5);
    lo = Math.max(0, lo);
    var hi = Math.max(lo + 30, Math.ceil((slowest + 2) / 15) * 15);
    var step = 30 * Math.ceil((hi - lo) / 30 / 6), ticks = [lo];
    for (var tk = Math.ceil(lo / step) * step; tk <= hi; tk += step) {
      // the bottom's own label unless a round mark sits right on top of it
      if (tk - lo < 8) ticks.pop();
      ticks.push(tk);
    }
    if (ticks[ticks.length - 1] !== hi) ticks.push(hi);
    var at = function (p) { return 100 - (p - lo) / (hi - lo) * 100; };
    return {
      y: at,
      lo: lo, hi: hi, // its range, slowest at the top: for dragging the goal (goalDrag)
      html: ticks.map(function (t) {
        return '<span style="top: ' + at(t).toFixed(1) + '%">' + clock(t) + '</span>';
      }).join('')
    };
  }

  // Time Predictions, as v4's: your bests (triangles) and projections
  // (open dots) as pace per 100, against your age group's median, slowest,
  // 10th place and fastest. Each line turns off from its legend pill
  // (state.predHidden). Returns the rows (predictions).
  function renderPredictor(list) {
    var q = function (sel) { return root.querySelector(sel); };
    // A selection from the Your Races modal: the chart shows only those
    // races; the rows returned (Race Splits, Rank and Tier, Race Goal) still
    // come from every race
    var rows = predictions(list, state.course, state.stroke, picked.pred), group = ageGroup(), off = state.predHidden;
    var shared = picked.pred ? predictions(list, state.course, state.stroke) : rows;
    var eventD = Number(state.distance);
    // No races to predict from (a guest, or a stroke you haven't raced):
    // predict from Your Event's time instead, your own goal if you've typed
    // one, else the age-group median, scaled to each distance by how the
    // age group's median changes. Untyped, they're simply the medians.
    // A swimmer with races, but none in the last WINDOW_YEARS in this course
    // and stroke: the projections (from their other courses) stand, and the
    // note says where they come from, and why any older races here aren't used
    var history = predRaces(), noneHere = '';
    if (history.length && !rows.some(function (r) { return isFinite(r.you); })) {
      var t = today(), from = (Number(t.slice(0, 4)) - WINDOW_YEARS) + t.slice(4);
      var here = history.filter(function (x) { return x.course === state.course && x.stroke === state.stroke; });
      var old = here.filter(function (x) { return x.date && x.date < from; }).map(function (x) { return Number(x.date.slice(0, 4)); });
      var others = [];
      history.forEach(function (x) {
        if (x.stroke === state.stroke && x.course !== state.course && (!x.date || x.date >= from) && others.indexOf(x.course) < 0) others.push(x.course);
      });
      others.sort(function (a, b) { return ['SCY', 'SCM', 'LCM'].indexOf(a) - ['SCY', 'SCM', 'LCM'].indexOf(b); });
      var ev = state.course + ' ' + lowerStroke(state.stroke);
      noneHere = (others.length ? 'Projected from your ' + others.join(' and ') + ' ' + lowerStroke(state.stroke) + ' races. ' : '') +
        (old.length ? 'Your ' + ev + ' races are from ' + Math.min.apply(null, old) +
          (Math.max.apply(null, old) > Math.min.apply(null, old) ? '–' + String(Math.max.apply(null, old)).slice(-2) : '') +
          ', over ' + WINDOW_YEARS + ' years ago, so they aren\'t used.' : 'Race ' + ev + ' to see your own times here.');
    }
    var fromTimeFor = function (rows) {
      if (rows.some(function (r) { return isFinite(r.est); })) return null;
      var at = rows.filter(function (r) { return r.d === eventD; })[0];
      var own = !state.goalAuto && state.goal !== '' && validEntry(state.goal);
      var anchor = own ? parse(state.goal) : at ? at.mid : NaN;
      if (!(at && isFinite(anchor) && isFinite(at.mid))) return null;
      var why = own ? 'Predicted from your ' + eventD + ' time, ' + race(anchor) : 'The ' + group.label + ' median';
      rows.forEach(function (r) {
        if (!isFinite(r.mid)) return;
        r.proj = anchor * r.mid / at.mid;
        r.est = r.proj;
        r.fromTime = true;
        r.projFrom = why;
        r.wins = isFinite(r.top) && r.est <= r.top;
      });
      return { own: own, d: eventD, secs: anchor };
    };
    var fromTime = fromTimeFor(rows);
    if (shared !== rows) fromTimeFor(shared);
    var projected = rows.some(function (r) { return isFinite(r.proj); });
    var hasRank = rows.some(function (r) { return isFinite(r.mid); });
    // Rankings still on their way: grey placeholders the size of what's
    // coming (the plot's shimmer, the summary's lines, the legend's pills),
    // so nothing jumps when they arrive
    var loading = !hasRank && pending();
    root.querySelector('#race-predictor').classList.toggle('is-loading', loading);
    // A guest who hasn't picked both Age Group and Competition Category:
    // projections are grey, as defaults, until they have
    root.querySelector('#race-predictor').classList.toggle('is-pending', guestPending());
    var pace = function (t, d) { return t / (d / 100); };
    var all = [];
    rows.forEach(function (r) {
      r.youP = pace(r.you, r.d); r.estP = pace(r.est, r.d);
      r.midP = pace(r.mid, r.d); r.lowP = pace(r.low, r.d); r.tenP = pace(r.ten, r.d); r.topP = pace(r.top, r.d);
      if (isFinite(r.estP) && !off.you) all.push(r.estP);
      if (isFinite(r.midP) && !off.mid) all.push(r.midP);
      if (isFinite(r.lowP) && !off.low) all.push(r.lowP);
      if (isFinite(r.tenP) && !off.ten) all.push(r.tenP);
    });
    // Your goal, once you've typed one (Race Metrics' Goal): a solid deep
    // yellow dot at Your Event's distance, in the scale too
    var goalTyped = !state.goalAuto && state.goal !== '' && validEntry(state.goal);
    var goalIndex = list.indexOf(eventD);
    var goalP = goalTyped && goalIndex >= 0 ? pace(parse(state.goal), eventD) : NaN;
    if (isFinite(goalP)) all.push(goalP);
    // ...and a Projected Winner flag on it when it's as fast as this
    // season's fastest in your age group
    var goalRow = goalIndex >= 0 ? rows[goalIndex] : null;
    var goalWins = isFinite(goalP) && goalRow && isFinite(goalRow.top) && parse(state.goal) <= goalRow.top;
    var label = group.label + ' median', lowLabel = group.label + ' slowest';
    var tenLabel = group.label + ' top ten', topLabel = group.label + ' fastest';
    // Median times (no races, no typed time): just whose, "Pace per 100 |
    // 50 Free | 45–49 Men's/Open"; "(synthetic data)" after, light grey
    var category = CATEGORY_NAMES[swimmerGender()];
    var synthetic = rows.some(function (r) { return r.synthetic; });
    setWithSynth('predSubtitle', fromTime && !fromTime.own ?
      'Pace per 100 | ' + state.distance + ' ' + state.stroke + ' | ' + group.label + (category ? ' ' + category : '') :
      fromTime ? 'Pace per 100 · ' + state.course + ' ' + lowerStroke(state.stroke) + ' predictions from your ' + fromTime.d + ' time, with the ' + group.label + ' range' :
      'Pace per 100 · your ' + state.course + ' ' + lowerStroke(state.stroke) + ' races against the ' + label +
        (projected ? ', with projected times where you haven\'t raced' : '') + (rows.old ? ' · from races over ' + WINDOW_YEARS + ' years ago' : ''),
      synthetic && '(synthetic data)');
    set('groupCol', label);
    set('bottomCol', lowLabel);
    set('topTenCol', tenLabel);
    set('fastestCol', topLabel);

    // The legend: pills turn lines off and on; Projected is a key only
    var key = function (id, text) {
      return '<button type="button" class="swim-pred-key" data-pred-line="' + id + '" aria-pressed="' + !off[id] + '">' +
        '<span class="swim-pred-swatch swim-pred-swatch--' + id + '" aria-hidden="true"></span>' + text + '</button>';
    };
    // "Your best" only when there's a best to show (not for a guest with no races)
    var hasBest = rows.some(function (r) { return isFinite(r.you); });
    q('[data-pred-legend]').innerHTML = loading ? SKEL_PILLS : (hasBest ? key('you', 'Your best') : '') +
      (projected ? '<span class="swim-pred-key swim-pred-key--static"><span class="swim-pred-swatch swim-pred-swatch--proj" aria-hidden="true"></span>Projected</span>' : '') +
      (isFinite(goalP) ? '<span class="swim-pred-key swim-pred-key--static"><span class="swim-pred-swatch swim-pred-swatch--goal" aria-hidden="true"></span>Your goal</span>' : '') +
      // fastest first, down to slowest
      (hasRank ? key('top', topLabel) + key('ten', tenLabel) + key('mid', label) + key('low', lowLabel) : '');

    var svg = q('[data-pred-svg]'), dots = q('[data-pred-dots]');
    var lines = ['group', 'bottom', 'top10', 'fastest', 'proj', 'field', 'field-mid', 'field-top', 'field-fastest'];
    // The events along the top, with the stroke: "200Fr", "100IM"
    var abbr = { Free: 'Fr', Back: 'Ba', Breast: 'Br', Fly: 'Fl', IM: 'IM' }[state.stroke];
    q('[data-pred-axis]').innerHTML = list.map(function (d, i) {
      return '<span style="left: ' + (list.length > 1 ? i / (list.length - 1) * 100 : 50).toFixed(2) + '%">' + d + abbr + '</span>';
    }).join('');
    if (!all.length) {
      lines.forEach(function (k) { q('[data-pred-' + k + ']').setAttribute('points', ''); });
      q('[data-pred-you]').setAttribute('d', '');
      dots.innerHTML = '';
      q('[data-pred-y]').innerHTML = '';
      svg.setAttribute('aria-label', 'No paces to show');
    } else {
      var first = rows.filter(function (r) { return isFinite(r.estP); })[0];
      var scale = paceScale(first ? first.estP : NaN, Math.max.apply(null, all), Math.min.apply(null, all));
      q('[data-pred-y]').innerHTML = scale.html;
      var x = function (i) { return list.length > 1 ? i / (list.length - 1) * 100 : 50; };
      var y = scale.y; // slower is higher
      var pts = function (k) {
        return rows.map(function (r, i) { return isFinite(r[k]) ? x(i).toFixed(2) + ',' + y(r[k]).toFixed(1) : null; }).filter(Boolean).join(' ');
      };
      // A line down to the chart's bottom, closed: the fills under a line
      var fill = function (k) {
        var p = rows.map(function (r, i) { return isFinite(r[k]) ? [x(i), y(r[k])] : null; }).filter(Boolean);
        return p.length ? p.map(function (a) { return a[0].toFixed(2) + ',' + a[1].toFixed(1); }).join(' ') +
          ' ' + p[p.length - 1][0].toFixed(2) + ',100 ' + p[0][0].toFixed(2) + ',100' : '';
      };
      q('[data-pred-group]').setAttribute('points', off.mid ? '' : pts('midP'));
      q('[data-pred-bottom]').setAttribute('points', off.low ? '' : pts('lowP'));
      q('[data-pred-top10]').setAttribute('points', off.ten ? '' : pts('tenP'));
      q('[data-pred-fastest]').setAttribute('points', off.top ? '' : pts('topP'));
      q('[data-pred-field]').setAttribute('points', off.low ? '' : fill('lowP'));
      q('[data-pred-field-top]').setAttribute('points', off.ten ? '' : fill('tenP'));
      q('[data-pred-field-fastest]').setAttribute('points', off.top ? '' : fill('topP'));
      // Between the median line and the top ten line
      var band = rows.map(function (r, i) { return isFinite(r.midP) && isFinite(r.tenP) ? i : null; }).filter(function (i) { return i !== null; });
      q('[data-pred-field-mid]').setAttribute('points', off.mid || off.ten || !band.length ? '' :
        band.map(function (i) { return x(i).toFixed(2) + ',' + y(rows[i].midP).toFixed(1); })
          .concat(band.slice().reverse().map(function (i) { return x(i).toFixed(2) + ',' + y(rows[i].tenP).toFixed(1); })).join(' '));
      // Solid only between real races at neighboring distances
      q('[data-pred-you]').setAttribute('d', off.you ? '' : rows.map(function (r, i) {
        if (!isFinite(r.youP)) return '';
        return (i && isFinite(rows[i - 1].youP) ? 'L' : 'M') + x(i).toFixed(2) + ',' + y(r.youP).toFixed(1);
      }).join(''));
      // Dotted through every point, so projections join your real races
      q('[data-pred-proj]').setAttribute('points', projected && !off.you ? pts('estP') : '');
      // Each label sits on the side away from the median line (above when
      // you're slower than it), or under its dot near the top of the chart.
      // Your Event's label is bold.
      dots.innerHTML = off.you ? '' : rows.map(function (r, i) {
        if (!isFinite(r.estP)) return '';
        var cls = isFinite(r.you) ? ' is-best' : ' is-projected';
        var below = (isFinite(r.midP) && !off.mid && r.estP < r.midP) || y(r.estP) < 14;
        var at = 'left: ' + x(i).toFixed(2) + '%; top: ' + y(r.estP).toFixed(1) + '%';
        var title = isFinite(r.you) ? '' : ' title="' + (r.adjusted || r.fromTime ? r.projFrom : 'Projected from ' + r.projFrom) + '"';
        return '<span class="swim-pred__dot' + cls + '" style="' + at + '"' + title + '></span>' +
          '<span class="swim-pred__label' + cls + (r.d === eventD ? ' is-event' : '') + (below ? ' is-below' : '') + '" style="' + at + '">' + race(r.est) + '</span>' +
          // On the side away from the time label, hung inward at the ends
          (r.wins ? '<span class="swim-pred-win' + (below ? '' : ' is-below') + (x(i) > 90 ? ' is-end' : x(i) < 10 ? ' is-start' : '') + '" style="' + at + '">Projected Winner</span>' : '');
      }).join('') +
        (isFinite(goalP) ? '<span class="swim-pred__dot is-goal" style="left: ' + x(goalIndex).toFixed(2) + '%; top: ' + y(goalP).toFixed(1) +
          '%" title="Your goal: ' + race(parse(state.goal)) + ' in the ' + eventD + ' ' + lowerStroke(state.stroke) + '. Drag up or down to change it."' +
          goalHandle('pred', parse(state.goal)) + '></span>' : '') +
        // The goal's flag: above the dot (below it near the chart's top), hung
        // inward at the ends; not when your own time there already flies one
        (goalWins && !(goalRow.wins && !off.you) ? '<span class="swim-pred-win' + (y(goalP) < 14 ? ' is-below' : '') +
          (x(goalIndex) > 90 ? ' is-end' : x(goalIndex) < 10 ? ' is-start' : '') +
          '" style="left: ' + x(goalIndex).toFixed(2) + '%; top: ' + y(goalP).toFixed(1) + '%">Projected Winner</span>' : '');
      // Dragging the goal dot: up and down the pace scale, at Your Event
      goalDrag.pred = { axis: 'y', toSecs: function (f) { return (scale.lo + (1 - f) * (scale.hi - scale.lo)) * eventD / 100; } };
      svg.setAttribute('aria-label', 'Pace per 100 by distance, slower higher. ' + rows.map(function (r) {
        return r.d + ': you ' + clock(r.estP) + (isFinite(r.you) ? '' : ' (projected)') + ', ' + label + ' ' + clock(r.midP) +
          ', ' + lowLabel + ' ' + clock(r.lowP) + ', 10th place ' + clock(r.tenP) + ', fastest ' + clock(r.topP);
      }).join('; '));
    }

    q('[data-pred-rows]').innerHTML = rows.map(function (r) {
      var mine = isFinite(r.you) ? race(r.you) : isFinite(r.proj) ?
        '<span class="swim-pred__proj" title="' + (r.adjusted || r.fromTime ? r.projFrom : 'Projected from ' + r.projFrom) + '">' + race(r.proj) + ' <small>' +
        (r.fromTime ? (fromTime.own ? 'predicted' : 'median') : r.adjusted ? 'age-adjusted' : 'projected') + '</small></span>' : '—';
      if (r.wins) mine += ' <span class="swim-pred-win swim-pred-win--inline">Projected Winner</span>';
      return '<tr' + (r.d === eventD ? ' class="is-goal"' : '') + '><th scope="row">' + r.d + ' ' + state.stroke + '</th><td>' + mine + '</td><td>' + clock(r.estP) +
        '</td><td>' + race(r.mid) + '</td><td>' + clock(r.midP) + '</td><td>' + race(r.low) + '</td><td>' + clock(r.lowP) +
        '</td><td>' + race(r.ten) + '</td><td>' + clock(r.tenP) + '</td><td>' + race(r.top) + '</td><td>' + clock(r.topP) + '</td></tr>';
    }).join('');

    // Any distance where you'd have won: say so under the chart, with when
    // the best was swum (it may be years old, against today's field)
    var winNote = q('[data-pred-win-note]'), wins = off.you ? [] : rows.filter(function (r) { return r.wins; });
    winNote.hidden = !wins.length && !goalWins;
    winNote.innerHTML = (goalWins ? '<b>Your goal of ' + race(parse(state.goal)) + ' in the ' + eventD + ' ' + lowerStroke(state.stroke) +
      (parse(state.goal) < goalRow.top ? ' beats' : ' ties') + ' this season\'s fastest in ' + swimmerGender().toLowerCase() + ' ' + group.label +
      '</b> (' + race(goalRow.top) + '). ' : '') + wins.map(function (r) {
      var ev = r.d + ' ' + lowerStroke(state.stroke);
      var what = isFinite(r.you) ? 'Your best ' + ev + ' (' + race(r.est) + (r.youDate ? ', ' + monthYear(r.youDate) : '') + ')' :
        r.adjusted ? 'Your age-adjusted ' + ev + ' (' + race(r.est) + ', ' + r.projFrom.replace(/^Age-adjusted /, '') + ')' :
        'Your projected ' + ev + ' (' + race(r.est) + ')';
      return '<b>' + what + (r.est < r.top ? ' beats' : ' ties') + ' this season\'s fastest in ' +
        swimmerGender().toLowerCase() + ' ' + group.label + '</b> (' + race(r.top) + ').';
    }).join(' ');

    // The insight: where your pace is closest to and furthest from the median.
    // About your own races, it's the Your Strengths card (since 2026-10-27);
    // the rest (loading, medians, projections) stays here.
    var box = q('[data-pred-insight]'), card = q('[data-strengths]'), target = box;
    var strengths = function (lead, body) {
      if (!card) { box.innerHTML = note('Your strengths', lead, body); return box; }
      set('strengthsSub', state.course + ' ' + lowerStroke(state.stroke) + ' · pace per 100 against the ' + group.label + ' median');
      set('strengthsLead', lead);
      set('strengthsBody', body);
      return card;
    };
    // Your real bests and age-adjusted swims (not times projected from
    // another distance)
    var raced = rows.filter(function (r) { return (isFinite(r.you) || r.adjusted) && isFinite(r.estP) && isFinite(r.midP); });
    raced.forEach(function (r) { r.gap = r.estP - r.midP; });
    var oldNote = rows.old ? 'Your last ' + lowerStroke(state.stroke) + ' races were over ' + WINDOW_YEARS + ' years ago, so they\'re age-adjusted to ' + group.label + '. ' : '';
    var gap = function (r) {
      return 'about ' + Math.abs(r.gap).toFixed(1) + ' s ' + (r.gap > 0 ? 'off' : 'ahead of') + ' the age-group median';
    };
    // The median-times message gets the editorial note treatment
    // Every summary as a note: a kicker, a headline, then a paragraph
    box.classList.add('swim-pred-insight--note');
    var note = function (kicker, lead, body) {
      return '<span class="swim-pred-insight__kicker">' + kicker + '</span>' +
        '<span class="swim-pred-insight__lead">' + lead + '</span>' +
        (body ? '<span class="swim-pred-insight__body">' + body + '</span>' : '');
    };
    if (loading) {
      box.innerHTML = SKEL_LINES;
    } else if (!hasRank) {
      box.innerHTML = note('Age-group rankings', noRankText());
    } else if (fromTime) {
      box.innerHTML = fromTime.own ?
        note('Your time', 'Predicted from your ' + fromTime.d + ' ' + lowerStroke(state.stroke) + ' time of ' + race(fromTime.secs) + '.',
          'Each distance scales it by how the ' + group.label + ' median changes. Race to see predictions from your own results.') :
        // A guest still on the defaults; then, once they've picked (or for
        // anyone with no races in this stroke), a nudge to add one
        guestPending() ?
          note('Age-group medians', 'These are the default median times for ' + group.label + '.',
            'For better results, <a href="#swimDeckWho" data-modal-target="#swimDeckWho">add your age and category</a>.') :
          note('Age-group medians', 'Projected times are based on the ' + CATEGORY_NAMES[swimmerGender()] + ' ' + group.label + ' median.',
            '<a href="#swimDeckRace" data-modal-target="#swimDeckRace">Add a race</a> to adjust your projections.');
    } else if (!raced.length) {
      box.innerHTML = noneHere ? note('Projected times', noneHere) :
        note('Your races', 'Race the ' + lowerStroke(state.stroke) + ' to compare your pace with your age group.');
    } else if (raced.length === 1) {
      // How many times you've swum it in the window (or ever, past it)
      var times = (picked.pred ? pickedRaces(picked.pred) : predPool(state.stroke)).filter(function (x) {
        return x.course === state.course && x.stroke === state.stroke && x.d === raced[0].d;
      }).length;
      target = strengths(
        'You\'ve raced the ' + state.course + ' ' + raced[0].d + ' ' + lowerStroke(state.stroke) + ' ' +
          (times === 1 ? 'one time' : times === 2 ? 'twice' : times + ' times') + (rows.old ? '' : ' in the last ' + WINDOW_YEARS + ' years') + '.',
        oldNote + 'Per 100 you\'re ' + gap(raced[0]) + '. Race another distance to see where you\'re strongest.');
    } else {
      // Strongest and weakest by pace against the median (lower is better)
      var strong = raced.reduce(function (a, b) { return b.gap < a.gap ? b : a; });
      var weak = raced.reduce(function (a, b) { return b.gap > a.gap ? b : a; });
      var kind = function (d) { return d <= 100 ? 'sprint' : d >= 500 ? 'distance' : d; };
      var work = weak.d > strong.d ? 'Distance work' : 'Speed work';
      var both = oldNote + 'Per 100, your ' + strong.d + ' is ' + gap(strong) + ' and your ' + weak.d + ' is ' + gap(weak) + '. ';
      target = weak.gap <= 0 ? strengths('You\'re ahead of the age-group median at every distance.', both + 'Your ' + kind(strong.d) + ' is your strongest event.') :
        strong.gap < 0 ? strengths('Your ' + kind(strong.d) + ' is ahead of the pack.', both + work + ' will close the gap fastest.') :
        strengths('Your ' + kind(strong.d) + ' is closest to the pack.', both + work + ' will move your times fastest.');
    }
    box.hidden = target !== box;
    if (card) card.hidden = target !== card;
    q('[data-pred-view]').textContent = state.view === 'chart' ? 'Table view' : 'Chart view';
    renderPickedNote('pred', picked.pred && picked.pred.filter(function (id) {
      return pickedRaces([id]).some(function (r) { return r.stroke === state.stroke; });
    }).length);
    return shared;
  }

  // ---------- Top 10 by Decade ----------

  // USMS Top 10 lists (src/_data/topTens.json, embedded as #top-tens-data):
  // one per course, gender and age group, each with seasons of each event's
  // times, fastest first
  var TOP_TEN_LISTS = [];
  try {
    TOP_TEN_LISTS = JSON.parse(document.getElementById('top-tens-data').textContent).lists || [];
  } catch (e) {}

  // The swimmer's gender as the lists name it; '' when users.json doesn't
  // have it, which matches no list
  // A guest still on the default Age Group or Competition Category
  function guestPending() {
    return !!state.guest && !(state.ageChosen && state.sexChosen);
  }

  // Competition categories as the page shows them ("Men's/Open 40–44")
  var CATEGORY_NAMES = { Men: 'Men\'s/Open', Women: 'Women\'s' };

  // Who the tools are for (Who.njk): your name when logged in, and under
  // it age group and category ("50–54, Men's/Open")
  function whoName() {
    var user = USERS[SWIMMER] || {};
    return user.loggedIn ? [user.firstName, user.lastName].filter(Boolean).join(' ') : '';
  }
  function whoText() {
    return [ageGroup().label, CATEGORY_NAMES[swimmerGender()]].filter(Boolean).join(', ');
  }

  // The swimmer's gender as the rankings name it: the profile's when logged
  // in with one, otherwise the header's Sex choice (state.sex)
  function swimmerGender() {
    var user = USERS[SWIMMER] || {};
    var own = { M: 'Men', F: 'Women' }[user.gender];
    return user.loggedIn && own ? own : state.sex;
  }

  // The list for the selected age group and the swimmer's gender, in a
  // course if one is given; null when there isn't one yet
  function topTenList(course) {
    return TOP_TEN_LISTS.filter(function (l) {
      return (!course || l.course === course) && l.ageGroup === Number(state.ageGroup) && l.gender === swimmerGender();
    })[0] || null;
  }

  // 1st, 2nd, 3rd, 4th…
  function ordinal(n) {
    var tail = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
    return n + tail;
  }

  // Where a time would have placed in a Top 10 list; 0 when outside it
  function topTenPlace(secs, times) {
    if (!isFinite(secs)) return 0;
    var place = times.filter(function (t) { return t < secs; }).length + 1;
    return place <= 10 ? place : 0;
  }

  // Top 10 by Decade's event, in the lists' course: Your Event's (its yards
  // equivalent for a meters event), until the card's own Stroke or Distance
  // changes it
  function followEvent() {
    var c = convertRace({ course: state.course, distance: state.distance, stroke: state.stroke, time: '60' }, (topTenList() || TOP_TEN_LISTS[0] || {}).course || 'SCY');
    state.tens = { stroke: state.stroke, distance: String(c.d || state.distance) };
  }

  // Each season's range for the card's event, 1st to 10th, as a bar of its
  // ten times, joined into a band across the decades. When that's Your
  // Event and you've set a goal (in Your Event's course), it goes across it
  // converted to the lists' course. Fastest is at the top (the reverse of
  // the predictor), so 1st place reads as the top of the list.
  function renderTopTens(goal) {
    var svg = root.querySelector('[data-st-top-tens]');
    if (!svg) return; // the card is retired for now (TopTens.njk isn't included)
    var W = 960; // wider than the predictor's 720: the card spans the row
    // The swimmer's own list, or else the first there is, with a note
    var matched = topTenList();
    var tensList = matched || TOP_TEN_LISTS[0] || { seasons: {} };
    var listCourse = tensList.course || 'SCY';
    var t = state.tens;
    fitDistance(t, eventsFor(listCourse, t.stroke));
    renderEventOptions(root.querySelector('[data-st-tens-options]'), eventsFor(listCourse, t.stroke), listCourse + ' ' + t.stroke);
    var sel = root.querySelector('[data-tens-input="distance"]');
    if (sel.value !== t.distance) sel.value = t.distance;
    set('tensDistance', t.distance);
    root.querySelectorAll('[data-tens]').forEach(function (group) {
      var value = t[group.getAttribute('data-tens')];
      group.querySelectorAll('[data-value]').forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.getAttribute('data-value') === value));
      });
    });

    var at = function (secs) {
      return convertRace({ course: state.course, distance: state.distance, stroke: state.stroke, time: race(secs) }, listCourse).secs;
    };
    var yours = convertRace({ course: state.course, distance: state.distance, stroke: state.stroke, time: '60' }, listCourse);
    var isYourEvent = t.stroke === state.stroke && Number(t.distance) === yours.d;
    var target = isYourEvent && isFinite(goal) ? at(goal) : NaN;

    var years = Object.keys(tensList.seasons).sort();
    var cols = years.map(function (y) {
      var list = ((tensList.seasons[y][t.stroke] || {})[t.distance] || []).map(parse);
      return { year: y, times: list, first: list[0], last: list[list.length - 1] };
    });
    var withList = cols.filter(function (c) { return c.times.length; });
    var group = (tensList.gender || '') + ' ' + (tensList.ageGroupLabel || '');
    set('topTensSubtitle', listCourse + ' ' + group + (isYourEvent ? ' · Your event' : '') +
      (years.length ? ' · ' + years[0] + ' to ' + years[years.length - 1] : ''));
    var notes = [];
    if (!matched) notes.push('There are no Top 10 lists for ' + (swimmerGender() ? swimmerGender() + ' ' : '') + ageGroup().label + ' yet; these are for ' + group + '.');
    if (isFinite(target) && state.course !== listCourse) notes.push('Your goal is converted to ' + listCourse + '.');
    set('topTensNote', notes.join(' '));
    root.querySelector('[data-st-top-tens-goal]').hidden = !isFinite(target);
    if (!withList.length) {
      svg.setAttribute('viewBox', '0 0 ' + W + ' 264');
      svg.innerHTML = '<text x="' + W / 2 + '" y="140" text-anchor="middle" class="swim-chart__empty">No Top 10 lists for the ' +
        t.distance + ' ' + t.stroke + ' in ' + listCourse + '</text>';
      svg.setAttribute('aria-label', 'No Top 10 lists to show');
      return;
    }

    var all = [];
    withList.forEach(function (c) { all.push(c.first, c.last); });
    if (isFinite(target)) all.push(target);
    var min = Math.min.apply(null, all), max = Math.max.apply(null, all);
    var pad = Math.max((max - min) * 0.12, 0.3); // room for the labels above and below each bar
    var lo = min - pad, hi = max + pad;
    function X(i) { return 120 + i * (W - 260) / Math.max(cols.length - 1, 1); }
    function Y(v) { return 30 + (v - lo) / (hi - lo) * 200; } // fastest at the top

    var out = [30, 100, 170].map(function (y) {
      return '<line x1="64" y1="' + y + '" x2="' + (W - 20) + '" y2="' + y + '" class="swim-chart__grid"/>';
    }).join('');
    out += '<line x1="64" y1="230" x2="' + (W - 20) + '" y2="230" class="swim-chart__base"/>' +
      '<text x="56" y="34" text-anchor="end" class="swim-chart__axis">' + race(lo) + '</text>' +
      '<text x="56" y="234" text-anchor="end" class="swim-chart__axis">' + race(hi) + '</text>';

    // The range over time: 1st place across the decades, back along 10th
    var top = [], bottom = [];
    cols.forEach(function (c, i) {
      if (!c.times.length) return;
      top.push(X(i).toFixed(1) + ' ' + Y(c.last).toFixed(1));
      bottom.unshift(X(i).toFixed(1) + ' ' + Y(c.first).toFixed(1));
    });
    out += '<path d="M' + top.concat(bottom).join(' L') + ' Z" class="swim-tens__band"/>' +
      '<path d="M' + bottom.slice().reverse().join(' L') + '" class="swim-tens__first-line"/>';

    // Your goal across every season, labelled at the right
    if (isFinite(target)) {
      var gy = Y(target).toFixed(1);
      out += '<line x1="64" y1="' + gy + '" x2="' + (W - 20) + '" y2="' + gy + '" class="swim-tens__line swim-tens__line--goal"/>' +
        '<text x="' + (W - 20) + '" y="' + (gy - 6).toFixed(1) + '" text-anchor="end" class="swim-tens__line-label swim-tens__line-label--goal">Goal ' + race(target) + '</text>';
    }

    cols.forEach(function (c, i) {
      var x = X(i);
      out += '<text x="' + x.toFixed(1) + '" y="254" text-anchor="middle" class="swim-chart__axis swim-tens__year">' + c.year + '</text>';
      if (!c.times.length) {
        out += '<text x="' + x.toFixed(1) + '" y="134" text-anchor="middle" class="swim-chart__axis">No list</text>';
        return;
      }
      var y0 = Y(c.first), y1 = Y(c.last);
      out += '<rect x="' + (x - 12).toFixed(1) + '" y="' + (y0 - 6).toFixed(1) + '" width="24" height="' + (y1 - y0 + 12).toFixed(1) + '" rx="12" class="swim-tens__bar"/>';
      c.times.forEach(function (t, k) {
        out += '<circle cx="' + x.toFixed(1) + '" cy="' + Y(t).toFixed(1) + '" r="' + (k ? 3 : 5) + '" class="swim-tens__dot' + (k ? '' : ' swim-tens__dot--first') + '"/>';
      });
      out += '<text x="' + x.toFixed(1) + '" y="' + (y0 - 12).toFixed(1) + '" text-anchor="middle" class="swim-chart__value swim-chart__value--known">' + race(c.first) + '</text>' +
        '<text x="' + x.toFixed(1) + '" y="' + (y1 + 22).toFixed(1) + '" text-anchor="middle" class="swim-chart__value">' + race(c.last) + '</text>';
      // Where your goal would have placed that season
      if (isFinite(target)) {
        var place = topTenPlace(target, c.times);
        out += '<text x="' + x.toFixed(1) + '" y="273" text-anchor="middle" class="swim-tens__place">Goal ' + (place ? ordinal(place) : '—') + '</text>';
      }
    });
    // Room under the years for the goal's row of places
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + (264 + (isFinite(target) ? 16 : 0)));
    svg.innerHTML = out;
    svg.setAttribute('aria-label', 'Top 10, ' + listCourse + ' ' + group + ' ' + t.distance + ' ' + t.stroke + ': ' +
      withList.map(function (c) {
        return c.year + ', 1st ' + race(c.first) + ' to 10th ' + race(c.last);
      }).join('; '));
  }

  // Split the goal time (seconds, in the context course) over the context
  // distance
  function renderSplits(total, distance) {
    var bar = root.querySelector('[data-st-split-bar]'), rows = root.querySelector('[data-st-split-rows]');
    if (!isFinite(total)) {
      bar.innerHTML = '';
      rows.innerHTML = '<li class="swim-splits__empty">Enter a goal time to see splits.</li>';
      return;
    }
    var n = distance / Number(state.interval);
    var segs = splitTimes(total, n, state.strategy);
    var even = splitTimes(total, n, 'even');
    var cum = 0;

    bar.innerHTML = segs.map(function (s, i) {
      return '<span style="flex: ' + s.toFixed(2) + '; background: ' + rampColor(i, n) + '"></span>';
    }).join('');
    rows.innerHTML = segs.map(function (s, i) {
      cum += s;
      var d = s - even[i], delta = '';
      if (Math.abs(d) >= 0.005) {
        delta = '<span class="swim-splits__delta swim-splits__delta--' + (d < 0 ? 'faster' : 'slower') + '">' +
          (d > 0 ? '+' : '−') + Math.abs(d).toFixed(2) + '</span>';
      }
      return '<li class="swim-splits__row"><span class="swim-splits__at">' + (i + 1) * Number(state.interval) + '</span>' +
        '<span class="swim-splits__split">' + race(s) + ' ' + delta + '</span>' +
        '<span class="swim-splits__cum">' + race(cum) + '</span></li>';
    }).join('');
  }

  // ---------- Summary: goal, age-up, comeback (as v4's) ----------

  var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MEETS = [];
  try { MEETS = JSON.parse(document.getElementById('meets-data').textContent) || []; } catch (e) {}

  // m:ss, or whole seconds under a minute ("break 2:55")
  function wholeTime(t) {
    var m = Math.floor(t / 60), r = Math.round(t - m * 60);
    return m ? m + ':' + (r < 10 ? '0' : '') + r : String(r);
  }

  // Race Metrics' Race Goal and age-up or comeback cards, from Your Event
  // (goalRow: its predictor row)
  function renderSummary(goalRow) {
    var q = function (sel) { return root.querySelector(sel); };
    var d = Number(state.distance), ev = d + ' ' + lowerStroke(state.stroke);
    var mine = predRaces().filter(function (r) { return r.course === state.course && r.stroke === state.stroke && r.d === d; })
      .sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
    var latest = mine[0] || null, best = fastest(mine);
    var groupMedian = goalRow ? goalRow.mid : NaN;

    // The goal: the one you typed in Race Metrics, else v4's suggestion:
    // just under the whole second below your latest ("break 2:55"), or with
    // no races, the age-group median
    var typed = !state.goalAuto && state.goal !== '' && validEntry(state.goal);
    var goal, kind, round;
    if (typed) { goal = parse(state.goal); kind = 'set'; }
    else if (latest) { round = Math.floor(latest.secs); goal = round - 0.01; kind = 'break'; }
    else { goal = groupMedian; kind = 'middle'; }
    // The card shows a goal only once you've set one (in its own editor,
    // which Set this goal / Edit goal opens); the suggestion above still stands
    // in for it in Race Metrics (its Goal placeholders, Race Splits, Rank
    // and Tier: this function's return)
    var shown = typed ? goal : NaN;
    // Until you set one, how the default goal is made (the median with no
    // races, else just under your latest)
    set('goalTitle', typed ? 'Your set goal is ' + race(goal) + ' in the ' + ev + ' ' + state.course :
      'The suggested goal is based on ' + (kind === 'break' ? 'your latest time' : 'the median age group time') +
      '.');
    // With no goal and no races, the suggestion is the median for the age
    // group and category the rankings use: the defaults (45–49 Men's/Open)
    // until the swimmer gives their own
    var suggestion = !typed && kind === 'middle' ?
      'The suggested goal is the median time in the ' + ageGroup().label + ' ' + CATEGORY_NAMES[swimmerGender()] + ' category.' : '';
    set('goalSuggestion', suggestion);
    q('[data-st="goalSuggestion"]').hidden = !suggestion;
    q('[data-goal-change]').textContent = typed ? 'Edit goal' : 'Set this goal';
    q('[data-goal-change]').setAttribute('aria-expanded', String(!q('[data-goal-editor]').hidden));
    // Each date on its own line under its label
    set('goalLatestDate', latest && latest.date ? monthYear(latest.date) : '');
    set('goalBestDate', best && best.date ? monthYear(best.date) : '');
    set('goalLatest', latest ? race(latest.secs) : '—');
    set('goalBest', best ? race(best.secs) : '—');
    // Until you set one, the suggested goal, greyed like an untyped Time
    // box (.is-default); it follows the age group and sex as they change
    var suggestedTime = !typed && isFinite(goal) ? goal : NaN;
    set('goalTime', typed ? race(goal) : isFinite(suggestedTime) ? race(suggestedTime) : '—');
    q('[data-st="goalTime"]').classList.toggle('is-default', !typed);
    set('goalTimeLabel', typed ? 'Goal' : 'Suggested Goal');
    // The goal against your times: a personal best, or what it beats
    var synopsis = !typed ? '' :
      !best ? 'Your first race in the ' + ev + ' will set your personal best.' :
      goal < best.secs ? 'Your race goal would be a personal best, dropping ' + (best.secs - goal).toFixed(2) + ' s from your best time.' :
      goal === best.secs ? 'Your race goal would tie your personal best.' :
      latest && goal < latest.secs ? 'Your race goal would beat your latest time by ' + (latest.secs - goal).toFixed(2) + ' s, and your best is ' + race(best.secs) + '.' :
      latest && goal > latest.secs ? 'Your race goal is ' + (goal - latest.secs).toFixed(2) + ' s slower than your latest time.' :
      'Your race goal matches your latest time.';
    // A goal (or the suggested one) as fast as this season's fastest in
    // your age group: a Projected Winner flag over its mark, as Time
    // Predictions' (since 2026-10-28), and a line saying so
    var fastestNow = goalRow ? goalRow.top : NaN;
    var wins = isFinite(goal) && isFinite(fastestNow) && goal <= fastestNow;
    var winLine = wins ? (typed ? 'Your goal' : 'The suggested goal') + ' of ' + race(goal) + (goal < fastestNow ? ' beats' : ' ties') +
      ' this season\'s fastest in ' + swimmerGender().toLowerCase() + ' ' + ageGroup().label + ' (' + race(fastestNow) + ').' : '';
    if (winLine) synopsis = synopsis ? synopsis + ' ' + winLine : winLine;
    set('goalSynopsis', synopsis);
    q('[data-st="goalSynopsis"]').hidden = !synopsis;
    // To go: your latest less the goal, or until you set one, the default
    // goal (greyed with it)
    var target = typed ? shown : suggestedTime;
    var gap = latest && isFinite(target) ? latest.secs - target : NaN;
    set('goalToGo', isFinite(gap) ? (gap > 0 ? gap.toFixed(2) : '0.00') : '—');
    q('[data-goal-to-go]').classList.toggle('is-default', !typed && isFinite(gap));
    // The track, slower on the left; only with two or more marks
    var track = q('[data-goal-track]');
    var lt = latest ? latest.secs : NaN, bt = best ? best.secs : NaN;
    var marks = [lt, bt, shown, suggestedTime].filter(isFinite);
    track.hidden = !marks.length;
    if (!track.hidden) {
      var hi = Math.ceil(Math.max.apply(null, marks) * 2 + 0.5) / 2, lo = Math.floor(Math.min.apply(null, marks) * 2 - 0.5) / 2;
      var pos = function (t) { return ((hi - t) / (hi - lo) * 100).toFixed(1) + '%'; };
      var show = function (sel, t) { var el = q(sel); el.hidden = !isFinite(t); if (isFinite(t)) el.style.left = pos(t); };
      q('[data-goal-track-fill]').style.width = isFinite(lt) ? pos(lt) : '0';
      show('[data-goal-track-latest]', lt);
      show('[data-goal-track-best]', bt);
      show('[data-goal-track-goal]', shown);
      show('[data-goal-track-suggested]', suggestedTime);
      // The flag, standing on the goal's mark
      var flag = q('[data-goal-track-win]'), at = typed ? shown : suggestedTime;
      flag.hidden = !wins;
      track.classList.toggle('has-win', wins);
      if (wins) {
        flag.style.left = pos(at);
        flag.title = winLine;
      }
      // Dragging the goal (or the default goal's circle) along the track,
      // slower on the left
      goalDrag.track = { axis: 'x', toSecs: function (f) { return hi - f * (hi - lo); } };
      ['[data-goal-track-goal]', '[data-goal-track-suggested]'].forEach(function (sel) {
        var t = sel === '[data-goal-track-goal]' ? shown : suggestedTime;
        if (isFinite(t)) q(sel).setAttribute('aria-valuetext', race(t));
      });
      // Each mark's name under it: Latest, Best, Goal (the goal's dot, or
      // the default goal's circle)
      placeTrackNames({ latest: lt, best: bt, goal: typed ? shown : suggestedTime }, pos);
      set('goalTrackHi', race(hi));
      set('goalTrackLo', race(lo));
      q('[data-goal-track-bar]').setAttribute('aria-label', [isFinite(lt) && 'Latest ' + race(lt), isFinite(bt) && 'best ' + race(bt),
        typed ? 'goal ' + race(goal) : isFinite(suggestedTime) && 'suggested goal ' + race(suggestedTime)].filter(Boolean).join(', '));
    }

    // You move up an age group: your gap to the median now and in the next
    var user = USERS[SWIMMER] || {}, group = ageGroup(), k = AGE_GROUPS.indexOf(group), next = AGE_GROUPS[k + 1];
    var gaps = q('[data-ageup-gaps]');
    var dob = (user.birthDate || '').split('/').map(Number);
    var moveUpSoon = false; // which secondary card shows
    set('ageUpShort', '');
    if (!state.ageKnown || dob.length !== 3 || !next) {
      set('ageUpTitle', 'Your age group');
      set('ageUpText', !user.loggedIn ? 'Log in to see how you compare when you move up an age group.' :
        !next ? 'You\'re in the oldest age group.' : 'Add your birth date to your profile to compare with your next age group.');
      gaps.innerHTML = ''; set('ageUpFine', '');
    } else {
      var year = dob[2] + next.min, now = new Date().getFullYear();
      var when = year === now ? 'this year' : year === now + 1 ? 'next year' : 'in ' + year;
      set('ageUpTitle', 'You move up to ' + next.label + ' ' + when);
      var t = latest ? latest.secs : NaN;
      var rNow = groupRank(state.course, state.stroke, d, group), rNext = groupRank(state.course, state.stroke, d, next);
      var turns = 'You turn ' + next.min + ' in ' + MONTH_NAMES[dob[0] - 1] + ' ' + year + '.';
      var moveUpOn = new Date(year, dob[0] - 1, dob[1]), soon = new Date();
      soon.setFullYear(soon.getFullYear() + 1);
      moveUpSoon = moveUpOn <= soon;
      set('ageUpShort', turns);
      if (!isFinite(t) || !rNow || !rNext) {
        set('ageUpText', turns + (!isFinite(t) ? ' Race the ' + ev + ' to see how you compare there.' : pending() ? ' Loading USMS rankings…' : ' ' + noRankText()));
        gaps.innerHTML = ''; set('ageUpFine', '');
      } else {
        var rows = [[group.label, t - median(rNow), false], [next.label, t - median(rNext), true]];
        set('ageUpShort', turns + ' Holding ' + race(t) + ', you\'re ' + Math.abs(rows[1][1]).toFixed(2) + ' s ' +
          (rows[1][1] > 0 ? 'off' : 'under') + ' the ' + next.label + ' median.');
        var behind = rows[0][1] > 0;
        set('ageUpText', turns + ' Hold today\'s ' + race(t) + ' and you ' +
          (behind ? (rows[1][1] < rows[0][1] ? 'get closer to' : 'drift further from') : 'stay ahead of') + ' the middle of the pack:');
        var max = Math.max(Math.abs(rows[0][1]), Math.abs(rows[1][1])) || 1;
        gaps.innerHTML = rows.map(function (r) {
          return '<div class="swim-gaps__row' + (r[2] ? ' is-next' : '') + '"><span>' + r[0] + '</span>' +
            '<span class="swim-gaps__track"><span style="width: ' + (Math.abs(r[1]) / max * 100).toFixed(1) + '%"></span></span>' +
            '<span class="swim-gaps__value">' + (r[1] < 0 ? '−' : '') + Math.abs(r[1]).toFixed(2) + ' s</span></div>';
        }).join('');
        setWithSynth('ageUpFine', (behind ? 'Gap to' : 'Time under') + ' the age-group median for ' + state.course + ' ' + ev + ', from USMS event rankings' +
          (rNow.seasonLabel ? ', ' + rNow.seasonLabel : '') + (rNow.converted ? ', converted from SCY' : '') + '.',
          rNow.synthetic || rNext.synthetic ? 'Synthetic data for ' + [rNow.synthetic && group.label, rNext.synthetic && next.label].filter(Boolean).join(' and ') + ': modeled, not real results.' : '');
      }
    }

    // Time since your last race, and what's coming up
    var last = predRaces().filter(function (r) { return r.date; }).sort(function (a, b) { return b.date.localeCompare(a.date); })[0];
    if (!last) {
      set('sinceTitle', 'Find your first meet');
      set('sinceText', 'A meet gives your goal a date, and your results show up here automatically.');
    } else {
      var a = last.date.split('-').map(Number), n = new Date();
      var months = (n.getFullYear() - a[0]) * 12 + n.getMonth() + 1 - a[1] - (n.getDate() < a[2] ? 1 : 0);
      set('sinceTitle', months >= 2 ? months + ' months since your last race' : months === 1 ? 'A month since your last race' : 'You raced this month');
      set('sinceText', 'Your last swim was ' + last.d + ' ' + lowerStroke(last.stroke) + ' at ' + race(last.secs) + ' in ' + MONTH_NAMES[a[1] - 1] + ' ' + a[0] + '. ' +
        (months >= 2 ? 'A meet gives your goal a date.' : 'Keep the momentum going.'));
    }
    var today0 = new Date(today() + 'T00:00:00');
    var upcoming = MEETS.map(function (m) { return Object.assign({}, m, { at: new Date(m.date) }); })
      .filter(function (m) { return m.at >= today0; }).sort(function (x, y) { return x.at - y.at; });
    var pool = upcoming.filter(function (m) { return !m.virtual && m.course === state.course; });
    var near = pool.filter(function (m) { return user.state && m.state === user.state; })[0] || pool[0];
    var virtual = upcoming.filter(function (m) { return m.virtual; })[0];
    var row = function (m, note) {
      return '<div class="swim-meets__row"><a href="' + m.url + '">' + m.title + '</a><span>' + note + MONTH_NAMES[m.at.getMonth()].slice(0, 3) + ' ' + m.at.getDate() + '</span></div>';
    };
    q('[data-comeback-meets]').innerHTML = (near ? row(near, near.state ? near.state + ' · ' : '') : '') + (virtual ? row(virtual, 'Virtual · ') : '');

    // One of the age-up and comeback cards: age-up when you move up within
    // a year, else comeback (since 2026-10-25). Members only.
    var pick = moveUpSoon ? q('.swim-ageup') : q('.swim-comeback');
    var member = !!((USERS[SWIMMER] || {}).loggedIn && (USERS[SWIMMER] || {}).membershipTier);
    root.querySelectorAll('[data-summary-fallback]').forEach(function (card) { card.hidden = !member || card !== pick; });
    // The goal, for Race Metrics: its Goal placeholders, Race Splits and
    // Rank and Tier use it until you type your own
    return { secs: goal, kind: kind };
  }


  // ---------- Rank and Tier ----------

  // Ranking tiers, as v4's, fastest first: the Top 10 (10th place), then to
  // the 25th, 50th and 75th percentiles of the full ranking, then the rest
  var TOP_10 = 'Top 10';
  var BOTTOM = '76–100%';
  var TIERS = [TOP_10, '11th–25%', '26–50%', '51–75%', BOTTOM];
  var TIER_SHARE = { '11th–25%': 0.25, '26–50%': 0.5, '51–75%': 0.75 };
  var TIER_WHERE = { 'Top 10': '≥10th place', '11th–25%': 'Top 25%', '26–50%': 'Top 50%', '51–75%': 'Top 75%', '76–100%': '> top 75%' };

  // A tier's cut: the slowest time in it. In a field under 40, 10th place is
  // slower than the 25% line; the tiers above it are then all Top 10.
  function cutOf(rank, tier) {
    if (tier === TOP_10) return topTen(rank);
    if (tier === BOTTOM) return Infinity;
    return Math.max(atShare(rank, TIER_SHARE[tier]), topTen(rank));
  }
  function tierOf(secs, rank) {
    for (var i = 0; i < TIERS.length; i++) {
      if (secs <= cutOf(rank, TIERS[i])) return TIERS[i];
    }
    return BOTTOM;
  }
  // Where a time would place: 1 + everyone faster; null past the end of a
  // truncated list
  function placeOf(secs, rank) {
    var faster = rank.times.filter(function (t) { return t < secs; }).length;
    return faster === rank.times.length && rank.truncated ? null : faster + 1;
  }

  // Rank and Tier, as v4's, from your races (since 2026-10-28; it ranked
  // your goal before, as Age Group Rank now does): your latest race in Your
  // Event on the ladder of its season's ranking for the age group you were
  // in then (racePlacing), or this season's while that one isn't loaded or
  // published yet; then your best placing each season. "Current" when that's
  // the newest ranking, "Last" when the race is from an earlier season.
  // Members only: others see it blurred under a join prompt. While rankings
  // load, grey rungs hold its place.
  function renderTier() {
    var d = Number(state.distance);
    var races = eventRaces(), latest = races[races.length - 1];
    var current = groupRank(state.course, state.stroke, d, ageGroup());
    var p = latest ? racePlacing(latest) : null;
    var rank = p ? p.rank : current, group = p ? p.group : ageGroup();
    var older = !!(p && current && p.season < current.season);
    set('rankTierTitle', (older ? 'Last' : 'Current') + ' Rank and Tier');
    var user = USERS[SWIMMER] || {}, member = !!(user.loggedIn && user.membershipTier);
    var gender = swimmerGender();
    setWithSynth('rankTierSub', state.course + ' ' + state.distance + ' ' + lowerStroke(state.stroke) + (gender ? ' · ' + gender.toLowerCase() + ' ' + group.label : '') +
      (rank ? ' · ' + (rank.seasonLabel ? rank.seasonLabel + ' season, ' : '') + rank.n.toLocaleString() + ' ranked' +
        (rank.converted ? ' · converted from SCY' : '') : ''), rank && rank.synthetic && '(synthetic data)');
    var rungs = root.querySelector('[data-rank-rungs]'), next = root.querySelector('[data-rank-next]');
    var body = root.querySelector('[data-rank-body]'), lock = root.querySelector('[data-rank-lock]');
    var t = latest ? latest.secs : NaN;
    if (!rank || !isFinite(t)) {
      var loading = !rank && pending();
      rungs.innerHTML = loading ? new Array(7).join('<span class="swim-skel swim-skel__rung" aria-hidden="true"></span>') : '';
      next.textContent = loading ? 'Loading USMS rankings…' : !rank ? noRankText() : 'Race the ' + state.distance + ' ' + lowerStroke(state.stroke) + ' to see your tier.';
      lock.hidden = true;
      body.classList.remove('is-locked');
      set('tierBest', '');
      root.querySelector('[data-tier-best]').hidden = true;
      renderRankSeasons([], null);
      return;
    }
    var here = tierOf(t, rank);
    // The fastest swim first, for reference (not a tier), then Top 10 down
    rungs.innerHTML = '<div class="swim-rung swim-rung--fastest"><b>Fastest</b><span>1st place</span><span>' + race(rank.times[0]) + '</span></div>' +
      TIERS.map(function (tier) {
        var c = cutOf(rank, tier);
        // A tier that's all Top 10 in a small field has no cut of its own
        var shared = tier !== TOP_10 && tier !== BOTTOM && c === topTen(rank);
        return '<div class="swim-rung' + (tier === here ? ' is-here' : '') + '"><b>' + tier + '</b><span>' + TIER_WHERE[tier] + '</span><span>' +
          (tier === BOTTOM ? '> ' + race(cutOf(rank, '51–75%')) : shared ? 'all Top 10' : !isFinite(c) ? '—' : race(c)) + '</span></div>';
      }).join('');
    var k = TIERS.indexOf(here), up = null;
    for (var i = k - 1; i >= 0 && !up; i--) if (cutOf(rank, TIERS[i]) < t) up = TIERS[i];
    var place = p ? p.place : placeOf(t, rank);
    var placed = 'Your last race, ' + race(t) + ' on ' + formatDate(latest.date) + ', ' +
      (place ? (p && p.official ? 'is #' + p.official + ' in the published ranking' : 'places ' + ordinal(place) + ' of ' + rank.n.toLocaleString()) :
        'is outside the ' + rank.times.length + ' listed') + '.';
    next.innerHTML = up ? '<b>Next rung: ' + up + ' at ' + race(cutOf(rank, up)) + '.</b> ' + placed + ' ' + (t - cutOf(rank, up)).toFixed(2) + ' s to go.' :
      '<b>You\'re in the Top 10.</b> ' + placed;
    lock.hidden = member;
    body.classList.toggle('is-locked', !member);
    set('lockTitle', up ? 'You\'re one rung from ' + up + '.' : 'You\'re in the Top 10 range.');

    // Your best placing each season, each race in its own season's ranking
    var seasons = {};
    races.map(racePlacing).forEach(function (q) {
      if (q && q.place && (!seasons[q.season] || q.place / q.rank.n < seasons[q.season].place / seasons[q.season].rank.n)) seasons[q.season] = q;
    });
    var bests = Object.keys(seasons).sort().map(function (key) { return seasons[key]; });
    var best = bests.reduce(function (b, q) { return !b || beatsOf(q) > beatsOf(b) ? q : b; }, null);
    root.querySelector('[data-tier-best]').hidden = !best;
    set('tierBest', best ? topShare(best) + ', ' + (best.rank.seasonLabel || best.season) : '');
    renderRankSeasons(bests, best);
  }

  // Practice this, as v4's Race Splits: the race pace in pieces from a
  // push, at the chosen strategy. Pieces follow v4's split lengths (25s for
  // the 50, 50s to the 200, then 100s, 150s for the mile), not the split
  // interval above. A 50: its first 25 from a push, PUSH slower than off the
  // dive; longer races: their middle splits.
  var PUSH = 0.7; // seconds a push start runs slower than a dive
  function renderPractice(total, distance) {
    if (!isFinite(total)) {
      set('practiceSet', 'Set a goal to plan your practice');
      set('practiceNote', '');
      return;
    }
    var leg = distance <= 50 ? 25 : distance <= 200 ? 50 : distance === 1650 ? 150 : 100;
    var n = distance / leg, segs = splitTimes(total, n, state.strategy);
    if (leg === 25) { // the 50 (a 100 is also two splits, but of 50)
      set('practiceSet', '8 × 25 from a push at ' + race(segs[0] + PUSH));
      set('practiceNote', 'Rest 45 s. Push starts run about ' + PUSH + ' s slower than a dive.');
    } else {
      var mid = segs.slice(1).reduce(function (a, b) { return a + b; }, 0) / (n - 1);
      set('practiceSet', Math.min(10, Math.max(4, n)) + ' × ' + leg + ' from a push at ' + race(mid));
      set('practiceNote', 'Rest ' + (leg <= 50 ? 20 : leg <= 100 ? 30 : 40) + ' s. That\'s your race pace after the dive.');
    }
  }

  // Keep the split interval one that divides the distance: the largest valid
  // one no longer than the current, else the smallest valid
  var INTERVALS = [25, 50, 100];

  function fitInterval(distance) {
    var valid = INTERVALS.filter(function (i) { return distance % i === 0; });
    if (valid.indexOf(Number(state.interval)) >= 0) return;
    var shorter = valid.filter(function (i) { return i <= Number(state.interval); });
    state.interval = String(shorter.length ? shorter[shorter.length - 1] : valid[0]);
  }

  // Your age group with younger groups (what you might have swum then) and
  // older ones (what to expect), ten years apart. Near either end of the age
  // range the spare rows go to the other side.
  function renderAges(age, base) {
    var list = root.querySelector('[data-st-age-rows]');
    if (!age) {
      list.innerHTML = '<li class="swim-ages__empty">Enter an age of 18 or older.</li>';
      return;
    }
    // No time yet: the same rows, each "- -", with empty bars
    var mine = 0, younger = [], older = [], i;
    AGE_GROUPS.forEach(function (g, k) { if (age >= g.min) mine = k; });
    for (i = mine - 2; i >= 0; i -= 2) younger.push(i);
    if (mine === 1) younger.push(0); // 25-29's only younger group is 18-24
    for (i = mine + 2; i < AGE_GROUPS.length; i += 2) older.push(i);
    var others = AGE_ROWS - 1;
    var nYounger = Math.min(younger.length, Math.max(others / 2, others - older.length));
    var picks = younger.slice(0, nYounger).reverse()
      .concat([mine], older.slice(0, others - nYounger));

    var rows = picks.map(function (k) {
      var g = AGE_GROUPS[k];
      // a guest's default age group isn't theirs until they pick it: not bold
      return { label: g.label, time: base / AGE_GROUPS[mine].factor * g.factor, current: k === mine && !(state.guest && !state.ageChosen) };
    });
    var times = rows.map(function (r) { return r.time; });
    var lo = Math.min.apply(null, times) * 0.85, hi = Math.max.apply(null, times) * 1.03;

    list.innerHTML = rows.map(function (r) {
      var w = isFinite(r.time) ? Math.round((r.time - lo) / (hi - lo) * 100) : 0;
      return '<li class="swim-ages__row' + (r.current ? ' is-current' : '') + '">' +
        '<span class="swim-ages__group">' + r.label + (r.current ? '<span class="visually-hidden"> (your age group)</span>' : '') + '</span>' +
        '<span class="swim-ages__track" aria-hidden="true"><span style="width: ' + w + '%"></span></span>' +
        '<span class="swim-ages__time">' + (isFinite(r.time) ? race(r.time) : EMPTY) + '</span></li>';
    }).join('');
  }

  // ---------- Your races ----------

  var RACES_SHOWN = 6;
  var racesShown = 0; // set by balanceRacePlanning; 0 is RACES_SHOWN
  var racesMatching = 0; // Your Races in the filters, set by renderRaces
  // Whose races these are: the active persona, as current-user.js resolves
  // it (?user=, then sessionStorage.activeUser, then the page's swimmerId).
  // Each persona's races come from src/_data/raceHistory.json, embedded as
  // #race-history-data; their birth date from users.json (#site-users-data).
  var HISTORY = { swimmers: {} };
  try {
    HISTORY = JSON.parse(document.getElementById('race-history-data').textContent);
  } catch (e) {}
  var USERS = {};
  try {
    USERS = JSON.parse(document.getElementById('site-users-data').textContent).users;
  } catch (e) {}

  function swimmerId() {
    var id = null;
    try {
      id = new URLSearchParams(location.search).get('user') || sessionStorage.getItem('activeUser');
    } catch (e) {}
    return id && USERS[id] ? id : HISTORY.default;
  }
  var SWIMMER = swimmerId();
  var RACES_KEY = 'swimTools.races.' + SWIMMER;

  // Age on a date (YYYY-MM-DD) from the persona's birth date (MM/DD/YYYY),
  // or null without one
  // Logged out, the page doesn't know who you are, so no age either
  function ageOn(date) {
    if (!(USERS[SWIMMER] || {}).loggedIn) return null;
    var b = ((USERS[SWIMMER] || {}).birthDate || '').split('/');
    if (b.length !== 3) return null;
    var d = date.split('-').map(Number);
    return d[0] - b[2] - (d[1] * 100 + d[2] < b[0] * 100 + Number(b[1]) ? 1 : 0);
  }

  // The viewer's saved races for this persona if they've added or removed
  // any, otherwise the persona's seed list (none for a persona who hasn't
  // raced). Storage can be missing or blocked, so every read and write is
  // guarded.
  function loadRaces() {
    var races = null;
    try {
      races = JSON.parse(localStorage.getItem(RACES_KEY));
    } catch (e) {}
    if (!Array.isArray(races)) races = ((HISTORY.swimmers || {})[SWIMMER] || {}).races || [];
    return races.map(function (r, i) {
      return {
        id: i + 1, course: r.course, distance: String(r.distance), stroke: r.stroke,
        time: String(r.time), date: r.date || '',
        age: r.age != null ? r.age : r.date ? ageOn(r.date) : null
      };
    });
  }

  function saveRaces() {
    try {
      localStorage.setItem(RACES_KEY, JSON.stringify(state.races.map(function (r) {
        return { course: r.course, distance: r.distance, stroke: r.stroke, time: r.time, date: r.date, age: r.age };
      })));
    } catch (e) {}
  }

  // Start from the persona: their age today (Age Group Conversion) and its age
  // group, and Your Event as the event they've raced most (latest wins a tie)
  function startFromSwimmer() {
    var age = ageOn(today());
    if (age >= 18) {
      state.age = String(age);
      state.ageKnown = true;
      AGE_GROUPS.forEach(function (g) { if (age >= g.min) state.ageGroup = String(g.min); });
    }
    // The age group select, at the top of the page, only when we don't know
    // your age: logged out, or no birth date on the profile
    root.querySelector('[data-st-age-group-field]').hidden = age >= 18;
    // The Sex choice, before it, likewise only when we don't know it
    var known = USERS[SWIMMER] && USERS[SWIMMER].loggedIn && { M: 1, F: 1 }[USERS[SWIMMER].gender];
    root.querySelector('[data-st-sex-field]').hidden = !!known;
    // A greeting as on v4, and in the select's place, your sex and age group
    var user = USERS[SWIMMER] || {};
    if (user.loggedIn && user.firstName) set('greeting', 'Welcome back, ' + user.firstName + '. Here are your races, times and training, all in one place.');
    root.querySelector('[data-st-who]').hidden = !(age >= 18);
    if (age >= 18) {
      set('whoName', whoName());
      set('who', whoText());
    }
    var counts = {}, best = null;
    state.races.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (r) {
      var key = r.course + ' ' + r.distance + ' ' + r.stroke;
      counts[key] = (counts[key] || 0) + 1;
      if (!best || counts[key] >= counts[best]) best = key;
    });
    if (best) {
      best = best.split(' ');
      state.course = best[0]; state.distance = best[1]; state.stroke = best[2];
    }
    // A guest (logged out): the 50 free SCY in Race Metrics, with its
    // age-group median as the time (goalAuto) until they type their own,
    // following the age group and the event until then; and the 50 free SCY
    // in Time Conversions, empty until they enter a time or pace
    if (!user.loggedIn) {
      state.course = 'SCY'; state.distance = '50'; state.stroke = 'Free';
      state.goalAuto = true;
      // Their Age Group and Competition Category start as defaults: grey,
      // and the chart's projections grey too, until they pick each
      state.guest = true;
      state.conv.course = 'SCY'; state.conv.distance = '50'; state.conv.stroke = 'Free';
    }
  }

  // "2026-09-19" as "Sep 19, 2026"
  function formatDate(iso) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!p) return '';
    return new Date(Date.UTC(+p[1], +p[2] - 1, +p[3])).toLocaleDateString('en-US',
      { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  }

  // Today as YYYY-MM-DD, in the viewer's time zone
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  // Your Races, as v4's: every race, newest first (undated ones last,
  // newest added first), each against your best at that event (course,
  // distance and stroke); the newest RACES_SHOWN unless expanded, when the
  // list scrolls inside the card
  function renderRaces() {
    var list = root.querySelector('[data-st-races]');
    var toggle = root.querySelector('[data-races-toggle]');
    var races = state.races.map(function (r) {
      return { id: r.id, course: r.course, d: r.distance, stroke: r.stroke, secs: parse(r.time), date: r.date };
    }).filter(function (r) { return isFinite(r.secs); })
      .sort(function (a, b) { return (b.date || '').localeCompare(a.date || '') || b.id - a.id; });
    var key = function (r) { return r.course + ' ' + r.d + ' ' + r.stroke; };
    var bests = {};
    races.forEach(function (r) { if (!(bests[key(r)] <= r.secs)) bests[key(r)] = r.secs; });
    var dated = races.filter(function (r) { return r.date; });
    var first = dated.length ? dated[dated.length - 1].date.slice(0, 4) : '';
    set('racesSub', races.length ? races.length + (races.length === 1 ? ' race' : ' races') + (first ? ' since ' + first : '') +
      ' · new meet results appear automatically' : 'No races yet · meet results appear here automatically');
    // The filters: each "All" ('') or one value; Distance offers those
    // raced in the course and stroke chosen, and goes back to All when
    // they leave it out. Your best stays your best over every race.
    var f = state.racesFilter;
    var inCS = races.filter(function (r) { return (!f.course || r.course === f.course) && (!f.stroke || r.stroke === f.stroke); });
    var ds = [];
    inCS.forEach(function (r) { if (ds.indexOf(Number(r.d)) < 0) ds.push(Number(r.d)); });
    ds.sort(function (a, b) { return a - b; });
    if (f.distance && ds.indexOf(Number(f.distance)) < 0) f.distance = '';
    var dsel = root.querySelector('[data-races-filter="distance"]');
    dsel.innerHTML = '<option value="">All</option>' + ds.map(function (d) { return '<option value="' + d + '">' + d + '</option>'; }).join('');
    ['course', 'stroke', 'distance'].forEach(function (k) {
      root.querySelector('[data-races-filter="' + k + '"]').value = f[k];
      set('racesFilter-' + k, f[k] || k.charAt(0).toUpperCase() + k.slice(1));
      root.querySelector('[data-st="racesFilter-' + k + '"]').classList.toggle('is-all', !f[k]);
    });
    var filtered = !!(f.course || f.stroke || f.distance);
    var all = races;
    races = inCS.filter(function (r) { return !f.distance || Number(r.d) === Number(f.distance); });
    racesMatching = races.length;
    root.querySelector('[data-races-filters]').hidden = all.length < 2;
    root.querySelector('[data-races-filters] [data-races-clear]').hidden = !filtered;
    root.querySelector('[data-races-none]').hidden = !(filtered && !races.length);
    if (filtered) set('racesSub', races.length + ' of ' + all.length + ' races');
    var count = racesShown || RACES_SHOWN;
    var shown = state.racesExpanded ? races : races.slice(0, count);
    list.classList.toggle('is-all', state.racesExpanded);
    list.innerHTML = shown.length ? shown.map(function (r) {
      var best = bests[key(r)], pb = r.secs === best;
      return '<li class="swim-races__row"><span class="swim-races__course">' + r.course + '</span>' +
        '<span>' + r.d + ' ' + r.stroke + ' <span class="swim-races__date">' + formatDate(r.date) + '</span></span>' +
        '<span class="swim-badge' + (pb ? ' swim-badge--best' : '') + '">' + (pb ? 'Best' : '+' + (r.secs - best).toFixed(2) + ' vs best') + '</span>' +
        '<span class="swim-races__time">' + race(r.secs) + '</span>' +
        // Pace per 100, unlabeled on screen
        '<span class="swim-races__pace" title="Pace per 100 ' + (r.course === 'SCY' ? 'yards' : 'meters') + '">' +
        clock(r.secs / Number(r.d) * 100) + '<span class="visually-hidden"> per 100 ' + (r.course === 'SCY' ? 'yards' : 'meters') + '</span></span></li>';
    }).join('') : '';
    // No races: the Find an Event promo in the list's place
    list.hidden = !shown.length;
    root.querySelector('[data-races-promo]').hidden = !!all.length;
    toggle.hidden = races.length <= count;
    toggle.setAttribute('aria-expanded', String(state.racesExpanded));
    toggle.textContent = state.racesExpanded ? 'Show fewer' : 'Show all ' + races.length;
  }


  // ---------- Race History chart (as v4's) ----------

  // As v4's renderTrend (swim-tools-v4.js), but one event only (since
  // 2026-10-27): your races in Your Event over time, as pace per 100 up the
  // side (slower higher), each dot a race labelled with its time, your best
  // a solid ▲. Behind them, Time Predictions' age-group lines and shading,
  // season by season (your age at the SCY season's end, May 31), where those
  // rankings exist. Zoom (out, in) and drag through the years once
  // they span more than five (three on phones, which start there).
  var TREND_COLOR = '#0068AD'; // your races' line and dots, USMS blue
  var LABEL_LIMIT = 40; // more of Your Event's dots than this: times on hover
  var YEAR_MS = 365.25 * 864e5, ZOOM_MIN = 5 * YEAR_MS, ZOOM_STEP = 0.6;
  // Phones (since 2026-10-29): three years at a time, from the start
  var isPhone = function () { return !!window.matchMedia && matchMedia('(max-width: 767px)').matches; };
  var zoomMin = function () { return isPhone() ? 3 * YEAR_MS : ZOOM_MIN; };
  // hidden: the age group's lines turned off (top, ten, mid, low); zoom:
  // the years shown (null: all)
  var trend = { hidden: {}, zoom: { key: null, span: null, end: null }, dragged: false };

  // Races picked in the Your Races modal, per chart (pred: Time
  // Predictions; Race History's went 2026-10-27, when it became one event
  // only): race ids, or null for the chart's own choice. Not saved. No link
  // opens the modal for now.
  var picked = { pred: null };
  var PICK_CHARTS = { pred: 'Time Predictions' };

  // A chart's "Showing N selected races · Clear" line, while it has a
  // selection (shown: how many of them it can draw)
  function renderPickedNote(target, shown) {
    var note = root.querySelector('[data-picked-note="' + target + '"]');
    if (!note) return;
    var ids = picked[target];
    note.hidden = !ids;
    if (!ids) return;
    var n = ids.length, races = n === 1 ? ' race' : ' races';
    note.querySelector('[data-picked-text]').textContent = shown === n ?
      'Showing ' + n + ' selected' + races + '.' :
      shown ? 'Showing ' + shown + ' of your ' + n + ' selected' + races + ' (only ' + lowerStroke(state.stroke) + ' races here).' :
      'None of your ' + n + ' selected' + races + ' are ' + lowerStroke(state.stroke) + ' races.';
  }

  // ---------- Your Races modal ----------

  // pick: which chart it adds to, the boxes checked (ids) and the filters
  var pick = { target: 'pred', ids: [], course: '', stroke: '', distance: '' };

  function pickRaces() {
    return state.races.map(function (r) {
      return { id: r.id, course: r.course, d: Number(r.distance), stroke: r.stroke, secs: parse(r.time), date: r.date };
    }).filter(function (r) { return isFinite(r.secs); })
      .sort(function (a, b) { return (b.date || '').localeCompare(a.date || '') || b.id - a.id; });
  }

  // Opening: for the chart it came from, its current selection checked, no filters
  function preparePick(target) {
    pick = { target: target, ids: (picked[target] || []).slice(), course: '', stroke: '', distance: '' };
    renderPick();
  }

  function renderPick() {
    var modal = document.getElementById('swimDeckRaces');
    if (!modal) return;
    var all = pickRaces();
    // Distances on offer: those raced in the course and stroke chosen
    var inCS = all.filter(function (r) { return (!pick.course || r.course === pick.course) && (!pick.stroke || r.stroke === pick.stroke); });
    var ds = [];
    inCS.forEach(function (r) { if (ds.indexOf(r.d) < 0) ds.push(r.d); });
    ds.sort(function (a, b) { return a - b; });
    if (pick.distance && ds.indexOf(Number(pick.distance)) < 0) pick.distance = '';
    var dsel = modal.querySelector('[data-pick-input="distance"]');
    dsel.innerHTML = '<option value="">All</option>' + ds.map(function (d) { return '<option value="' + d + '">' + d + '</option>'; }).join('');
    dsel.value = pick.distance;
    modal.querySelector('[data-pick-input="stroke"]').value = pick.stroke;
    modal.querySelector('[data-pick-input="course"]').value = pick.course;
    var shown = inCS.filter(function (r) { return !pick.distance || r.d === Number(pick.distance); });
    var checked = function (r) { return pick.ids.indexOf(r.id) >= 0; };
    pick.shown = shown.map(function (r) { return r.id; });
    modal.querySelector('[data-pick-list]').innerHTML = shown.length ? shown.map(function (r) {
      return '<li><label class="swim-pick__row"><input type="checkbox" data-pick-id="' + r.id + '"' + (checked(r) ? ' checked' : '') + '>' +
        '<span class="swim-races__course">' + r.course + '</span>' +
        '<span class="swim-pick__event">' + r.d + ' ' + r.stroke + ' <span class="swim-races__date">' + formatDate(r.date) + '</span></span>' +
        '<span class="swim-races__time">' + race(r.secs) + '</span></label></li>';
    }).join('') : '<li class="swim-pick__none">No races match.</li>';
    set('pickIntro', 'Check the races to show on ' + PICK_CHARTS[pick.target] + '; it shows only those until you clear them.');
    renderPickStatus();
  }

  // Ticking boxes leaves the list (and its scroll) alone: just Select all
  // shown, the count and Add to chart
  function renderPickStatus() {
    var modal = document.getElementById('swimDeckRaces');
    var shown = pick.shown || [];
    modal.querySelectorAll('[data-pick-id]').forEach(function (box) {
      box.checked = pick.ids.indexOf(Number(box.getAttribute('data-pick-id'))) >= 0;
    });
    var on = shown.filter(function (id) { return pick.ids.indexOf(id) >= 0; }).length;
    var allBox = modal.querySelector('[data-pick-all]');
    allBox.checked = !!shown.length && on === shown.length;
    allBox.indeterminate = on > 0 && on < shown.length;
    allBox.disabled = !shown.length;
    set('pickCount', shown.length + (shown.length === 1 ? ' race' : ' races') + ' shown · ' + pick.ids.length + ' selected');
    modal.querySelector('[data-pick-add]').disabled = !pick.ids.length;
  }

  document.addEventListener('click', function (e) {
    var opener = e.target.closest('[data-races-target]');
    if (opener) { preparePick(opener.getAttribute('data-races-target')); return; }
    if (e.target.closest('[data-pick-add]') && pick.ids.length) {
      picked[pick.target] = pick.ids.slice();
      close(document.getElementById('swimDeckRaces'));
      render();
      return;
    }
    var clear = e.target.closest('[data-picked-clear]');
    if (clear) {
      picked[clear.getAttribute('data-picked-clear')] = null;
      render();
    }
  });

  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el.hasAttribute('data-pick-input')) {
      pick[el.getAttribute('data-pick-input')] = el.value;
      renderPick();
    } else if (el.hasAttribute('data-pick-id')) {
      var id = Number(el.getAttribute('data-pick-id')), at = pick.ids.indexOf(id);
      if (el.checked && at < 0) pick.ids.push(id);
      if (!el.checked && at >= 0) pick.ids.splice(at, 1);
      renderPickStatus();
    } else if (el.hasAttribute('data-pick-all')) {
      // Every race shown in, or out; the ones filtered away stay as they were
      document.querySelectorAll('#swimDeckRaces [data-pick-id]').forEach(function (box) {
        var id = Number(box.getAttribute('data-pick-id')), at = pick.ids.indexOf(id);
        if (el.checked && at < 0) pick.ids.push(id);
        if (!el.checked && at >= 0) pick.ids.splice(at, 1);
      });
      renderPickStatus();
    }
  });

  // The zoom bar: hidden when every race fits in five years; each button off
  // at its limit, and the years in view for screen readers
  function renderZoom(card, canZoom, zoomed, full, span, w0, w1) {
    var bar = card.querySelector('[data-zoom-bar]');
    bar.hidden = !canZoom;
    card.querySelector('[data-drag-hint]').hidden = true;
    card.querySelector('.swim-trend__chart').classList.toggle('is-draggable', canZoom && zoomed);
    if (!canZoom) return;
    var years = function (ms) { return Math.round(ms / YEAR_MS); };
    var yr = function (t) { return new Date(t).getFullYear(); };
    // A view starting within a day of New Year's (a phone's three calendar
    // years) is named from that year
    set('zoomLabel', zoomed ? yr(w0 + 864e5) + '–' + yr(w1) + ' · ' + years(span) + ' of ' + years(full) + ' years' :
      'All ' + years(full) + ' years · ' + yr(w0) + '–' + yr(w1));
    bar.querySelector('[data-zoom="in"]').disabled = span <= zoomMin() + 1;
    bar.querySelector('[data-zoom="out"]').disabled = !zoomed;
    // Zoomed in on a touch screen, say the chart drags, until the first drag
    card.querySelector('[data-drag-hint]').hidden = !(zoomed && !trend.dragged && window.matchMedia && matchMedia('(pointer: coarse)').matches);
  }

  // The age group's rankings in Your Event each season the chart covers, as
  // Time Predictions' lines: fastest (top), 10th place (ten), median (mid)
  // and slowest (low), for the age group you were in that season (your age
  // on May 31, the season's end). Only seasons whose rankings are loaded.
  function seasonRanks(t0, t1) {
    if (!swimmerGender()) return [];
    var seasons = {};
    (AVAILABLE || []).forEach(function (x) { seasons[x.season] = 1; });
    var d = Number(state.distance);
    return Object.keys(seasons).map(Number).sort().map(function (season) {
      var at = season + '-05-31', t = new Date(at + 'T00:00:00').getTime(), age = ageOn(at);
      if (t < t0 || t > t1 || age == null) return null;
      var g = groupOf(age), r = g && groupRank(state.course, state.stroke, d, g, season);
      if (!r) return null;
      var pace = function (secs) { return secs / (d / 100); };
      // A list of only the top swims (truncated) has no median, and its
      // slowest would be just the slowest of those: neither is drawn
      return { t: t, season: season, group: g.label, synthetic: r.synthetic,
        top: pace(r.times[0]), ten: pace(topTen(r)), mid: pace(median(r)), low: r.truncated ? NaN : pace(typicalSlowest(r)) };
    }).filter(Boolean);
  }

  function renderTrend() {
    var card = root.querySelector('[data-trend]');
    if (!card) return;
    // One event only (since 2026-10-27): Your Event's course, distance and
    // stroke
    var d = Number(state.distance), ev = state.course + ' ' + d + ' ' + lowerStroke(state.stroke);
    var races = eventRaces();
    // No races at all: no card. Races, but none in Your Event: the card
    // stays, its chart blank, with a note in red over it.
    var anyRaces = predRaces().some(function (r) { return r.date; });
    card.hidden = !anyRaces;
    var emptyNote = card.querySelector('[data-trend-empty]');
    emptyNote.hidden = !!races.length || !anyRaces;
    var legend = card.querySelector('[data-trend-legend]');
    var svg = card.querySelector('[data-trend-svg]'), dots = card.querySelector('[data-trend-dots]');
    if (card.hidden) return;
    if (!races.length) {
      emptyNote.textContent = 'You haven\'t raced the ' + ev + ' yet.';
      svg.innerHTML = ''; dots.innerHTML = ''; legend.innerHTML = '';
      card.querySelector('[data-trend-y]').innerHTML = '';
      card.querySelector('[data-trend-axis]').innerHTML = '';
      card.querySelector('[data-zoom-bar]').hidden = true;
      card.querySelector('[data-drag-hint]').hidden = true;
      set('trendNote', 'Your ' + ev + ' races over time, as pace per 100 (slower is higher).');
      return;
    }
    var color = TREND_COLOR;
    var best = Math.min.apply(null, races.map(function (r) { return r.secs; }));
    var pace = function (r) { return r.secs / (d / 100); };
    var when = function (r) { return new Date(r.date + 'T00:00:00').getTime(); };
    var t0 = Math.min.apply(null, races.map(when)), t1 = Math.max.apply(null, races.map(when));
    // The years run to now (since 2026-10-27; with your goal before), so
    // the age group's lines carry on past your last race, and a single
    // race has seasons beside it. Your goal, once typed (Race Metrics'
    // Goal): a solid deep yellow dot, as Time Predictions', at today.
    var goalSecs = !state.goalAuto && state.goal !== '' && validEntry(state.goal) ? parse(state.goal) : NaN;
    var goalT = new Date(today() + 'T00:00:00').getTime();
    var goalPace = goalSecs / (d / 100);
    var nowRank = groupRank(state.course, state.stroke, d, ageGroup());
    var goalWins = isFinite(goalSecs) && !!nowRank && goalSecs <= nowRank.times[0];
    t1 = Math.max(t1, goalT);
    // Phones start on three calendar years: one race's year in the middle,
    // or the last race's year at the right with the two before it. The
    // years run out to them, so the chart can show them whole.
    var phoneView = null;
    if (isPhone()) {
      var lastYear = new Date(Math.max.apply(null, races.map(when))).getFullYear();
      var firstYear = races.length === 1 ? lastYear - 1 : lastYear - 2;
      phoneView = { w0: new Date(firstYear, 0, 1).getTime(), w1: new Date(firstYear + 3, 0, 1).getTime() - 864e5 };
      t0 = Math.min(t0, phoneView.w0);
      t1 = Math.max(t1, phoneView.w1);
    }
    // The age group's lines, over the races' years. A line missing from
    // some seasons (no median or slowest where only the top swims are
    // listed) carries its nearest season's value across them, so every
    // line runs the chart's full width
    var ranks = seasonRanks(t0, t1), off = trend.hidden;
    ['top', 'ten', 'mid', 'low'].forEach(function (k) {
      var have = ranks.filter(function (p) { return isFinite(p[k]); });
      if (!have.length) return;
      var last = have[0][k];
      ranks.forEach(function (p) { if (isFinite(p[k])) last = p[k]; else p[k] = last; });
    });
    // The years shown: every race to start with, zoomed down to five; a new
    // event starts over
    var z = trend.zoom, zkey = state.course + ' ' + d + ' ' + state.stroke;
    if (z.key !== zkey) {
      z.key = zkey;
      z.span = phoneView ? phoneView.w1 - phoneView.w0 : null;
      z.end = phoneView ? phoneView.w1 : null;
    }
    var full = t1 - t0, canZoom = full > zoomMin();
    var span = canZoom && z.span ? Math.min(full, Math.max(zoomMin(), z.span)) : full;
    var end = z.end == null ? t1 : Math.min(t1, Math.max(t0 + span, z.end));
    var w0 = end - span, w1 = end, zoomed = span < full - 1;
    z.range = { t0: t0, t1: t1, span: span, end: end };
    var inWin = function (t) { return t >= w0 - 864e5 && t <= w1 + 864e5; };

    // The legend, as Time Predictions': your races, then the age group's
    // lines as pills that turn them off and on, fastest first. Named by the
    // age group when it's one throughout ("50–54 fastest").
    var groups = [];
    ranks.forEach(function (p) { if (groups.indexOf(p.group) < 0) groups.push(p.group); });
    var who = groups.length === 1 ? groups[0] : 'Age group';
    var key = function (id, text) {
      return '<button type="button" class="swim-trend__key" data-trend-line="' + id + '" aria-pressed="' + !off[id] + '">' +
        '<span class="swim-pred-swatch swim-pred-swatch--' + id + '" aria-hidden="true"></span>' + text + '</button>';
    };
    legend.innerHTML = '<span class="swim-trend__key swim-trend__key--static">' +
      '<span class="swim-trend__swatch swim-trend__swatch--event" style="background: ' + color + '" aria-hidden="true"></span>Your ' + state.distance + ' ' + lowerStroke(state.stroke) + '</span>' +
      // The ▲ key: not a toggle, just what the mark means
      '<span class="swim-trend__key swim-trend__key--static"><span class="swim-trend__swatch swim-trend__swatch--best" aria-hidden="true"></span>Personal Best</span>' +
      (isFinite(goalPace) ? '<span class="swim-trend__key swim-trend__key--static"><span class="swim-trend__swatch swim-pred-swatch--goal" aria-hidden="true"></span>Your goal</span>' : '') +
      (ranks.length ? key('top', who + ' fastest') + key('ten', who + ' top ten') + key('mid', who + ' median') + key('low', who + ' slowest') : '');

    // The pace scale fits the races in view and the lines shown
    var seen = races.filter(function (r) { return inWin(when(r)); });
    var paces = (seen.length ? seen : races).map(pace);
    ranks.forEach(function (p) {
      if (!inWin(p.t)) return;
      ['top', 'ten', 'mid', 'low'].forEach(function (k) { if (!off[k] && isFinite(p[k])) paces.push(p[k]); });
    });
    if (isFinite(goalPace) && inWin(goalT)) paces.push(goalPace);
    var fastestPace = Math.min.apply(null, paces);
    var scale = paceScale(fastestPace, Math.max.apply(null, paces), fastestPace);
    // Times along 4–96%, so labels on the first and last races aren't cut off
    var xAt = function (t) { return w1 > w0 ? 4 + (t - w0) / (w1 - w0) * 92 : 50; };
    var x = function (r) { return xAt(when(r)); };
    var y = function (r) { return scale.y(pace(r)); };
    var labels = seen.length <= LABEL_LIMIT;
    // Zoomed in, lines run on past the edges and are cut there
    svg.style.clipPath = zoomed ? 'inset(-40px 3.5% -40px 3.5%)' : '';

    // The age group's lines and shading, as Time Predictions' (its classes):
    // 3% black under the slowest, 5% between the median and the top ten, 8%
    // under the top ten, white under the fastest
    // Out to the chart's edges, left and right: the first season's values
    // carried flat back to the left edge, the last season's on to the right
    // (where the view doesn't already reach them)
    if (ranks.length && w1 > w0) {
      var pad = (w1 - w0) * 4 / 92, tl = w0 - pad, tr = w1 + pad;
      if (ranks[0].t > tl) ranks.unshift(Object.assign({}, ranks[0], { t: tl, edge: true }));
      if (ranks[ranks.length - 1].t < tr) ranks.push(Object.assign({}, ranks[ranks.length - 1], { t: tr, edge: true }));
    }
    var line = function (k) {
      return ranks.filter(function (p) { return isFinite(p[k]); })
        .map(function (p) { return xAt(p.t).toFixed(2) + ',' + scale.y(p[k]).toFixed(1); }).join(' ');
    };
    var fill = function (k) {
      var ps = ranks.filter(function (p) { return isFinite(p[k]); });
      return ps.length ? line(k) + ' ' + xAt(ps[ps.length - 1].t).toFixed(2) + ',100 ' + xAt(ps[0].t).toFixed(2) + ',100' : '';
    };
    var band = ranks.filter(function (p) { return isFinite(p.mid) && isFinite(p.ten); });
    var bandPts = band.map(function (p) { return xAt(p.t).toFixed(2) + ',' + scale.y(p.mid).toFixed(1); })
      .concat(band.slice().reverse().map(function (p) { return xAt(p.t).toFixed(2) + ',' + scale.y(p.ten).toFixed(1); })).join(' ');
    var poly = function (cls, pts) { return pts ? '<polygon class="swim-pred__field' + cls + '" points="' + pts + '"></polygon>' : ''; };
    var pline = function (cls, k) { return off[k] ? '' : '<polyline class="swim-pred__line swim-pred__line--' + cls + '" points="' + line(k) + '"></polyline>'; };
    var lastRace = races[races.length - 1];
    svg.innerHTML = (ranks.length ?
      poly('', off.low ? '' : fill('low')) +
      poly(' swim-pred__field--mid', off.mid || off.ten || !band.length ? '' : bandPts) +
      poly(' swim-pred__field--top10', off.ten ? '' : fill('ten')) +
      poly(' swim-pred__field--clear', off.top ? '' : fill('top')) +
      pline('bottom', 'low') + pline('top10', 'ten') + pline('fastest', 'top') + pline('group', 'mid') : '') +
      // From your latest race to your goal: a light grey dashed line
      (isFinite(goalPace) && inWin(goalT) ? '<line class="swim-trend__line swim-trend__line--to-goal" x1="' + x(lastRace).toFixed(2) + '" y1="' + y(lastRace).toFixed(1) +
        '" x2="' + xAt(goalT).toFixed(2) + '" y2="' + scale.y(goalPace).toFixed(1) + '"></line>' : '') +
      '<polyline class="swim-trend__line is-event" style="stroke: ' + color + '" points="' + races.map(function (r) {
        return x(r).toFixed(2) + ',' + y(r).toFixed(1);
      }).join(' ') + '"></polyline>';
    dots.innerHTML = seen.map(function (r) {
      var at = 'left: ' + x(r).toFixed(2) + '%; top: ' + y(r).toFixed(1) + '%', isBest = r.secs === best;
      return '<span class="swim-trend__dot' + (isBest ? ' is-best' : '') + '" style="' + at + '; border-color: ' + color + '; background: ' + color + '" title="' +
        ev + ' · ' + formatDate(r.date) + ' · ' + race(r.secs) + (isBest ? ' (best)' : '') + '"></span>' +
        (labels || isBest ? '<span class="swim-trend__label is-below" style="' + at + '; color: ' + color + '">' + race(r.secs) + '</span>' : '');
    }).join('') + (isFinite(goalPace) && inWin(goalT) ? '<span class="swim-pred__dot is-goal" style="left: ' + xAt(goalT).toFixed(2) + '%; top: ' +
      scale.y(goalPace).toFixed(1) + '%" title="Your goal: ' + race(goalSecs) + ' in the ' + state.distance + ' ' + lowerStroke(state.stroke) + '. Change it on Race Goal."></span>' +
      // Projected Winner over it (since 2026-10-28), as Set a Race Goal's
      // track: the goal as fast as this season's fastest in your age group.
      // A small vertical pill, reading upward; under the dot when there's
      // no room above it
      (goalWins ? '<span class="swim-pred-win swim-trend__win' + (scale.y(goalPace) < 45 ? ' is-below' : '') + '" style="left: ' + xAt(goalT).toFixed(2) + '%; top: ' +
        scale.y(goalPace).toFixed(1) + '%">Projected Winner</span>' : '') : '');
    // Axes: pace up the side (its unit above), years along the bottom
    card.querySelector('[data-trend-y]').innerHTML = '<span class="swim-trend__unit">per 100 ' + COURSES[state.course].unit + '</span>' + scale.html;
    // Tablet and up: every year, while each has 30px (an 11px label and a
    // gap); otherwise, and on phones, about six (since 2026-10-30)
    var y0 = new Date(w0).getFullYear(), y1 = new Date(w1).getFullYear(), ticks = [];
    var room = card.querySelector('.swim-trend__chart').clientWidth * 0.92;
    var ystep = isPhone() || !room ? Math.max(1, Math.ceil((y1 - y0) / 6)) : Math.max(1, Math.ceil((y1 - y0 + 1) * 30 / room));
    var everyYear = !isPhone() && ystep === 1;
    card.querySelector('[data-trend-axis]').classList.toggle('is-every-year', everyYear);
    for (var yr = y0; yr <= y1; yr += ystep) ticks.push(yr);
    // The last year too, unless it would crowd the tick before it
    if (ticks[ticks.length - 1] !== y1) {
      if (y1 - ticks[ticks.length - 1] < ystep / 2 && ticks.length > 1) ticks.pop();
      ticks.push(y1);
    }
    // A year that starts before the view is pinned to its left edge; dropped
    // if that crowds the next year's label
    var tickAt = ticks.map(function (yr) { return xAt(Math.max(w0, new Date(yr, 0, 1).getTime())); });
    card.querySelector('[data-trend-axis]').innerHTML = ticks.map(function (yr, i) {
      if (i === 0 && ticks.length > 1 && tickAt[1] - tickAt[0] < (everyYear ? 24 / room * 92 : 8)) return '';
      return '<span style="left: ' + tickAt[i].toFixed(1) + '%">' + yr + '</span>';
    }).join('');
    renderZoom(card, canZoom, zoomed, full, span, w0, w1);
    var synth = [];
    var seasons = ranks.filter(function (p) { return !p.edge; });
    seasons.forEach(function (p) { if (p.synthetic) synth.push(p.season); });
    var seasonLabel = function (yr) { return (yr - 1) + '–' + String(yr).slice(2); };
    setWithSynth('trendNote', 'Your ' + ev + ' races over time, as pace per 100 (slower is higher). Each dot is a race' +
      (labels ? ', labelled with its time' : ', with its time on hover') + '; the solid ▲ marks your best.' +
      (ranks.length ? ' The grey lines are your age group\'s rankings each season: the fastest swim, 10th place, the median and the slowest, from USMS event rankings.' : ''),
      synth.length ? (synth.length === 1 ? 'The ' + seasonLabel(synth[0]) + ' season is' : seasonLabel(synth[0]) + ' to ' + seasonLabel(synth[synth.length - 1]) + ' are') +
        ' synthetic data (modeled, not real).' : '');
    svg.setAttribute('aria-label', ev + ': ' + races.length + (races.length === 1 ? ' race' : ' races') + ', best ' + race(best) +
      ', from ' + race(races[0].secs) + ' in ' + races[0].date.slice(0, 4) + ' to ' + race(lastRace.secs) + ' in ' + lastRace.date.slice(0, 4) +
      (seasons.length ? '. ' + seasons.map(function (p) {
        return seasonLabel(p.season) + ' ' + p.group + ': fastest ' + clock(p.top) + ', 10th place ' + clock(p.ten) + ', median ' + clock(p.mid) + ', slowest ' + clock(p.low);
      }).join('; ') : ''));
  }

  // The Add a Race form
  function renderNewRace() {
    var t = state.newRace, list = eventsFor(t.course, t.stroke);
    var modal = document.getElementById('swimDeckRace');
    if (!modal) return; // Add a Race is retired for now (Editors.njk)
    fitDistance(t, list);
    renderEventOptions(modal.querySelector('[data-st-race-options]'), list, t.course + ' ' + t.stroke);
    var sel = modal.querySelector('[data-race-input="distance"]');
    if (sel.value !== t.distance) sel.value = t.distance;
    set('raceDistance', t.distance);
  }

  function addRace() {
    var t = state.newRace, modal = document.getElementById('swimDeckRace');
    var field = modal.querySelector('[data-time-field]');
    if (!validEntry(t.time)) {
      markTimeField(field, false);
      set('raceHint', t.time === '' ? 'Enter your time.' : 'Seconds must be under 60.');
      field.querySelector('[data-time-part]').focus();
      return;
    }
    var date = modal.querySelector('[data-race-input="date"]');
    if (!t.date || t.date > today()) {
      date.setAttribute('aria-invalid', 'true');
      set('raceHint', t.date ? 'The race date can’t be in the future.' : 'Enter the race date.');
      date.focus();
      return;
    }
    var id = state.races.reduce(function (max, r) { return Math.max(max, r.id); }, 0) + 1;
    state.races.push({ id: id, course: t.course, distance: t.distance, stroke: t.stroke, time: t.time, date: t.date, age: ageOn(t.date) });
    saveRaces();
    close(modal);
    render();
  }

  // Each time the form opens it starts from Your Event, with no time
  function resetNewRace() {
    state.newRace = { course: state.course, distance: state.distance, stroke: state.stroke, time: '', date: today() };
    var field = document.querySelector('#swimDeckRace [data-time-field]');
    fillTimeField(field, '');
    markTimeField(field, true);
    var date = document.getElementById('sd-race-date');
    date.value = state.newRace.date;
    date.max = today();
    date.removeAttribute('aria-invalid');
    set('raceHint', '');
  }

  // ---------- Time Conversions ----------

  // Convert a Time's entry, converted to each course (Course Conversion) and
  // to other age groups at your age (Age Group Conversion)
  // A result with no time to work from yet
  var EMPTY = '- -';

  function renderConversions(age) {
    var c = state.conv, list = eventsFor(c.course, c.stroke);
    fitDistance(c, list);
    // The section's controls, and the Time Conversions modal's (Editors.njk)
    document.querySelectorAll('[data-st-conv-options]').forEach(function (sel) {
      renderEventOptions(sel, list, c.course + ' ' + c.stroke);
    });
    document.querySelectorAll('[data-conv-input="distance"]').forEach(function (sel) {
      if (sel.value !== c.distance) sel.value = c.distance;
    });
    set('convDistance', c.distance);

    var d = Number(c.distance);
    // The time or pace that wasn't changed last, from the one that was
    var byPace = c.source === 'pace';
    var typedValue = byPace ? c.pace : c.time;
    var typed = typedValue !== '', ok = !typed || validEntry(typedValue);
    var secs, pace;
    if (byPace) {
      pace = typed && ok ? parse(c.pace) : NaN;
      secs = pace * d / 100;
      c.time = isFinite(secs) ? race(secs) : '';
    } else {
      secs = typed && ok ? parse(c.time) : NaN;
      pace = secs / d * 100;
      // The pace field has no hundredths: to the nearest second
      c.pace = isFinite(pace) ? race(Math.round(pace)) : '';
    }
    // Just after a guest confirms Swimmer Info, with nothing typed yet, both
    // fields are outlined in red to show where to go next, until something's
    // typed in either
    if (typed) state.convNeedsTime = false;
    var waiting = !!state.convNeedsTime;
    document.querySelectorAll('[data-time-conv="time"]').forEach(function (f) { markTimeField(f, (byPace || ok) && !waiting); });
    document.querySelectorAll('[data-time-conv="pace"]').forEach(function (f) { markTimeField(f, (!byPace || ok) && !waiting); });
    // Only an error here; an empty field's prompt is its red outline
    set('convHint', !ok ? (byPace ? 'Pace' : 'Time') + ': seconds must be under 60.' : '');

    // Course Conversion: a time as the matching event's time in each course;
    // a pace as the pace per 100 in each course
    var name = c.distance + ' ' + c.stroke;
    set('courseConvSubtitle', byPace ? 'Pace per 100 | ' + c.course + (isFinite(pace) ? ' | ' + clock(pace) : '')
      : name + ' | ' + c.course + (isFinite(secs) ? ' | ' + race(secs) : ''));
    Object.keys(COURSES).forEach(function (k) {
      if (byPace) {
        set('courseConv' + k, isFinite(pace) ? clock(pace / COURSES[c.course].factor * COURSES[k].factor) : EMPTY);
        set('courseConvEvent' + k, '/100 ' + COURSES[k].unit);
        return;
      }
      var to = convertRace(c, k);
      set('courseConv' + k, isFinite(secs) && to.d ? race(to.secs) : EMPTY);
      set('courseConvEvent' + k, !to.d ? 'No ' + name + ' in ' + k
        : to.d !== Number(c.distance) ? to.d + ' ' + c.stroke : '');
    });

    set('ageSubtitle', name + ' | ' + c.course + (isFinite(secs) ? ' | ' + race(secs) : ''));
    // No time yet: a prompt over the empty rows; for a guest (the header's
    // Age Group and Competition Category showing), to set those first
    var prompt = root.querySelector('[data-st-age-prompt]');
    // until both are picked (a logged-in swimmer missing either has the same fields)
    var guest = (!root.querySelector('[data-st-age-group-field]').hidden || !root.querySelector('[data-st-sex-field]').hidden) &&
      !(state.ageChosen && state.sexChosen);
    prompt.hidden = isFinite(secs);
    // A guest's: a button opening Swimmer Info (swimDeckWho)
    if (guest) {
      if (!prompt.querySelector('[data-modal-target]')) {
        prompt.innerHTML = '<button type="button" class="btn btn-lg btn-primary swim-ages__set" data-modal-target="#swimDeckWho"' +
          ' aria-label="Start here: enter your age group and competition category">Start Here</button>';
      }
    } else prompt.textContent = 'Enter a time or a pace above.';
    renderAges(age, secs);
    // Centred on the middle row (the 55–59 of seven), not the list's middle
    var rows = root.querySelectorAll('[data-st-age-rows] > li'), mid = rows[Math.floor(rows.length / 2)];
    prompt.style.top = mid ? (mid.offsetTop + mid.offsetHeight / 2) + 'px' : '';
  }

  // ---------- Placing your races, and Age Group Rank ----------

  // Your races in Your Event, each in its own season's ranking for the age
  // group you were in that season (as Race History's lines): Rank and
  // Tier's (renderTier). Age Group Rank places your goal (renderRank).

  // The season a date falls in: June 1 to May 31, named by its end year
  function seasonOf(iso) {
    var y = Number(iso.slice(0, 4));
    return iso.slice(5) <= '05-31' ? y : y + 1;
  }

  // A race placed in its season's ranking: { race, season, rank, place
  // (null past the end of a truncated list), official (the published
  // place, when the list has you at this time) }. null when there's no
  // ranking, or it isn't in yet.
  function racePlacing(r) {
    var season = seasonOf(r.date), age = ageOn(season + '-05-31');
    var g = groupOf(age != null ? age : r.age);
    var rank = g && groupRank(state.course, state.stroke, r.d, g, season);
    if (!rank) return null;
    var user = USERS[SWIMMER] || {}, official = null;
    var me = user.lastName && user.firstName ? (user.lastName + ', ' + user.firstName).toLowerCase() : '';
    if (me && !rank.converted && !rank.synthetic && rank.names) {
      rank.names.forEach(function (name, i) {
        if (official == null && name.toLowerCase().indexOf(me) === 0 && Math.abs(rank.times[i] - r.secs) < 0.005) official = rank.places[i];
      });
    }
    return { race: r, season: season, rank: rank, group: g, official: official, place: official || placeOf(r.secs, rank) };
  }

  // Share of the field slower than a placing, 0 to 1
  function beatsOf(p) {
    return (p.rank.n - p.place) / p.rank.n;
  }
  // "top 4%"
  function topShare(p) {
    return 'top ' + Math.max(1, Math.ceil(p.place / p.rank.n * 100)) + '%';
  }

  // Your races in Your Event, oldest first
  function eventRaces() {
    var d = Number(state.distance);
    return predRaces().filter(function (r) {
      return r.date && r.course === state.course && r.stroke === state.stroke && r.d === d;
    }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  }

  // Age Group Rank, from your goal (since 2026-10-28; it placed your races
  // before, as Rank and Tier now does): where Your Event's goal (t: the one
  // you set, else the suggested goal, or the event's time; kind names it)
  // would place in this season's ranking for your age group, against where
  // your last race would place in it
  function renderRank(t, kind) {
    var ev = state.distance + ' ' + state.stroke + ' | ' + state.course;
    var rank = groupRank(state.course, state.stroke, Number(state.distance), ageGroup());
    var empty = !swimmerGender() ? noRankText()
      : !rank && pending() ? 'Loading USMS rankings…'
      : !rank ? noRankText()
      : !isFinite(t) ? 'Set a goal to see where it would place in your age group.' : '';
    set('rankSubtitle', ev + (isFinite(t) ? ' · ' + kind + ' ' + race(t) : ''));
    set('rankEmpty', empty);
    root.querySelector('[data-st="rankEmpty"]').hidden = !empty;
    root.querySelector('[data-st-rank]').hidden = !!empty;
    root.querySelector('[data-st="rankNote"]').hidden = !!empty;
    if (empty) return;

    var place = placeOf(t, rank), at = { rank: rank, place: place || rank.n };
    set('rankPlace', place ? '#' + place : '> #' + rank.times.length);
    set('rankOf', ' of ' + rank.n.toLocaleString());
    set('rankBeats', String(Math.min(99, Math.round(beatsOf(at) * 100))));
    root.querySelector('[data-st-rank-marker]').style.left = (beatsOf(at) * 100).toFixed(1) + '%';
    set('rankLastSeason', (rank.seasonLabel || rank.season) + ', ' + ageGroup().label);
    // Your last race in the same ranking, for comparison
    var races = eventRaces(), last = races[races.length - 1];
    var was = last ? placeOf(last.secs, rank) : null;
    root.querySelector('[data-rank-last]').hidden = !last;
    set('rankLast', last ? (was ? ordinal(was) : 'outside the ' + rank.times.length + ' listed') + ' (' + race(last.secs) + ')' : '');
    var moved = was && place && was > place ? ' That\'s up ' + (was - place).toLocaleString() + (was - place === 1 ? ' place' : ' places') + ' from your last race.' : '';
    setWithSynth('rankNote', 'Where your ' + kind + ' would place in this season\'s USMS ranking for ' + ageGroup().label +
      (rank.converted ? ', converted from SCY' : '') + '.' + moved, rank.synthetic && '(synthetic data)');
  }

  // Your best placing each season, as the share of the field you beat
  // (higher is better), with the best season marked
  function renderRankSeasons(bests, best) {
    var box = root.querySelector('[data-rank-seasons]');
    box.hidden = bests.length < 2;
    if (box.hidden) return;
    var W = 300, H = 96, L = 34, R = 10, T = 8, B = 20;
    var s0 = bests[0].season, s1 = bests[bests.length - 1].season;
    var x = function (p) { return L + (s1 === s0 ? 0 : (p.season - s0) / (s1 - s0)) * (W - L - R); };
    var y = function (v) { return T + (1 - v) * (H - T - B); };
    var grid = [[0.5, 'Median'], [0.9, 'Top 10%']].map(function (g) {
      return '<line class="swim-rank__seasons-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(g[0]) + '" y2="' + y(g[0]) + '"/>' +
        '<text class="swim-rank__seasons-label" x="' + (L - 4) + '" y="' + (y(g[0]) + 3) + '" text-anchor="end">' + (g[0] * 100) + '%</text>';
    }).join('');
    var pts = bests.map(function (p) { return x(p).toFixed(1) + ',' + y(beatsOf(p)).toFixed(1); }).join(' ');
    var svg = box.querySelector('svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.innerHTML = grid + '<polyline class="swim-rank__seasons-line" points="' + pts + '"/>' +
      bests.map(function (p) {
        return '<circle class="swim-rank__seasons-dot' + (p === best ? ' is-best' : '') + (p.rank.synthetic ? ' is-synthetic' : '') +
          '" cx="' + x(p).toFixed(1) + '" cy="' + y(beatsOf(p)).toFixed(1) + '" r="' + (p === best ? 5 : 3.5) + '"/>';
      }).join('') +
      '<text class="swim-rank__seasons-label" x="' + L + '" y="' + (H - 4) + '">' + s0 + '</text>' +
      '<text class="swim-rank__seasons-label" x="' + (W - R) + '" y="' + (H - 4) + '" text-anchor="end">' + s1 + '</text>';
    svg.setAttribute('aria-label', 'Your best placing each season: ' + bests.map(function (p) {
      return (p.rank.seasonLabel || p.season) + ' ' + topShare(p);
    }).join(', '));
  }

  // Distance options for a select, rebuilt only when its course or stroke
  // changes
  function renderEventOptions(sel, list, key) {
    if (sel.getAttribute('data-key') === key) return;
    sel.setAttribute('data-key', key);
    sel.innerHTML = list.map(function (d) {
      return '<option value="' + d + '">' + d + '</option>';
    }).join('');
  }

  // ---------- Training Metrics ----------

  // ---------- Add to Log ----------

  // Your workout log: your Fitness Log (FLOG), through the same client the
  // FLOG pages use (src/js/flog/flog-api.js, our FLOG API; since
  // 2026-11-08, before that this browser's swimTools.log.<persona>). Shown
  // only to you, used only for your own training (Training Metrics), never
  // mixed with race results. loadLog() reads the last LOG_DAYS days once;
  // swims are kept here in this script's own terms (date, course,
  // distance in the course's unit, time, stroke, effort).
  var LOG_DAYS = 105; // Training Summary's 12-week timeline and its 3-week average
  var flogLog = [];

  // A FLOG entry in this script's terms. Open water and Other count as SCY
  // yards; the time is FLOG's whole minutes.
  function fromFlog(e) {
    var meters = e.RawDistanceCourse === 'SCM' || e.RawDistanceCourse === 'LCM';
    return {
      date: e.Date,
      course: meters || e.RawDistanceCourse === 'SCY' ? e.RawDistanceCourse : 'SCY',
      distance: Math.round(meters ? e.DistanceYards * 0.9144 : e.DistanceYards),
      time: race(e.DurationMinutes * 60),
      stroke: e.Stroke || '',
      effort: e.Intensity || null
    };
  }

  function loadLog() {
    var user = USERS[SWIMMER] || {};
    if (!TRAINING_PAGE || !window.FlogApi || !user.loggedIn || !user.membershipTier) return;
    var from = new Date();
    from.setDate(from.getDate() - LOG_DAYS);
    window.FlogApi.use(SWIMMER);
    window.FlogApi.getEntries({ from: from.getFullYear() + '-' + ('0' + (from.getMonth() + 1)).slice(-2) + '-' + ('0' + from.getDate()).slice(-2), to: today() }).then(function (entries) {
      // Swims only: FLOG also logs other workouts (ActivityType, since
      // 2026-11-18; 1 is Swimming, and an entry without one is a swim)
      flogLog = entries.filter(function (e) { return (e.ActivityType || 1) === 1; }).map(fromFlog);
      // Target Swim Pace shows its pace in the course you mostly swim (FLOG's
      // UserDefaultCourse preference)
      if (window.FlogApi.getPreferences) window.FlogApi.getPreferences().then(function (prefs) { crossPrefs = prefs; renderCrossTraining(); }, function () {});
      // Cross-training reads every activity: runs, rides and swims
      crossEntries = entries;
      render();
    }, function () {
      set('logStatus', 'We couldn’t load your Fitness Log, so Training Metrics can’t show your swims right now.');
    });
  }

  // Each time the form opens it starts empty, dated today, in Your Event's
  // course
  // From Pace and calories' Add to Log (from: 'metrics', since 2026-10-28)
  // it starts with that swim: its distance, course, time, stroke and
  // intensity
  function prepareLog(from) {
    var m = state.metrics, own = from === 'metrics';
    state.newLog = own ? { date: today(), distance: m.distance, course: m.course, time: validEntry(m.time) ? m.time : '', stroke: m.stroke, effort: m.effort } :
      { date: today(), distance: '', course: state.course, time: '', stroke: '', effort: '' };
    var modal = document.getElementById('swimDeckLog');
    var date = document.getElementById('sd-log-date');
    date.value = state.newLog.date;
    date.max = today();
    date.removeAttribute('aria-invalid');
    document.getElementById('sd-log-distance').value = state.newLog.distance;
    document.getElementById('sd-log-distance').removeAttribute('aria-invalid');
    var field = modal.querySelector('[data-time-field]');
    fillTimeField(field, state.newLog.time);
    markTimeField(field, true);
    set('logHint', '');
  }

  // The form's course, unit, effort pill and stroke follow its swim
  function renderLogForm() {
    var t = state.newLog, modal = document.getElementById('swimDeckLog');
    set('logUnit', COURSES[t.course].unit === 'yd' ? '(yards)' : '(meters)');
    renderFelt(modal.querySelector('[data-effort-for="log"]'));
  }

  function saveLog() {
    var t = state.newLog, modal = document.getElementById('swimDeckLog');
    var date = document.getElementById('sd-log-date'), dist = document.getElementById('sd-log-distance');
    var field = modal.querySelector('[data-time-field]');
    var d = Number(t.distance);
    if (!t.date || t.date > today()) {
      date.setAttribute('aria-invalid', 'true');
      set('logHint', t.date ? 'The date can’t be in the future.' : 'Enter the date of the swim.');
      date.focus();
      return;
    }
    if (!(d > 0)) {
      dist.setAttribute('aria-invalid', 'true');
      set('logHint', 'Enter the distance you swam.');
      dist.focus();
      return;
    }
    if (!validEntry(t.time)) {
      markTimeField(field, false);
      set('logHint', t.time === '' ? 'Enter how long it took.' : 'Seconds must be under 60.');
      field.querySelector('[data-time-part]').focus();
      return;
    }
    var secs = parse(t.time), unit = COURSES[t.course].unit;
    // In the Fitness Log's own terms (docs/api/flog.openapi.yaml): it keeps
    // whole minutes
    var entry = {
      Date: t.date, RawDistance: d, RawDistanceUnit: unit === 'yd' ? 'Y' : 'M', RawDistanceCourse: t.course,
      DurationMinutes: Math.max(1, Math.round(secs / 60)), Details: ''
    };
    if (t.effort) entry.Intensity = Number(t.effort);
    if (t.stroke) entry.Stroke = t.stroke;
    set('logHint', 'Saving…');
    window.FlogApi.use(SWIMMER);
    window.FlogApi.saveEntry(entry).then(function (saved) {
      flogLog.push(fromFlog(saved));
      close(modal);
      set('logHint', '');
      set('logStatus', 'Added to your Fitness Log: ' + d.toLocaleString('en-US') + ' ' + unit + (t.stroke ? ' ' + lowerStroke(t.stroke) : '') +
        ' in ' + race(secs) + ', ' + formatDate(saved.Date) + '.');
      render(); // Training Metrics' training status
    }, function (err) {
      set('logHint', (err && err.problems && err.problems[0] && err.problems[0].message) || 'We couldn’t save your swim. Try again.');
    });
  }

  // The tiles, all from the one swim (Your Swim): calories (which use the
  // stroke too), pace, and that pace in each course
  // ---------- Training Effect ----------

  // Training Effect: what a swim does for your fitness, 0.0 to 5.0, from
  // the training-stress model swim coaches use (swim TSS), then judged
  // against your own recent training. Sample math, not a published formula.
  //   intensity  your threshold pace / the swim's pace, both freestyle terms
  //              (STROKE_PACE turns another stroke's pace into free's)
  //   load       intensity cubed × hours × 100 × the stroke's cost
  //              (STROKE_LOAD): an hour at threshold pace is 100
  //   effect     5 × (1 − e^(−0.7 × load / typical)): typical is your
  //              average logged swim over the last 6 weeks (Add to Log),
  //              or TE_BASE without any, about an hour of moderate swimming;
  //              a typical swim is about 2.5, Steady. From 4.5 it's
  //              Peak effort, with a caution about overdoing it.
  var STROKE_PACE = { '': 1, Free: 1, Back: 1.1, Breast: 1.22, Fly: 1.12, IM: 1.12 };
  var STROKE_LOAD = { '': 1, Free: 1, Back: 0.95, Breast: 1.05, Fly: 1.15, IM: 1.05 };
  var TE_BASE = 55;
  var TE_DAYS = 42;
  var TE_RATE = 0.7;
  var TE_PEAK = 4.5;
  // Effort words, like the Effort slider's RPE scale (Easy ... Max)
  var TE_WORDS = [[0, 'Easy'], [1, 'Light'], [2, 'Steady'], [3, 'Solid'], [4, 'Hard push'], [TE_PEAK, 'Peak effort']];

  // Your threshold pace per 100 in a course: freestyle at the pace you could
  // hold for about 30 minutes, the 1650 yd / 1500 m. From your nearest real
  // free race in your age group (in this course, or another converted),
  // scaled to that distance by Riegel's 1.06; else the nearest age-adjusted
  // older swim; else a projection; else the age group's median.
  function thresholdPace(course) {
    var list = eventsFor(course, 'Free'), d = list[list.length - 1];
    var rows = predictions(list, course, 'Free');
    var nearest = function (ok) {
      var have = rows.filter(ok);
      return have.length ? have.reduce(function (b, r) {
        return Math.abs(Math.log(r.d / d)) < Math.abs(Math.log(b.d / d)) ? r : b;
      }) : null;
    };
    var real = nearest(function (r) { return isFinite(r.you) || (r.converted && isFinite(r.proj)); }) ||
      nearest(function (r) { return r.adjusted && isFinite(r.proj); });
    if (real) {
      var from = isFinite(real.you) ? 'your ' + real.d + ' free' : real.converted ? real.projFrom + ' free' : 'your age-adjusted ' + real.d + ' free';
      return { pace: real.est * Math.pow(d / real.d, 1.06) / d * 100, from: from };
    }
    var at = rows.filter(function (r) { return r.d === d; })[0];
    if (at && isFinite(at.proj)) return { pace: at.proj / d * 100, from: 'your projected ' + d + ' free' };
    if (at && isFinite(at.mid)) return { pace: at.mid / d * 100, from: 'the ' + ageGroup().label + ' median ' + d + ' free' };
    return { pace: NaN, from: '' };
  }

  // A swim's intensity and load against a threshold pace
  function swimLoad(d, secs, stroke, threshold) {
    var intensity = threshold / (secs / d * 100 / (STROKE_PACE[stroke || ''] || 1));
    return { intensity: intensity, load: Math.pow(intensity, 3) * secs / 3600 * 100 * (STROKE_LOAD[stroke || ''] || 1) };
  }

  // Your typical logged swim's load over the last TE_DAYS days
  // Your logged swims, from your Fitness Log (every member persona has a
  // made-up sample log there: scripts/flog-seed.js; Jay Place's built-in
  // sample workouts went 2026-11-08)
  function loggedSwims() {
    return flogLog;
  }

  function typicalLoad() {
    var log = loggedSwims();
    var now = new Date(), from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - TE_DAYS);
    var since = from.getFullYear() + '-' + ('0' + (from.getMonth() + 1)).slice(-2) + '-' + ('0' + from.getDate()).slice(-2);
    var thresholds = {};
    var loads = log.filter(function (e) { return e.date > since && e.date <= today(); }).map(function (e) {
      if (!thresholds[e.course]) thresholds[e.course] = thresholdPace(e.course).pace;
      return swimLoad(Number(e.distance), parse(e.time), e.stroke, thresholds[e.course]).load;
    }).filter(isFinite);
    return loads.length ? { load: loads.reduce(function (a, b) { return a + b; }, 0) / loads.length, swims: loads.length } : { load: TE_BASE, swims: 0 };
  }

  // ---------- Training Summary (Training Metrics) ----------

  // Your training status from your log: the last 7 days' yards against
  // your weekly average over the last 6 weeks (TE_DAYS), averaged over the
  // weeks you've been logging when that's fewer. Meters count as yards
  // (× 1.0936). Sample math, not a published formula.
  //   ratio ≥ 1.5   Overreaching, with a caution
  //         ≥ 1.15  Building
  //         ≥ 0.8   Maintaining
  //         > 0     Recovering (a lighter week)
  //         0       Detraining (nothing in the last 7 days)
  // Nothing logged in 6 weeks: no status, a line saying so instead.
  var STATUS_WEEKS = TE_DAYS / 7;
  var STATUS_BANDS = [[1.5, 'Overreaching'], [1.15, 'Building'], [0.8, 'Maintaining'], [0.0001, 'Recovering'], [0, 'Detraining']];

  // Its timeline: weekly yards for the last 12 weeks (TREND_WEEKS), 6 at a
  // time (TREND_SHOWN), stepped back and forward a week at a time with the
  // arrows either side (trendOffset: how many weeks back the newest shown
  // is). The line across the bars is a 3-week rolling average (TREND_ROLL:
  // the week and the 2 before it, so it reads 2 weeks further back), over
  // only the weeks since you started logging. One scale for all 12 weeks,
  // so the bars keep their heights as they step.
  var TREND_WEEKS = 12, TREND_SHOWN = 6, TREND_ROLL = 3;
  var trendOffset = 0;
  function renderStatus() {
    var card = root.querySelector('[data-status-card]');
    var now = new Date(today() + 'T00:00:00');
    var daysAgo = function (iso) { return Math.round((now - new Date(iso + 'T00:00:00')) / 86400000); };
    var history = (TREND_WEEKS + TREND_ROLL - 1) * 7;
    var all = loggedSwims().map(function (e) {
      var d = Number(e.distance);
      return { ago: daysAgo(e.date), yards: e.course === 'SCY' ? d : d * 1.0936 };
    }).filter(function (e) { return e.ago >= 0 && e.ago < history && isFinite(e.yards) && e.yards > 0; });
    var swims = all.filter(function (e) { return e.ago < TE_DAYS; });
    // Nothing logged in 6 weeks: a line saying so in place of the figures
    // and chart
    card.classList.toggle('is-empty', !swims.length);
    if (!swims.length) return;

    // Weekly yards, rolling 7-day weeks back from today (0: the last 7 days)
    // and how many swims each
    var weeks = [], counts = [];
    for (var w = 0; w < TREND_WEEKS + TREND_ROLL - 1; w++) { weeks.push(0); counts.push(0); }
    all.forEach(function (e) { weeks[Math.floor(e.ago / 7)] += e.yards; counts[Math.floor(e.ago / 7)]++; });
    // How many weeks back your logging reaches (within the history read)
    var since = Math.floor(Math.max.apply(null, all.map(function (e) { return e.ago; })) / 7) + 1;

    // The status: the last 7 days against the last 6 weeks
    var logging = Math.min(STATUS_WEEKS, since);
    var avg = weeks.slice(0, STATUS_WEEKS).reduce(function (a, b) { return a + b; }, 0) / logging;
    var ratio = weeks[0] / avg;
    var word = STATUS_BANDS.filter(function (b) { return ratio >= b[0]; })[0][1];
    var last = Math.min.apply(null, swims.map(function (e) { return e.ago; }));
    var yd = function (n) { return Math.round(n).toLocaleString('en-US'); };

    set('statusTitle', word);
    set('statusText', {
      Overreaching: 'About ' + ratio.toFixed(1) + ' times your usual week. Take an easy day or two, and build toward weeks like this gradually.',
      Building: 'You\'re swimming more than your usual week. Keep the increase gradual.',
      Maintaining: 'Right around your usual week. Steady training holds your fitness.',
      Recovering: 'A lighter week than usual: good for recovery, or before a meet.',
      Detraining: 'No swims in the last 7 days (your last was ' + last + ' days ago). Fitness starts to slip after a week or two off.'
    }[word]);

    // The last 7 days, a day each (0: today), and how many swims each
    var days = [0, 0, 0, 0, 0, 0, 0], dayCounts = [0, 0, 0, 0, 0, 0, 0];
    all.forEach(function (e) { if (e.ago < 7) { days[e.ago] += e.yards; dayCounts[e.ago]++; } });

    var byWeek = renderTimeline(weeks, counts, since, yd);
    renderDays(days, yd);
    // The figures line and the chart, for the view chosen
    var inDays = statusView === 'days';
    var swimCount = inDays ? dayCounts.reduce(function (a, b) { return a + b; }, 0) : byWeek.swims;
    // "Last 6 weeks" / "Last 7 days" with the number as big and bold as the
    // figures beside it; a stepped-back week's dates as they are
    var range = inDays ? 'Last 7 days' : byWeek.range;
    root.querySelector('[data-st="statusRange"]').innerHTML = range.replace(/^Last (\d+)/, 'Last <span class="swim-status__figure">$1</span>');
    set('statusAvg', yd(inDays ? weeks[0] : byWeek.avg));
    set('statusAvgUnit', inDays ? ' yd' : ' y/avg');
    set('statusSwims', String(swimCount));
    set('statusSwimsUnit', swimCount === 1 ? ' swim' : ' swims');
    card.querySelectorAll('[data-status-view]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-status-view') === statusView));
    });
    card.querySelectorAll('[data-status-chart], [data-status-key]').forEach(function (el) {
      el.hidden = (el.getAttribute('data-status-chart') || el.getAttribute('data-status-key')) !== statusView;
    });
    // The arrows step weeks; in Days there's nothing to step
    if (inDays) card.querySelectorAll('[data-weeks-step]').forEach(function (btn) { btn.disabled = true; });
  }

  // Training Summary's Weeks / Days toggle
  var statusView = 'weeks';
  root.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-status-view]');
    if (!btn) return;
    statusView = btn.getAttribute('data-status-view');
    renderStatus();
  });

  // Days: the last 7 days, oldest on the left, each a light grey column
  // filled blue to its yards on one scale (the week's biggest day fills it),
  // today darker; a day off is the grey column alone
  function renderDays(days, yd) {
    var box = root.querySelector('[data-status-days]');
    var dates = root.querySelector('[data-status-day-dates]');
    var max = Math.max.apply(null, days) || 1;
    var now = new Date(today() + 'T00:00:00');
    var date = function (back) { return new Date(now.getFullYear(), now.getMonth(), now.getDate() - back); };
    var order = [6, 5, 4, 3, 2, 1, 0];
    if (box.children.length !== 7) {
      box.innerHTML = order.map(function () {
        return '<span class="swim-days__col"><span class="swim-days__bar"></span></span>';
      }).join('');
      dates.innerHTML = order.map(function () { return '<span></span>'; }).join('');
    }
    order.forEach(function (d, i) {
      var col = box.children[i], bar = col.firstChild;
      bar.style.height = days[d] ? Math.max(4, days[d] / max * 100).toFixed(1) + '%' : '0';
      bar.classList.toggle('is-now', d === 0);
      var when = date(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
      col.title = when + ': ' + (days[d] ? yd(days[d]) + ' yd' : 'no swim');
      dates.children[i].textContent = d === 0 ? 'Today' : date(d).toLocaleDateString('en-US', { weekday: 'short' });
    });
    box.setAttribute('aria-label', 'Yards per day, the last 7 days, oldest first: ' + order.map(function (d) {
      return date(d).toLocaleDateString('en-US', { weekday: 'short' }) + ' ' + (days[d] ? yd(days[d]) : 'no swim');
    }).join(', ') + '.');
  }

  // The timeline's 6 weeks (see TREND_WEEKS)
  // How far the 3-week average runs on past the outer bars, in slots
  var TREND_RUN = 0.15;

  // All 12 weeks sit side by side on a strip twice the chart's width (bars,
  // the line and the dates each on their own copy); stepping slides the
  // strips a slot, so the weeks scroll rather than redraw.
  function renderTimeline(weeks, counts, since, yd) {
    var rolling = [];
    for (var i = 0; i < TREND_WEEKS; i++) {
      var span = weeks.slice(i, Math.min(i + TREND_ROLL, since));
      rolling.push(i < since ? span.reduce(function (a, b) { return a + b; }, 0) / span.length : null);
    }
    // Back no further than your logging reaches
    var maxOffset = Math.max(0, Math.min(TREND_WEEKS, since) - TREND_SHOWN);
    trendOffset = Math.min(trendOffset, maxOffset);
    var max = Math.max.apply(null, weeks.slice(0, TREND_WEEKS).concat(rolling.filter(isFinite))) || 1;
    var now = new Date(today() + 'T00:00:00');
    var day = function (back) {
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    };

    // The strip's weeks, oldest on the left: slot j is week TREND_WEEKS-1-j
    var all = [];
    for (var k = TREND_WEEKS - 1; k >= 0; k--) all.push(k);
    var box = root.querySelector('[data-status-weeks]');
    var dates = root.querySelector('[data-status-dates]');
    var strip = function (inner) {
      return '<div class="swim-weeks__strip" style="--n: ' + TREND_WEEKS + '">' + inner + '</div>';
    };
    // The line twice: grey over the whole strip, behind the bars, and a
    // white copy inside each bar, clipped to it (the bar's overflow), so
    // it's white where it crosses a bar and grey elsewhere
    var line = function (cls, attr) {
      return '<svg class="swim-weeks__line' + cls + '"' + (attr || '') + ' viewBox="0 0 ' + TREND_WEEKS + ' 100" preserveAspectRatio="none" aria-hidden="true"><polyline/></svg>';
    };
    // Built once, then updated, so the strips slide as they step
    if (!box.querySelector('.swim-weeks__strip')) {
      box.innerHTML =
        '<div class="swim-weeks__run">' + strip(line('')) + '</div>' +
        '<div class="swim-weeks__window">' + strip(all.map(function (w, j) {
          return '<span class="swim-weeks__slot"><span class="swim-weeks__bar">' + line(' swim-weeks__line--on-bar', ' style="--j: ' + j + '"') + '</span></span>';
        }).join('')) + '</div>';
      dates.innerHTML = strip(all.map(function () { return '<span></span>'; }).join(''));
    }
    var slots = box.querySelectorAll('.swim-weeks__slot');
    var labels = dates.querySelectorAll('.swim-weeks__strip > span');
    var points = [];
    all.forEach(function (w, j) {
      var bar = slots[j].firstChild;
      bar.style.height = Math.max(4, weeks[w] / max * 100).toFixed(1) + '%';
      bar.classList.toggle('is-now', w === 0);
      slots[j].title = day(w * 7 + 6) + '–' + day(w * 7) + ': ' + yd(weeks[w]) + ' yd' +
        (rolling[w] !== null ? ' · 3-week average ' + yd(rolling[w]) + ' yd' : '');
      labels[j].textContent = day(w * 7 + 6);
      if (rolling[w] !== null) points.push([j + 0.5, (100 - rolling[w] / max * 100).toFixed(1)]);
    });
    // Run the line on flat past its first and last weeks: to the slot's
    // edge (half a slot) and TREND_RUN beyond, outside the bars
    if (points.length) {
      var first = points[0], last = points[points.length - 1];
      points.unshift([first[0] - 0.5 - TREND_RUN, first[1]]);
      points.push([last[0] + 0.5 + TREND_RUN, last[1]]);
    }
    var pts = points.map(function (p) { return p.join(','); }).join(' ');
    box.querySelectorAll('polyline').forEach(function (pl) { pl.setAttribute('points', pts); });

    // Slide the strips so weeks offset+5 down to offset show
    var shift = 'translateX(' + (-(TREND_WEEKS - TREND_SHOWN - trendOffset) / TREND_WEEKS * 100).toFixed(4) + '%)';
    root.querySelectorAll('.swim-timeline .swim-weeks__strip').forEach(function (el) { el.style.transform = shift; });

    var shown = all.slice(TREND_WEEKS - TREND_SHOWN - trendOffset, TREND_WEEKS - trendOffset);
    box.setAttribute('aria-label', 'Yards per week, ' + day(shown[0] * 7 + 6) + ' to ' + day(trendOffset * 7) + ', oldest first: ' +
      shown.map(function (w) { return yd(weeks[w]) + (rolling[w] !== null ? ' (3-week average ' + yd(rolling[w]) + ')' : ''); }).join(', ') + '.');
    // The figures line follows the weeks shown: their dates, weekly
    // average (over only the weeks since logging began) and swims
    var inView = shown.filter(function (w) { return w < since; });
    var sum = function (arr) { return inView.reduce(function (a, w) { return a + arr[w]; }, 0); };
    root.querySelector('[data-weeks-step="1"]').disabled = trendOffset >= maxOffset;
    root.querySelector('[data-weeks-step="-1"]').disabled = trendOffset <= 0;
    return {
      range: trendOffset ? day(shown[0] * 7 + 6) + ' – ' + day(trendOffset * 7) : 'Last 6 weeks',
      avg: inView.length ? sum(weeks) / inView.length : 0,
      swims: sum(counts)
    };
  }

  // The timeline's arrows: a week back (1) or forward (-1)
  root.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-weeks-step]');
    if (!btn || btn.disabled) return;
    trendOffset = Math.max(0, trendOffset + Number(btn.getAttribute('data-weeks-step')));
    renderStatus();
  });

  // Training Effect (Training Metrics, since 2026-10-25) scores your latest
  // logged swim, and needs a typical swim to judge it against: at least
  // TE_MIN_SWIMS logged in the last 6 weeks. Until then it's locked: a
  // faded sample reading behind how many more to log.
  var TE_MIN_SWIMS = 5;

  // Your latest logged swim with a distance and time, the last one entered
  // on its day
  function latestSwim() {
    return loggedSwims().filter(function (e) {
      return e.date <= today() && Number(e.distance) > 0 && isFinite(parse(e.time));
    }).reduce(function (latest, e) { return !latest || e.date >= latest.date ? e : latest; }, null);
  }

  function renderTraining() {
    var card = document.getElementById('training-effect');
    var lock = card.querySelector('[data-te-lock]');
    var typical = typicalLoad();
    var locked = typical.swims < TE_MIN_SWIMS;
    card.classList.toggle('is-locked', locked);
    lock.hidden = !locked;
    var e = latestSwim();
    set('teSwim', locked || !e ? '' : 'Your latest swim: ' + Number(e.distance).toLocaleString('en-US') +
      (e.course === 'SCY' ? ' yd' : ' m') + (e.stroke ? ' ' + lowerStroke(e.stroke) : '') + ', ' + formatDate(e.date) + '.');
    if (locked) {
      var left = TE_MIN_SWIMS - typical.swims;
      set('teLockTitle', 'Log ' + left + (left === 1 ? ' more swim' : ' more swims') + ' to unlock');
      set('teLockText', 'Training Effect scores each swim against your own typical training from the last 6 weeks.');
      lock.querySelector('[data-te-lock-dots]').innerHTML = new Array(TE_MIN_SWIMS + 1).join('.').split('').map(function (x, i) {
        return '<span class="' + (i < typical.swims ? 'is-done' : '') + '"></span>';
      }).join('') + '<em>' + typical.swims + ' of ' + TE_MIN_SWIMS + ' logged</em>';
      return;
    }
    var d = Number(e.distance), secs = parse(e.time);
    var threshold = thresholdPace(e.course);
    var swim = isFinite(threshold.pace) ? swimLoad(d, secs, e.stroke, threshold.pace) : null;
    var warn = card.querySelector('[data-te-warn]');
    warn.hidden = true;
    card.querySelector('[data-effort-felt]').hidden = !e.effort;
    set('effortFelt', e.effort || '');
    if (!swim) {
      set('teValue', '—');
      set('teWord', '');
      set('teSub', pending() ? 'Loading USMS rankings…' : noRankText());
      return;
    }
    var effect = Math.min(5, 5 * (1 - Math.exp(-TE_RATE * swim.load / typical.load)));
    var score = effect >= 4.95 ? 5 : Math.floor(effect * 10) / 10;
    var word = TE_WORDS.filter(function (w) { return score >= w[0]; }).pop()[1];
    set('teValue', score.toFixed(1));
    set('teWord', word);
    // Peak effort: about 3 times your typical load or more
    if (score >= TE_PEAK) {
      warn.hidden = false;
      set('teWarn', 'About ' + Math.round(swim.load / typical.load) + ' times your typical load: you may be overdoing it. ' +
        'Take an easy day or two after, and build toward swims like this gradually.');
    }
    set('teSub', 'Load ' + Math.round(swim.load) + ' against your typical ' + Math.round(typical.load) +
      ' (' + typical.swims + ' logged swims, last 6 weeks)' +
      ' · ' + Math.round(swim.intensity * 100) + '% of threshold pace, ' + clock(threshold.pace) + ' per 100 from ' + threshold.from);
  }

  // Calorie Burn's adjustment for an Effort rating: none at 5-6 (moderate,
  // what pace alone assumes), about 4% a step either side, so 1 burns about
  // 18% less and 10 about 18% more. Sample math, not a published formula.
  var FELT_STEP = 0.04;

  // Strokes spelled out, for Calorie Burn's note
  var STROKE_FULL = { Free: 'Freestyle', Back: 'Backstroke', Breast: 'Breaststroke', Fly: 'Butterfly', IM: 'Individual medley' };
  function effortFactor(effort) {
    return effort ? 1 + (Number(effort) - 5.5) * FELT_STEP : 1;
  }

  // Each rating's shade, light blue (very easy) to red (max)
  var FELT_SHADES = { 1: '#d6e9f6', 2: '#d6e9f6', 3: '#8cc0e3', 4: '#8cc0e3', 5: '#0068ad', 6: '#0068ad',
    7: '#ff7f00', 8: '#ff7f00', 9: '#cc2030', 10: '#cc2030' };

  // Effort ratings' words, as on the RPE scale athletes use
  var FELT_WORDS = { 1: 'Very easy', 2: 'Very easy', 3: 'Easy', 4: 'Easy', 5: 'Moderate', 6: 'Moderate',
    7: 'Hard', 8: 'Hard', 9: 'Very hard', 10: 'Max' };

  // Your own rating, each slider's and its word: Pace and calories'
  // (metrics) and Add to Log's (log; since 2026-10-28, a select before)
  var EFFORT_WORD = { metrics: 'effortWord', log: 'logEffortWord' };
  function effortOf(slider) {
    return slider.getAttribute('data-effort-for') === 'log' ? state.newLog : state.metrics;
  }
  function renderFelt(slider) {
    if (!slider) return;
    var value = effortOf(slider).effort;
    set(EFFORT_WORD[slider.getAttribute('data-effort-for')], value ? '· ' + FELT_WORDS[value] : '(optional)');
    renderSlider(slider, value);
  }

  // ---------- Cross-training (Training Tools, since 2026-12-08) ----------

  // Run pace and bike speed against swimming (CrossTraining.njk): one
  // suggested swim for each, a pace, a time and about how far (since
  // 2026-12-08; two cards, Same energy and Same heart rate, before). The
  // pace (crossSuggest), first that applies:
  //   - same effort (since 2026-12-08, TrainingPeaks' TSS method): the run's
  //     intensity is your run threshold pace / its pace (the ride's, its
  //     speed / your threshold speed, to rideSpeedExponent), and the swim
  //     at the same intensity is your swim threshold (thresholdPace,
  //     Training Effect's) / that intensity. Thresholds: a recent run race
  //     or your fastest logged run, and a typed or logged ride speed, each
  //     scaled to an hour by Riegel's exponent.
  //   - else energy: the run's or ride's METs as the freestyle pace with the
  //     same METs, only between the swim figures' two speeds; past them,
  //     "1:20/100 yd or faster".
  // Heart rate, when it applies, is blended in (heartWeight): a line
  // through your own logged swims' pace against heart rate, read at the
  // activity's average heart rate less swimHrOffset, only while its pace is
  // the log's own. The time: the swim with the same training load at the
  // matched intensity (run and ride intensity squared × hours, swim
  // intensity cubed, as TSS: swim hours = hours / intensity), or with the
  // energy method the same MET-minutes.
  //
  // DRAFT (2026-12-08): the METs are the 2011 Compendium of Physical
  // Activities' as recalled while its site was unreachable from the dev
  // container, and swimHrOffset is a commonly given figure, not yet
  // sourced. Check each against the published Compendium (or its 2024
  // update) and the research before members rely on them.
  var CROSS_TRAINING = {
    // Running, mph → METs
    run: [[5, 8.3], [5.2, 9.0], [6, 9.8], [6.7, 10.5], [7, 11.0], [7.5, 11.5], [8, 11.8], [8.6, 12.3], [9, 12.8], [10, 14.5], [11, 16.0], [12, 19.0], [13, 19.8], [14, 23.0]],
    // Cycling, from mph (up to, not including, the next band) → METs
    bike: [[0, 4.0], [10, 6.8], [12, 8.0], [14, 10.0], [16, 12.0], [20, 15.8]],
    // Freestyle laps: easy and vigorous efforts, and two speeds (yd/min → METs)
    swim: { easy: 5.8, vigorous: 9.8, speeds: [[50, 8.3], [75, 10.0]] },
    // Heart rate runs lower in the water for the same effort (bpm)
    swimHrOffset: 10,
    // Swims with heart rate needed for Same heart rate, and the spread of
    // their heart rates (bpm)
    minSwims: 3,
    // Heart rate's share of the pace, blended in: smaller against your
    // thresholds (themselves your own), larger against the general energy
    // figures
    heartWeight: { threshold: 0.3, energy: 0.7 },
    minHrSpread: 5,
    defaultMinutes: 30,
    // Thresholds: the pace or speed you could hold for an hour, by Riegel's
    // time-distance exponent from a race or your fastest logged session of
    // at least these minutes
    riegel: 1.06,
    runMinMinutes: 20,
    rideMinMinutes: 30,
    // A ride's intensity: (speed / threshold speed) to this power. 1 treats
    // speed like power, a stand-in until power is logged
    rideSpeedExponent: 1,
    // Run races, in miles
    races: [['mile', 'Mile', 1], ['5k', '5K', 3.10686], ['10k', '10K', 6.21371], ['half', 'Half marathon', 13.1094], ['marathon', 'Marathon', 26.2188]],
    RUNNING: 3,
    CYCLING: 5
  };
  // The log's entries, every activity (loadLog), for Cross-training, and
  // the swimmer's FLOG preferences (the course they mostly swim)
  var crossEntries = [];
  var crossPrefs = null;
  // The fields' values; each activity's source ('log' until a field is
  // typed in, then 'manual') and, from the log, its basis ('typical', the
  // last weeks' average; 'latest'; or one session's EntryID)
  var cross = {
    run: '', runMiles: '', bike: '', bikeMiles: '', race: '5k', raceTime: '', bikeThr: '',
    source: { run: 'log', bike: 'log' },
    basis: { run: 'typical', bike: 'typical' }
  };
  var CROSS_FIELDS = { run: 'run', runMiles: 'run', bike: 'bike', bikeMiles: 'bike' };
  var CROSS_THRESHOLDS = ['race', 'raceTime', 'bikeThr'];
  var CROSS_KIND = { run: { type: 3, one: 'run', many: 'runs' }, bike: { type: 5, one: 'ride', many: 'rides' } };

  function crossEsc(text) {
    return String(text).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  // Straight-line between the table's points, held at its ends
  function crossLerp(points, x) {
    if (x <= points[0][0]) return points[0][1];
    for (var i = 1; i < points.length; i++) {
      if (x <= points[i][0]) {
        var a = points[i - 1], b = points[i];
        return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
      }
    }
    return points[points.length - 1][1];
  }
  function bikeMets(mph) {
    var mets = CROSS_TRAINING.bike[0][1];
    CROSS_TRAINING.bike.forEach(function (b) { if (mph >= b[0]) mets = b[1]; });
    return mets;
  }
  // "7:00" or "7" → seconds per mile
  function runPace(text) {
    var m = /^\s*(\d{1,2})(?::([0-5]?\d))?\s*$/.exec(text || '');
    return m ? Number(m[1]) * 60 + Number(m[2] || 0) : NaN;
  }
  function crossClock(secs) {
    var s = Math.round(secs);
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }
  // A run's or ride's time: 42:00, or 1:15:00 from an hour
  function crossDuration(secs) {
    var s = Math.round(secs), h = Math.floor(s / 3600);
    return h ? h + ':' + ('0' + Math.floor(s % 3600 / 60)).slice(-2) + ':' + ('0' + (s % 60)).slice(-2) : crossClock(s);
  }
  // Minutes in words: "53 minutes", "2 hours 25 minutes"
  function crossMinutes(min) {
    var m = Math.round(min), h = Math.floor(m / 60), r = m % 60;
    var mins = r + ' minute' + (r === 1 ? '' : 's');
    return h ? h + ' hour' + (h === 1 ? '' : 's') + (r ? ' ' + mins : '') : mins;
  }
  // The unit to show a pace in (since 2026-12-09): the course a member
  // mostly swims (FLOG's UserDefaultCourse), else the course they race most
  // (state.course), else yards. The math stays in yards; meters are the
  // same pace over 100 m (1.0936 × per 100 yd)
  function crossUnit() {
    var course = (crossPrefs && crossPrefs.UserDefaultCourse) || (crossMember() ? state.course : 'SCY');
    return course === 'SCM' || course === 'LCM' ? 'm' : 'yd';
  }
  function paceIn(secsPer100yd, unit) {
    return crossClock(unit === 'm' ? secsPer100yd * 1.0936 : secsPer100yd);
  }
  function per100(secsPer100yd) {
    return crossClock(secsPer100yd) + '/100 yd (' + crossClock(secsPer100yd * 1.0936) + '/100 m)';
  }
  // The swim pace (seconds per 100 yd) with the same METs, or which side of
  // the swim figures it falls
  function swimAt(mets) {
    var sp = CROSS_TRAINING.swim.speeds, lo = sp[0], hi = sp[sp.length - 1];
    if (mets < lo[1]) return { below: 6000 / lo[0] };
    if (mets > hi[1]) return { above: 6000 / hi[0] };
    var ydPerMin = lo[0] + (hi[0] - lo[0]) * (mets - lo[1]) / (hi[1] - lo[1]);
    return { pace: 6000 / ydPerMin };
  }

  // The freestyle METs at a pace (seconds per 100 yd), held at the swim
  // figures' ends
  function swimMets(secsPer100) {
    return crossLerp(CROSS_TRAINING.swim.speeds, 6000 / secsPer100);
  }

  // The heart-rate line through your logged swims, or why there isn't one
  function crossHeartFit() {
    var C = CROSS_TRAINING;
    var user = USERS[SWIMMER] || {};
    if (!user.loggedIn || !user.membershipTier) return { why: null };
    var swims = crossEntries.filter(function (e) { return (e.ActivityType || 1) === 1 && e.HeartRate && e.DistanceYards > 0 && e.DurationMinutes > 0; })
      .map(function (e) { return { hr: e.HeartRate, pace: e.DurationMinutes * 60 / (e.DistanceYards / 100) }; });
    if (swims.length < C.minSwims) return { why: 'Log heart rate with ' + (swims.length ? 'a few more swims' : 'your swims') + ', runs and rides to make this personal.' };
    var hrs = swims.map(function (x) { return x.hr; });
    var lo = Math.min.apply(null, hrs), hi = Math.max.apply(null, hrs);
    var n = swims.length, mx = 0, my = 0, sxy = 0, sxx = 0;
    swims.forEach(function (x) { mx += x.hr / n; my += x.pace / n; });
    swims.forEach(function (x) { sxy += (x.hr - mx) * (x.pace - my); sxx += (x.hr - mx) * (x.hr - mx); });
    var slope = sxx ? sxy / sxx : 0;
    if (hi - lo < C.minHrSpread || slope >= 0) return { why: 'Log heart rate on easy and hard swims alike to make this personal.' };
    return { n: n, lo: lo, hi: hi, at: function (hr) { return my + slope * (hr - mx); } };
  }


  // "22:30" or "1:45:00" → seconds
  function crossTime(text) {
    var m = /^\s*(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)\s*$/.exec(text || '');
    return m ? Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : NaN;
  }
  var crossMiles = function (e) { return e.RawDistanceUnit === 'mi' ? e.RawDistance : e.RawDistanceUnit === 'km' ? e.RawDistance / 1.609344 : 0; };
  // How far you'd go in an hour, from going `miles` in `secs` (Riegel)
  function hourMiles(miles, secs) {
    return miles * Math.pow(3600 / secs, 1 / CROSS_TRAINING.riegel);
  }

  // Your run threshold: seconds per mile you could hold for an hour, and
  // where it came from; null without a race or a long enough logged run
  function runThreshold() {
    var C = CROSS_TRAINING;
    var race = C.races.filter(function (r) { return r[0] === cross.race; })[0];
    var t = crossTime(cross.raceTime);
    if (race && t > 0) return { pace: 3600 / hourMiles(race[2], t), from: 'your ' + race[1] + ' in ' + crossDuration(t) };
    var best = null;
    crossEntries.forEach(function (e) {
      if (e.ActivityType !== C.RUNNING || !(e.DurationMinutes >= C.runMinMinutes) || !(crossMiles(e) > 0)) return;
      var h = hourMiles(crossMiles(e), e.DurationMinutes * 60);
      if (!best || h > best.h) best = { h: h, e: e };
    });
    return best ? { pace: 3600 / best.h, from: 'your fastest logged run, ' + Math.round(crossMiles(best.e) * 10) / 10 + ' mi in ' + crossDuration(best.e.DurationMinutes * 60), logged: true } : null;
  }

  // Your ride threshold: mph you could hold for an hour, typed or from your
  // fastest logged ride
  function rideThreshold() {
    var C = CROSS_TRAINING;
    var typed = Number(cross.bikeThr);
    if (cross.bikeThr !== '' && typed > 0) return { mph: typed, from: 'the threshold speed you gave' };
    var best = null;
    crossEntries.forEach(function (e) {
      if (e.ActivityType !== C.CYCLING || !(e.DurationMinutes >= C.rideMinMinutes) || !(crossMiles(e) > 0)) return;
      var mph = hourMiles(crossMiles(e), e.DurationMinutes * 60);
      if (!best || mph > best.mph) best = { mph: mph, e: e };
    });
    return best ? { mph: best.mph, from: 'your fastest logged ride, ' + Math.round(crossMiles(best.e) * 10) / 10 + ' mi in ' + crossDuration(best.e.DurationMinutes * 60), logged: true } : null;
  }

  // One suggested swim: { pace, minutes, faster/slower (the pace is a
  // bound), basis words }. intensity: the activity's, from its threshold, or
  // null; mets and minutes: the activity's
  // hr: the activity's heart rate from the log (null for your own numbers);
  // manual: they're your own numbers, so heart rate isn't used
  function crossSuggest(intensity, mets, minutes, type, hr, manual, fit, swimThr) {
    var C = CROSS_TRAINING;
    var heart = null;
    if (hr && fit.at) {
      var target = hr - C.swimHrOffset;
      if (target >= fit.lo - 5 && target <= fit.hi + 5) heart = fit.at(target);
    }
    var heartWords = heart ? ' and your heart rate in ' + fit.n + ' logged swims' : manual && fit.at ? ' (heart rate not used: these are your own numbers)' : '';
    var blend = function (pace, w) { return heart ? w * heart + (1 - w) * pace : pace; };
    // Same effort: the swim at the same intensity, for the same load. The
    // time is from the intensity matched, so the heart rate's pull on the
    // pace can't stretch it: intensity² × hours (run, ride) = intensity³ ×
    // swim hours, so swim hours = hours / intensity
    if (intensity && isFinite(swimThr.pace)) {
      return {
        pace: blend(swimThr.pace / intensity, C.heartWeight.threshold),
        minutes: minutes / intensity,
        basis: 'The same effort: ' + Math.round(intensity * 100) + '% of your threshold, against your swim threshold of ' + paceIn(swimThr.pace, crossUnit()) + '/100 ' + crossUnit() + ' (' + swimThr.from + ')' + heartWords + '.'
      };
    }
    // Energy: the swim with the same METs, for the same MET-minutes
    var energy = swimAt(mets);
    var p = energy.pace ? blend(energy.pace, C.heartWeight.energy) : heart || energy.above || energy.below;
    var bound = !energy.pace && !heart;
    return {
      pace: p,
      minutes: minutes * mets / swimMets(p),
      faster: bound && !!energy.above,
      slower: bound && !!energy.below,
      basis: 'The same energy, for swimmers in general' + heartWords + '. Add ' + (type === C.RUNNING ? 'a recent run race' : 'your threshold speed') + ' under Your thresholds to match your effort instead.'
    };
  }

  // A swim's time for its tile: "44" min, or "1:47" hours
  // One activity's tile, like Calorie burn and Training pace: the label,
  // then the target swim pace large at the top (since 2026-12-09), per 100
  // in the swimmer's own unit (crossUnit), then what you did, the swim's
  // other unit, time and distance, and what it's based on. matching: what it
  // matches, "your typical run (4 runs)"
  function crossTile(act, label, intensity, mets, minutes, hr, manual, matching, fit, swimThr) {
    var sw = crossSuggest(intensity, mets, minutes, CROSS_KIND[act].type, hr, manual, fit, swimThr);
    var unit = crossUnit(), other = unit === 'm' ? 'yd' : 'm';
    var yards = sw.minutes * 60 / sw.pace * 100;
    var distance = Math.round((unit === 'm' ? yards * 0.9144 : yards) / 50) * 50;
    var bound = sw.faster ? 'or faster' : sw.slower ? 'or slower' : '';
    var icon = act === 'run' ? 'fa-person-running swim-cross__icon--run' : 'fa-person-biking swim-cross__icon--ride';
    return '<div class="swim-kpi swim-cross__tile">' +
      '<span class="swim-kpi__label"><i class="fa-solid ' + icon + '" aria-hidden="true"></i>Your ' + CROSS_KIND[act].one + ' as a swim</span>' +
      '<span class="swim-kpi__value swim-kpi__value--lg swim-cross__pace">' + paceIn(sw.pace, unit) + '<span class="swim-kpi__unit">/100 ' + unit + (bound ? ' ' + bound : '') + '</span></span>' +
      '<span class="swim-kpi__sub swim-cross__what">' + crossEsc(label) + '</span>' +
      '<span class="swim-cross__swim">' + paceIn(sw.pace, other) + '/100 ' + other + ' · ' + (bound ? 'for about ' : 'about ') + crossMinutes(sw.minutes) + (bound ? '' : ', ' + distance.toLocaleString('en-US') + ' ' + unit) + '</span>' +
      '<span class="swim-cross__basis">Matching ' + crossEsc(matching) + '. ' + crossEsc(sw.basis) + '</span>' +
    '</div>';
  }

  // Your thresholds, under their link: where each one comes from
  function renderThresholds(run, ride, swimThr) {
    var C = CROSS_TRAINING;
    var line = function (what, value, from) { return '<li><b>' + what + ':</b> ' + (value ? value + ' <span class="swim-cross__basis">from ' + crossEsc(from) + '</span>' : '<span class="swim-cross__basis">' + from + '</span>') + '</li>'; };
    return '<ul class="swim-cross__thresholds">' +
      line('Run', run && crossClock(run.pace) + '/mile for an hour', run ? run.from : 'add a recent race, or log a run of 20 minutes or more') +
      line('Ride', ride && Math.round(ride.mph * 10) / 10 + ' mph for an hour', ride ? ride.from : 'add your threshold speed, or log a ride of 30 minutes or more') +
      line('Swim', isFinite(swimThr.pace) && paceIn(swimThr.pace, crossUnit()) + '/100 ' + crossUnit() + ' for about 30 minutes', isFinite(swimThr.pace) ? swimThr.from + ', as Training Effect uses' : 'not known yet') +
    '</ul>';
  }

  // Is the visitor a member (whose Fitness Log we read)?
  function crossMember() {
    var user = USERS[SWIMMER] || {};
    return !!(user.loggedIn && user.membershipTier);
  }
  // A logged session's day: "Sun, Nov 30"
  function crossDay(iso) {
    var p = iso.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  }
  // An activity's logged sessions with a distance and time, newest first
  function crossSessions(act) {
    return crossEntries.filter(function (e) { return e.ActivityType === CROSS_KIND[act].type && e.DurationMinutes > 0 && crossMiles(e) > 0; })
      .sort(function (a, b) { return a.Date < b.Date ? 1 : a.Date > b.Date ? -1 : (b.EntryID || 0) - (a.EntryID || 0); });
  }
  // What the log says for an activity, by its basis: { mph, miles, hr,
  // label }, or null with no sessions. Typical: the last weeks' distance
  // over time, the average distance and heart rate; one session: its own
  // (its heart rate, else the average).
  function crossFromLog(act) {
    var list = crossSessions(act), k = CROSS_KIND[act];
    if (!list.length) return null;
    var withHr = list.filter(function (e) { return e.HeartRate; });
    var avgHr = withHr.length ? withHr.reduce(function (t, e) { return t + e.HeartRate; }, 0) / withHr.length : null;
    var basis = cross.basis[act];
    var one = basis === 'latest' ? list[0] : basis === 'typical' ? null : list.filter(function (e) { return String(e.EntryID) === String(basis); })[0];
    if (one) return { mph: crossMiles(one) / (one.DurationMinutes / 60), miles: crossMiles(one), hr: one.HeartRate || avgHr, label: 'your ' + k.one + ' on ' + crossDay(one.Date) };
    var miles = list.reduce(function (t, e) { return t + crossMiles(e); }, 0);
    var mins = list.reduce(function (t, e) { return t + e.DurationMinutes; }, 0);
    return { mph: miles / (mins / 60), miles: miles / list.length, hr: avgHr, label: 'your typical ' + k.one + ' (' + list.length + ' ' + (list.length === 1 ? k.one : k.many) + ')' };
  }
  // Fills an activity's fields from the log while its source is the log
  function crossFill(act) {
    if (cross.source[act] !== 'log') return;
    var from = crossFromLog(act);
    if (!from) return;
    if (act === 'run') {
      cross.run = crossClock(3600 / from.mph);
      cross.runMiles = String(Math.round(from.miles * 10) / 10);
    } else {
      cross.bike = String(Math.round(from.mph * 2) / 2);
      cross.bikeMiles = String(Math.round(from.miles * 2) / 2);
    }
  }
  // An activity's status line: from the log (with Based on), your own
  // numbers (with Use my log again), or how to fill it from the log
  function crossStatus(act) {
    var k = CROSS_KIND[act], list = crossSessions(act);
    if (!crossMember()) return '';
    // Each line starts with its activity, since the lines sit together
    var name = '<span class="swim-cross__act">' + (act === 'run' ? 'Run' : 'Ride') + '</span>';
    if (!list.length) return name + '<span>Log ' + k.many + ' in your Fitness Log to fill this in automatically, or type your own.</span>';
    if (cross.source[act] === 'manual') {
      return name + '<span><b>Your numbers</b></span><button type="button" class="swim-cross__reset" data-cross-reset="' + act + '">Use my log again</button>';
    }
    var basis = cross.basis[act];
    var options = [['typical', 'Your typical ' + k.one + ' (' + list.length + ' ' + (list.length === 1 ? k.one : k.many) + ')'], ['latest', 'Your latest ' + k.one + ', ' + crossDay(list[0].Date)]]
      .concat(list.slice(0, 10).map(function (e) { return [String(e.EntryID), crossDay(e.Date) + ' · ' + Math.round(crossMiles(e) * 10) / 10 + ' mi in ' + crossDuration(e.DurationMinutes * 60)]; }));
    var id = 'sd-cross-basis-' + act;
    return name + '<span><b>From your Fitness Log</b></span>' +
      '<label class="swim-cross__basis-label" for="' + id + '">Based on</label>' +
      '<select class="form-select swim-cross__select swim-cross__select--basis" id="' + id + '" data-cross-basis="' + act + '">' +
        options.map(function (o) { return '<option value="' + crossEsc(o[0]) + '"' + (o[0] === String(basis) ? ' selected' : '') + '>' + crossEsc(o[1]) + '</option>'; }).join('') +
      '</select>';
  }
  // What the row matches: the log's basis, or the numbers you typed
  function crossMatching(act) {
    if (cross.source[act] === 'log') {
      var from = crossFromLog(act);
      if (from) return from.label;
    }
    return 'the ' + CROSS_KIND[act].one + ' you entered';
  }

  // Your thresholds, kept in this browser for each swimmer (paces and
  // distances aren't: they come from the log each visit)
  function crossThresholdKey() {
    return 'swimDeck.cross.thresholds.' + SWIMMER;
  }
  function loadThresholds() {
    try {
      var saved = JSON.parse(localStorage.getItem(crossThresholdKey()) || 'null');
      if (saved) CROSS_THRESHOLDS.forEach(function (k) { if (typeof saved[k] === 'string') cross[k] = saved[k]; });
    } catch (e) {}
  }
  function saveThresholds() {
    try {
      var keep = {};
      CROSS_THRESHOLDS.forEach(function (k) { keep[k] = cross[k]; });
      if (!keep.raceTime && !keep.bikeThr) localStorage.removeItem(crossThresholdKey());
      else localStorage.setItem(crossThresholdKey(), JSON.stringify(keep));
    } catch (e) {}
  }

  function renderCrossTraining() {
    var panel = document.getElementById('cross-training-panel');
    if (!panel) return;
    var C = CROSS_TRAINING;
    crossFill('run');
    crossFill('bike');
    // Status lines are redrawn; keep focus on a Based on or Use my log
    // again control that had it
    var focused = document.activeElement;
    var refocus = focused && (focused.getAttribute('data-cross-basis') ? '[data-cross-basis="' + focused.getAttribute('data-cross-basis') + '"]' : focused.getAttribute('data-cross-reset') ? 'input[data-cross-input="' + (focused.getAttribute('data-cross-reset') === 'run' ? 'run' : 'bike') + '"]' : null);
    ['run', 'bike'].forEach(function (act) {
      var el = panel.querySelector('[data-cross-status="' + act + '"]');
      var html = crossStatus(act);
      el.innerHTML = html;
      el.hidden = !html;
    });
    var member = crossMember();
    var hint = !member && !cross.run && !cross.bike ? 'Type a run pace or a bike speed, with how far you go.' : '';
    panel.querySelectorAll('[data-cross-input]').forEach(function (el) {
      var key = el.getAttribute('data-cross-input');
      if (el !== document.activeElement && el.value !== cross[key]) el.value = cross[key];
    });
    var items = [];
    var fit = crossHeartFit();
    var run = runThreshold(), ride = rideThreshold(), swimThr = thresholdPace('SCY');
    panel.querySelector('[data-cross-thresholds]').innerHTML = renderThresholds(run, ride, swimThr);
    var badRace = cross.raceTime && !(crossTime(cross.raceTime) > 0);
    // Each activity's time: its distance at its pace, else defaultMinutes.
    // Heart rate only while its pace is the log's own (not typed over).
    var secs = runPace(cross.run), runMiles = Number(cross.runMiles);
    if (isFinite(secs) && secs > 0) {
      var runMin = runMiles > 0 ? runMiles * secs / 60 : C.defaultMinutes;
      items.push(crossTile('run', (runMiles > 0 ? runMiles + ' mi at ' + crossClock(secs) + '/mile, ' + crossDuration(runMin * 60) : crossClock(secs) + '/mile, for ' + C.defaultMinutes + ' minutes'), run ? run.pace / secs : null, crossLerp(C.run, 3600 / secs), runMin, cross.source.run === 'log' && crossFromLog('run') ? crossFromLog('run').hr : null, cross.source.run === 'manual', crossMatching('run'), fit, swimThr));
    }
    var mph = Number(cross.bike), bikeMiles = Number(cross.bikeMiles);
    if (cross.bike !== '' && mph > 0) {
      var bikeMin = bikeMiles > 0 ? bikeMiles / mph * 60 : C.defaultMinutes;
      items.push(crossTile('bike', (bikeMiles > 0 ? bikeMiles + ' mi at ' + mph + ' mph, ' + crossDuration(bikeMin * 60) : mph + ' mph, for ' + C.defaultMinutes + ' minutes'), ride ? Math.pow(mph / ride.mph, C.rideSpeedExponent) : null, bikeMets(mph), bikeMin, cross.source.bike === 'log' && crossFromLog('bike') ? crossFromLog('bike').hr : null, cross.source.bike === 'manual', crossMatching('bike'), fit, swimThr));
    }
    panel.querySelector('[data-cross-result]').innerHTML = items.length ? items.join('') :
      '<div class="swim-kpi swim-cross__tile"><span class="swim-kpi__label"><i class="fa-solid fa-person-swimming" aria-hidden="true"></i>Your swim equivalent</span><span class="swim-kpi__sub">Type a run pace or a bike speed above to see the swim that matches it.</span></div>';
    set('crossPersonal', items.length && fit.why ? fit.why : '');
    panel.querySelector('[data-cross-life]').innerHTML =
      '<p class="swim-cross__life-text">Large studies that follow adults for years link regular swimming with a lower risk of dying early than being inactive, with benefits like those of running and walking. It’s easy on the joints, so it’s a sport many people keep up for life.</p>' +
      '<p class="swim-kpi__sub">Sources to come · Pending review</p>';
    var bad = cross.run && !(isFinite(secs) && secs > 0);
    set('crossHint', bad ? 'Write the run pace as minutes and seconds per mile, like 7:00.' : badRace ? 'Write the race time as minutes and seconds, or hours, minutes and seconds, like 22:30 or 1:45:00.' : hint);
    // Last, so a field taking focus has already been filled
    if (refocus) { var again = panel.querySelector(refocus); if (again) again.focus(); }
    set('crossNote', 'Estimates. With your thresholds, each swim matches the run’s or ride’s effort and training load, the way coaches’ training-stress scores compare sports. Without them, it burns about the same energy (the Compendium of Physical Activities’ METs, draft figures being checked). Where your log has heart rate, your own swims count too (heart rate runs about ' + C.swimHrOffset + ' bpm lower in the water). A ride’s threshold is by speed, a stand-in for power.');
  }

  var crossToggle = document.querySelector('[data-cross-toggle]');
  if (crossToggle) crossToggle.addEventListener('click', function () {
    var open = crossToggle.getAttribute('aria-expanded') !== 'true';
    crossToggle.setAttribute('aria-expanded', String(open));
    document.getElementById('sd-cross-thresholds').hidden = !open;
  });
  // Typing in an activity's field makes it your own numbers; a threshold
  // field saves your thresholds
  document.querySelectorAll('[data-cross-input]').forEach(function (el) {
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', function () {
      var key = el.getAttribute('data-cross-input');
      cross[key] = el.value.trim();
      if (CROSS_FIELDS[key]) cross.source[CROSS_FIELDS[key]] = 'manual';
      if (CROSS_THRESHOLDS.indexOf(key) >= 0) saveThresholds();
      renderCrossTraining();
    });
  });
  // Based on, Use my log again and Clear (drawn by renderCrossTraining)
  var crossPanel = document.getElementById('cross-training-panel');
  if (crossPanel) {
    crossPanel.addEventListener('change', function (e) {
      var act = e.target.getAttribute && e.target.getAttribute('data-cross-basis');
      if (!act) return;
      cross.basis[act] = e.target.value;
      cross.source[act] = 'log';
      renderCrossTraining();
    });
    crossPanel.addEventListener('click', function (e) {
      var reset = e.target.closest('[data-cross-reset]');
      if (reset) {
        cross.source[reset.getAttribute('data-cross-reset')] = 'log';
        renderCrossTraining();
        set('crossHint', 'Back to your Fitness Log.');
        return;
      }
      if (e.target.closest('[data-cross-clear]')) {
        cross.raceTime = '';
        cross.bikeThr = '';
        saveThresholds();
        renderCrossTraining();
        set('crossHint', 'Thresholds cleared: back to your fastest logged run and ride.');
      }
    });
  }
  loadThresholds();

  // ---------- Effort slider ----------

  // A range input, 1 to 10. Not rated (''): faded with no thumb, and
  // clicking or dragging on it rates. × clears; the mouse wheel steps it
  // while it's focused (one step a notch, trackpads one per 30px).
  function renderSlider(slider, value) {
    var range = slider.querySelector('[data-effort-range]');
    slider.classList.toggle('is-unrated', !value);
    slider.querySelector('[data-effort-clear]').hidden = !value;
    if (value && range.value !== value) range.value = value;
    // The thumb's ring takes the rating's shade
    slider.style.setProperty('--felt-now', value ? FELT_SHADES[value] : 'transparent');
    range.setAttribute('aria-valuetext', value ? value + ', ' + FELT_WORDS[value] : 'Not rated');
  }

  function setEffort(slider, value) {
    var t = effortOf(slider);
    if (t.effort === value) return;
    t.effort = value;
    render();
  }

  document.querySelectorAll('[data-effort-slider]').forEach(function (slider) {
    var range = slider.querySelector('[data-effort-range]'), clear = slider.querySelector('[data-effort-clear]');
    range.addEventListener('input', function () { setEffort(slider, range.value); });
    // A click on the unrated track where the thumb already sits fires no input
    range.addEventListener('pointerup', function () { setEffort(slider, range.value); });
    clear.addEventListener('click', function () {
      setEffort(slider, '');
      range.focus();
    });

    var spin = 0;
    range.addEventListener('wheel', function (e) {
      if (range !== document.activeElement) return;
      e.preventDefault();
      spin += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : -e.deltaY;
      if (Math.abs(spin) < 30) return;
      var now = Number(effortOf(slider).effort) || (spin > 0 ? 0 : 11);
      setEffort(slider, String(Math.min(10, Math.max(1, now + (spin > 0 ? 1 : -1)))));
      spin = 0;
    }, { passive: false });
  });

  function renderMetrics() {
    var t = state.metrics, course = COURSES[t.course], unit = course.unit, d = Number(t.distance);
    if (!(d > 0)) d = NaN;
    // Time only: its Pace field is gone (pace shows as Training Pace)
    t.source = 'time';
    var byPace = false;
    var secs, pace;
    if (byPace) {
      pace = validEntry(t.pace) ? parse(t.pace) : NaN;
      secs = pace * d / 100;
      t.time = isFinite(secs) ? race(secs) : '';
    } else {
      secs = validEntry(t.time) ? parse(t.time) : NaN;
      pace = secs / d * 100;
      // The pace field has no hundredths: to the nearest second
      t.pace = isFinite(pace) ? race(Math.round(pace)) : '';
    }
    var unitWord = unit === 'yd' ? ' yards' : ' meters';

    // Training Pace
    set('paceValue', clock(pace));
    set('paceUnit', '/100 ' + unit);

    // Calories: pace in yards terms sets the intensity, capped to a sane range,
    // then your Effort rating adjusts it for how hard you were working
    var intensity = Math.min(1.4, Math.max(0.7, REF_PACE / (pace / course.factor)));
    var perMin = CAL_PER_MIN * STROKE_BURN[t.stroke] * intensity * effortFactor(t.effort);
    var calories = Math.round(perMin * secs / 60);
    set('calValue', isFinite(calories) ? String(calories) : '—');
    set('calNote', [STROKE_FULL[t.stroke], t.effort && '@ ' + t.effort + '/10'].filter(Boolean).join(' '));

    renderFelt(document.querySelector('[data-effort-for="metrics"]'));


    // Pace conversion: that pace per 100 in the two other courses (its tile,
    // PaceConversion.njk, is retired for now; this fills it if it's back)
    Object.keys(COURSES).filter(function (k) { return k !== t.course; }).forEach(function (k, i) {
      set('convCourse' + (i + 1), k);
      set('convPace' + (i + 1), clock(pace / course.factor * COURSES[k].factor));
    });

    // The Your Swim card
    var card = document.getElementById('your-swim');
    card.querySelectorAll('[data-metric-input]').forEach(function (el) {
      var value = t[el.getAttribute('data-metric-input')];
      if (el !== document.activeElement && el.value !== value) el.value = value;
    });
    // Errors are for the one being typed in (the source)
    var timeField = card.querySelector('[data-time-metric="time"]');
    var typed = t.time, ok = typed === '' || validEntry(typed);
    markTimeField(timeField, ok);
    set('metricsHint', typed === '' ? 'Enter a time.' : ok ? '' : 'Time: seconds must be under 60.');
    set('metricsDistanceUnit', '(' + unitWord.trim() + ')');
  }

  // Race Tools' sections: Race Metrics and Calculators (Convert a Time;
  // age: for Age Group Conversion)
  function renderRacePage(age) {
    // Context distance
    var list = eventsFor(state.course, state.stroke);
    fitDistance(state, list);
    // The section's Distance, and the Race Metrics modal's (Editors.njk)
    document.querySelectorAll('[data-st-event-options]').forEach(function (sel) {
      renderEventOptions(sel, list, state.course + ' ' + state.stroke);
    });
    set('distance', state.distance);
    // The goal belongs to one event; a new event starts it empty
    var eventKey = state.course + ' ' + state.distance + ' ' + state.stroke;
    if (lastEvent && eventKey !== lastEvent && !state.goalAuto) {
      state.goal = '';
      document.querySelectorAll('[data-time-input="goal"]').forEach(function (f) { fillTimeField(f, ''); }); // even if focused
    }
    // Top 10 by Decade follows a new Your Event
    if (eventKey !== lastEvent) followEvent();
    lastEvent = eventKey;

    // Your races, and Time Predictions: your bests against your age
    // group's USMS rankings. Its marked event is the context distance.
    renderRaces();
    renderTrend();
    renderNewRace();
    var rows = renderPredictor(list);
    var goalRow = rows.filter(function (r) { return r.d === Number(state.distance); })[0];
    // Your Event's time until you set a goal: your best, else your
    // projected time, else your age group's median
    var eventTime = isFinite(goalRow.est) ? goalRow.est : goalRow.mid;
    // A guest's time: the age-group median, shown in the Time boxes until
    // they type their own
    if (state.goalAuto) state.goal = isFinite(goalRow.mid) ? race(goalRow.mid) : '';
    var goalSet = state.goal !== '' && validEntry(state.goal);
    // Race Goal's goal ("break 30"): Your Event's goal until you type one
    var suggested = renderSummary(goalRow);
    // Top 10 by Decade, with your goal across it when it shows Your Event
    renderTopTens(goalSet ? parse(state.goal) : NaN);

    // Splits: Your Event, toward its goal time (the Your Event panel's Goal;
    // until you set one, Race Goal's suggested goal, else the event's
    // time, shown as the Goal placeholders).
    var distance = Number(state.distance);
    fitInterval(distance);
    var goalTyped = state.goal !== '' && !state.goalAuto;
    var goalOk = state.goal === '' || validEntry(state.goal);
    // Race Goal's goal unless you typed one: "break 30", or with no races
    // in the event, the age-group median
    var suggestedGoal = suggested.kind !== 'set' && isFinite(suggested.secs);
    var untyped = suggestedGoal ? suggested.secs : eventTime;
    var untypedName = !suggestedGoal ? null : suggested.kind === 'break' ? 'suggested goal' : ageGroup().label + ' median';
    var goal = goalTyped ? (goalOk ? parse(state.goal) : NaN) : untyped;
    renderSplits(goal, distance);
    renderPractice(goal, distance);
    // Age Group Rank: the same time, named by where it came from (a
    // prediction from the median, with no races, is the median)
    var projectedTime = isFinite(goalRow.proj) && !goalRow.fromTime;
    var goalName = goalTyped ? 'goal' : untypedName || (isFinite(goalRow.you) ? 'best' : projectedTime ? 'projected time' : ageGroup().label + ' median');
    renderRank(goal, goalName);
    // Rank and Tier: not this time, but your latest race in the event, in
    // its season's ranking
    renderTier();
    // Toward the age-group median: just whose median ("50 Free | 45–49
    // Men's/Open"); otherwise the time and what it is
    var toMedian = !goalTyped && (untypedName ? suggested.kind !== 'break' : !isFinite(goalRow.you) && !projectedTime);
    set('splitsSubtitle', state.distance + ' ' + state.stroke + (toMedian ?
      ' | ' + ageGroup().label + (CATEGORY_NAMES[swimmerGender()] ? ' ' + CATEGORY_NAMES[swimmerGender()] : '') :
      (goalTyped ? ' · goal ' : untypedName ? ' · ' + untypedName + ' ' : isFinite(goalRow.you) ? ' · your best ' : ' · your projected time ') + race(goal)));
    var goalFields = document.querySelectorAll('[data-time-input="goal"]');
    goalFields.forEach(function (f) { setTimePlaceholders(f, untyped); });
    // Beside the Goal field: Set this goal (the suggestion in its boxes, or a
    // guest's median), only until a goal is set (no Edit this goal since
    // 2026-10-15: the field itself is where you change it)
    state.goalSuggestion = state.goalAuto ? parse(state.goal) : untyped;
    // (the Race Metrics modal's says "Set goal"; each carries its own text)
    document.querySelectorAll('[data-goal-set]').forEach(function (el) {
      el.hidden = goalTyped || !isFinite(state.goalSuggestion);
    });
    goalFields.forEach(function (f) { markTimeField(f, goalOk); });
    set('goalHint', goalOk ? '' : 'Goal: seconds must be under 60.');

    renderConversions(age);
  }

  function render() {
    // Context
    set('course', state.course);

    // Your age for Age Group Conversion: your profile's when
    // we know it, otherwise the age group chosen at the top of the page
    var age = state.ageKnown ? Number(state.age) : ageGroup().min;

    // A guest's Age Group says "Age" until they pick one (the tools still
    // use the default 45-49 meanwhile)
    set('ageGroupLabel', state.guest && !state.ageChosen ? 'Age' : ageGroup().label);
    // The header's pill, when we know your age: sex (yours, or the Sex
    // choice) and age group
    if (state.ageKnown) set('who', whoText());

    if (RACE_PAGE) renderRacePage(age);
    // Training Metrics: Training Summary and Training Effect, from the log;
    // and Pace and calories, from Your Swim
    if (TRAINING_PAGE) {
      renderStatus();
      renderTraining();
      renderMetrics();
      renderCrossTraining();
    }
    // Add to Log, on both pages
    renderLogForm();

    // Fields show the current setting, e.g. the distance after fitDistance();
    // the one being typed in is left alone.
    document.querySelectorAll('[data-input]').forEach(function (el) {
      var value = state[el.getAttribute('data-input')];
      if (el !== document.activeElement && el.value !== value) el.value = value;
    });

    // Time fields show their setting, unless they already do or are being
    // typed in (so a lone "5" isn't rewritten to "05" mid-entry)
    document.querySelectorAll('[data-time-field]').forEach(function (group) {
      var key = group.getAttribute('data-time-input'), metric = group.getAttribute('data-time-metric');
      var value = key ? state[key] : metric ? state.metrics[metric]
        : group.hasAttribute('data-time-conv') ? state.conv[group.getAttribute('data-time-conv')]
        : group.hasAttribute('data-time-log') ? state.newLog.time : state.newRace.time;
      if (readTimeField(group) === value || group.contains(document.activeElement)) return;
      fillTimeField(group, value);
    });

    // A guest's Age Group and Competition Category: grey until picked
    root.querySelector('[data-st-age-group-field]').classList.toggle('is-unset', !!state.guest && !state.ageChosen);
    root.querySelector('[data-st-sex-field]').classList.toggle('is-unset', !!state.guest && !state.sexChosen);

    // A guest's untouched median time looks like a placeholder: grey until
    // they type their own (.is-default)
    document.querySelectorAll('[data-time-input="goal"]').forEach(function (f) { f.classList.toggle('is-default', !!state.goalAuto); });

    // Pressed state for every segmented control and tile group
    document.querySelectorAll('[data-control]').forEach(function (group) {
      var value = state[group.getAttribute('data-control')];
      group.querySelectorAll('[data-value]').forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.getAttribute('data-value') === value));
      });
    });
    // Stroke and course selects (StrokeSelect.njk, CourseSelect.njk), the
    // modals' too: each shows its setting, and its pill the choice's name
    document.querySelectorAll('[data-stroke-select], [data-course-select]').forEach(function (sel) {
      var key = sel.hasAttribute('data-course-select') ? 'course' : 'stroke';
      var on = sel.hasAttribute('data-metric-input') ? state.metrics
        : sel.hasAttribute('data-conv-input') ? state.conv
        : sel.hasAttribute('data-tens-input') ? state.tens
        : sel.hasAttribute('data-race-input') ? state.newRace
        : sel.hasAttribute('data-log-input') ? state.newLog : state;
      showSelect(sel, on[key]);
    });
    // A guest's Competition Category before they pick: neither pressed
    // (the rankings still use Men's/Open until then)
    if (state.guest && !state.sexChosen) {
      root.querySelectorAll('[data-control="sex"] [data-value]').forEach(function (btn) { btn.setAttribute('aria-pressed', 'false'); });
    }
    root.querySelectorAll('[data-view-panel]').forEach(function (panel) {
      panel.hidden = panel.getAttribute('data-view-panel') !== state.view;
    });
    if (RACE_PAGE) balanceRacePlanning();
  }

  // A select with a pill (StrokeSelect.njk, CourseSelect.njk): its value,
  // and the pill the chosen option's name
  function showSelect(sel, value) {
    if (sel.value !== value) sel.value = value;
    var opt = sel.options[sel.selectedIndex];
    sel.parentNode.querySelector('.swim-deck__field-value').textContent = opt ? opt.text : '';
  }

  // ---------- Race Metrics' column heights ----------

  // Race Metrics' two columns (Race History, Your Races and Set a Race
  // Goal; Rank and Tier down to Age Group Rank) end level on desktop, with real content rather than
  // empty space where possible. Measured with the cards at their natural
  // heights, then:
  //   right taller  more Your Races rows, then a shorter splits window
  //   left taller   a taller splits window (if it scrolls), then fewer
  //                 Your Races rows (not under RACES_MIN)
  // Whatever's left (under a row) the last card in the shorter column
  // takes up, stretched (.swim-deck__grid--balance). Side by side only,
  // and not while Your Races shows all.
  var RACES_MIN = 3;
  var SPLITS_MIN_ROWS = 5;
  var balanceGrid = root.querySelector('.swim-deck__grid--balance');

  function balanceRacePlanning() {
    if (!balanceGrid) return;
    var cells = balanceGrid.querySelectorAll(':scope > .swim-deck__cell--stack');
    var left = cells[0], right = cells[1];
    var splits = right.querySelector('[data-st-split-rows]');
    balanceGrid.classList.add('is-measuring');
    splits.style.maxHeight = '';
    var before = racesShown;
    racesShown = 0;
    var sideBySide = left.offsetTop === right.offsetTop && left.offsetParent;
    if (!sideBySide || state.racesExpanded) {
      if (before) renderRaces();
      balanceGrid.classList.remove('is-measuring');
      return;
    }
    renderRaces();
    var colHeight = function (cell) {
      var kids = Array.prototype.filter.call(cell.children, function (c) { return c.offsetParent; });
      var gap = parseFloat(getComputedStyle(cell).rowGap) || 0;
      return kids.reduce(function (h, c) { return h + c.offsetHeight; }, 0) + gap * Math.max(0, kids.length - 1);
    };
    var rows = left.querySelectorAll('.swim-races__row');
    var total = racesMatching;
    var rowH = rows.length ? rows[0].offsetHeight : 0;
    var shown = rows.length;
    var view = splits.clientHeight, content = splits.scrollHeight;
    var splitRow = splits.firstElementChild ? splits.firstElementChild.offsetHeight : 0;
    var floor = Math.min(content, splitRow * SPLITS_MIN_ROWS);
    var diff = colHeight(right) - colHeight(left); // > 0: right taller
    if (diff > 0 && rowH) {
      var add = Math.min(Math.floor(diff / rowH), total - shown);
      shown += add;
      diff -= add * rowH;
    }
    if (diff > 0 && content > view && view > floor) {
      splits.style.maxHeight = (view - Math.min(diff, view - floor)) + 'px';
    } else if (diff < 0) {
      if (content > view) {
        var grow = Math.min(-diff, content - view);
        splits.style.maxHeight = (view + grow) + 'px';
        diff += grow;
      }
      if (diff < 0 && rowH) shown -= Math.min(Math.floor(-diff / rowH), Math.max(0, shown - RACES_MIN));
    }
    if (shown !== rows.length) {
      racesShown = shown;
      renderRaces();
    }
    balanceGrid.classList.remove('is-measuring');
  }

  // Again when the layout changes width (columns stack on phones), and once
  // the web fonts have settled the text heights
  var balanceFrame = 0, balanceWidth = window.innerWidth;
  window.addEventListener('resize', function () {
    if (window.innerWidth === balanceWidth) return; // a phone's toolbar
    balanceWidth = window.innerWidth;
    cancelAnimationFrame(balanceFrame);
    balanceFrame = requestAnimationFrame(balanceRacePlanning);
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(balanceRacePlanning);

  // ---------- Events ----------

  // Segmented controls: data-control sets a page setting, data-tens one of
  // Top 10 by Decade's. (Course is a select everywhere since 2026-11-08:
  // CourseSelect.njk, applied by applyInput.)
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-control] [data-value], [data-tens] [data-value]');
    if (!btn) return;
    var group = btn.closest('[data-control], [data-tens]');
    var target = group.hasAttribute('data-tens') ? state.tens : state;
    var key = group.getAttribute('data-control') || group.getAttribute('data-tens');
    var value = btn.getAttribute('data-value');
    // An optional choice (data-optional) clears when its pressed button is clicked
    target[key] = group.hasAttribute('data-optional') && target[key] === value ? '' : value;
    if (target === state && key === 'sex') state.sexChosen = true;
    render();
  });

  // Convert a Time's entry into another course: a pace per 100 by the
  // courses' factors (to the whole second, the pace field has no
  // hundredths); a time as the matching event's (the same distance, or its
  // yards/meters equivalent, which becomes the distance). Left as it is when
  // it doesn't parse or that course has no matching event.
  function convertConvEntry(course) {
    var c = state.conv;
    if (c.source === 'pace') {
      if (c.pace === '' || !validEntry(c.pace)) return;
      c.pace = race(Math.round(parse(c.pace) / COURSES[c.course].factor * COURSES[course].factor));
      return;
    }
    if (c.time === '' || !validEntry(c.time)) return;
    var to = convertRace({ course: c.course, distance: c.distance, stroke: c.stroke, time: c.time }, course);
    if (!to.d || !isFinite(to.secs)) return;
    c.distance = String(to.d);
    c.time = race(to.secs);
  }

  // Time Predictions: chart or table, and its legend pills turning
  // lines off and on (focus stays on the pill, which render replaces)
  root.addEventListener('click', function (e) {
    if (e.target.closest('[data-pred-view]')) {
      state.view = state.view === 'chart' ? 'table' : 'chart';
      render();
      return;
    }
    var pill = e.target.closest('[data-pred-line]');
    if (!pill) return;
    var id = pill.getAttribute('data-pred-line');
    state.predHidden[id] = !state.predHidden[id];
    render();
    var again = root.querySelector('[data-pred-line="' + id + '"]');
    if (again) again.focus();
  });

  // Fields: data-input is a page setting, data-metric-input one of the
  // Your Swim calculator's, data-race-input one of the Add a Race form's,
  // data-log-input one of the Add to Log form's, data-conv-input one of
  // Convert a Time's, data-tens-input one of Top 10 by Decade's
  function applyInput(el) {
    var key = el.getAttribute('data-input'), metric = el.getAttribute('data-metric-input');
    var raceKey = el.getAttribute('data-race-input'), convKey = el.getAttribute('data-conv-input');
    var tensKey = el.getAttribute('data-tens-input'), logKey = el.getAttribute('data-log-input');
    if (key) {
      state[key] = el.value;
      if (key === 'ageGroup') state.ageChosen = true;
    }
    else if (metric) state.metrics[metric] = el.value;
    else if (convKey) {
      // Time Conversions' course (the section's or its modal's): the entry
      // converts to the new course, as Course Conversion shows it, rather
      // than keeping its number
      if (convKey === 'course' && el.value !== state.conv.course) convertConvEntry(el.value);
      state.conv[convKey] = el.value;
    }
    else if (tensKey) state.tens[tensKey] = el.value;
    else if (raceKey) {
      state.newRace[raceKey] = el.value;
      if (raceKey === 'date') el.removeAttribute('aria-invalid');
    }
    else if (logKey) {
      state.newLog[logKey] = el.value;
      el.removeAttribute('aria-invalid');
    }
    else return;
    render();
  }

  // Time field boxes: digits only, two per box. A full box, ":" or "."
  // moves to the next one; Backspace in an empty box moves back.
  function writeTimeField(group) {
    var key = group.getAttribute('data-time-input'), metric = group.getAttribute('data-time-metric');
    if (key) {
      state[key] = readTimeField(group);
      if (key === 'goal') state.goalAuto = false; // their own time now
    }
    else if (metric) {
      // Your Swim: the time or pace just changed becomes the source the
      // other is worked out from
      state.metrics[metric] = readTimeField(group);
      state.metrics.source = metric;
    }
    else if (group.hasAttribute('data-time-conv')) {
      // Convert a Time: the time or pace just changed is the one used
      var convKey = group.getAttribute('data-time-conv');
      state.conv[convKey] = readTimeField(group);
      state.conv.source = convKey;
    }
    else if (group.hasAttribute('data-time-log')) {
      // Add to Log: clear an error once the time is fixed
      state.newLog.time = readTimeField(group);
      if (validEntry(state.newLog.time)) {
        markTimeField(group, true);
        set('logHint', '');
      }
    }
    else {
      // Add a Race: clear an error once the time is fixed
      state.newRace.time = readTimeField(group);
      if (validEntry(state.newRace.time)) {
        markTimeField(group, true);
        set('raceHint', '');
      }
    }
    render();
  }

  function moveTimePart(el, step) {
    var parts = Array.prototype.slice.call(el.closest('[data-time-field]').querySelectorAll('[data-time-part]'));
    var next = parts[parts.indexOf(el) + step];
    if (!next) return;
    next.focus();
    if (step > 0) next.select();
  }

  document.addEventListener('input', function (e) {
    var el = e.target;
    if (!el.getAttribute) return;
    if (!el.hasAttribute('data-time-part')) {
      applyInput(el);
      return;
    }
    el.value = el.value.replace(/\D/g, '').slice(0, 2);
    writeTimeField(el.closest('[data-time-field]'));
    if (el.value.length === 2) moveTimePart(el, 1);
  });

  // Up/Down arrows, or the wheel or a vertical swipe while a box is
  // focused, step it by one. Seconds carry into minutes like a clock: down
  // from 00 is 59 with a minute off, up from 59 is 00 with a minute on; at
  // 0:00, down does nothing. Minutes stop at 0 and 59; hundredths wrap
  // 0-99. Stepping a field that only shows placeholders (e.g. the event's
  // time) starts from them.
  var PART_MAX = { m: 59, s: 59, h: 99 };

  function stepTimePart(el, dir) {
    var group = el.closest('[data-time-field]');
    var parts = group.querySelectorAll('[data-time-part]');
    var empty = Array.prototype.every.call(parts, function (p) { return p.value === ''; });
    if (empty) {
      parts.forEach(function (p) { if (/^\d+$/.test(p.placeholder)) p.value = p.placeholder; });
    }
    var part = el.getAttribute('data-time-part'), v = (Number(el.value) || 0) + dir;
    if (part === 's' && (v < 0 || v > PART_MAX.s)) {
      var m = timeParts(group).m, mins = (Number(m.value) || 0) + (v < 0 ? -1 : 1);
      if (mins < 0 || mins > PART_MAX.m) { el.select(); return; } // 0:00 (or 59:59): nothing
      m.value = String(mins);
      v = v < 0 ? PART_MAX.s : 0;
    } else if (part === 'm') {
      v = Math.max(0, Math.min(PART_MAX.m, v));
    } else {
      v = (v + PART_MAX[part] + 1) % (PART_MAX[part] + 1);
    }
    el.value = part === 'm' ? String(v) : ('0' + v).slice(-2);
    writeTimeField(group);
    el.select();
  }

  // A vertical swipe on the focused box: up adds, down subtracts, one step
  // per 24px of travel, and the page doesn't scroll meanwhile
  var swipeY = null;

  document.addEventListener('touchstart', function (e) {
    var el = e.target;
    swipeY = el.hasAttribute && el.hasAttribute('data-time-part') && el === document.activeElement && e.touches.length === 1
      ? e.touches[0].clientY : null;
  }, { passive: true });

  document.addEventListener('touchmove', function (e) {
    if (swipeY === null || e.target !== document.activeElement) return;
    e.preventDefault();
    var dy = e.touches[0].clientY - swipeY;
    if (Math.abs(dy) < 24) return;
    stepTimePart(e.target, dy < 0 ? 1 : -1);
    swipeY = e.touches[0].clientY;
  }, { passive: false });

  document.addEventListener('touchend', function () { swipeY = null; });

  var wheelDelta = 0;

  document.addEventListener('wheel', function (e) {
    var el = e.target;
    if (!el.hasAttribute || !el.hasAttribute('data-time-part') || el !== document.activeElement) return;
    e.preventDefault();
    // Trackpads send many small deltas; step once per 30px of travel
    wheelDelta += e.deltaY;
    if (Math.abs(wheelDelta) < 30) return;
    stepTimePart(el, wheelDelta < 0 ? 1 : -1);
    wheelDelta = 0;
  }, { passive: false });

  document.addEventListener('keydown', function (e) {
    var el = e.target;
    if (!el.hasAttribute || !el.hasAttribute('data-time-part')) return;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      stepTimePart(el, e.key === 'ArrowUp' ? 1 : -1);
    } else if (e.key === ':' || e.key === '.') {
      e.preventDefault();
      moveTimePart(el, 1);
    } else if (e.key === 'Backspace' && el.value === '') {
      e.preventDefault();
      moveTimePart(el, -1);
    }
  });

  // Entering a box selects it, so typing replaces what's there. A click's
  // mouseup would put the caret back where the click landed, so the mouseup
  // that follows a click-to-focus is cancelled.
  var justFocused = null;

  document.addEventListener('focusin', function (e) {
    var el = e.target;
    if (!el.hasAttribute || !el.hasAttribute('data-time-part')) return;
    el.select();
    justFocused = el;
  });

  // Clicking into a time field from outside it starts at the minutes box,
  // wherever the click lands; once inside, a click picks that box
  document.addEventListener('mousedown', function (e) {
    var group = e.target.closest && e.target.closest('[data-time-field]');
    if (!group || group.contains(document.activeElement)) return;
    e.preventDefault();
    group.querySelector('[data-time-part="m"]').focus();
  });

  document.addEventListener('mouseup', function (e) {
    if (justFocused && e.target === justFocused) e.preventDefault();
    justFocused = null;
  });

  // Leaving a box pads it (5 seconds shows as 05, 5 hundredths as 50); the
  // value is already read that way, so nothing recalculates. Leaving an
  // empty hundredths box in a time that has minutes or seconds fills it with
  // 00, which is how it was already read.
  document.addEventListener('focusout', function (e) {
    var el = e.target, part = el.getAttribute && el.getAttribute('data-time-part');
    if (part === 'h' && el.value === '') {
      var group = el.closest('[data-time-field]');
      if (group.querySelector('[data-time-part="m"]').value || group.querySelector('[data-time-part="s"]').value) el.value = '00';
      return;
    }
    if (!part || el.value.length !== 1) return;
    if (part === 's') el.value = '0' + el.value;
    if (part === 'h') el.value = el.value + '0';
  });

  // Editor modals: modal.js opens and closes them. Here we add focus
  // handling, Escape, and closing on a click outside the dialog.
  var opener = null;

  document.addEventListener('click', function (e) {
    var trigger = e.target.closest('[data-modal-target]');
    if (trigger && root.contains(trigger)) {
      if (trigger.tagName === 'A') e.preventDefault(); // a link that opens a modal: no jump
      opener = trigger;
      if (trigger.getAttribute('data-modal-target') === '#swimDeckRace') {
        resetNewRace();
        render();
      }
      if (trigger.getAttribute('data-modal-target') === '#swimDeckLog') {
        prepareLog(trigger.getAttribute('data-log-from'));
        render(); // its course, stroke and intensity
      }
      if (trigger.getAttribute('data-modal-target') === '#swimDeckWho') prepareWho();
      var modal = document.querySelector(trigger.getAttribute('data-modal-target'));
      var first = modal && modal.querySelector('input, select, [data-value]');
      if (first) setTimeout(function () { first.focus(); }, 0);
      return;
    }
    if (e.target.classList && e.target.classList.contains('swim-deck-modal')) {
      close(e.target);
      return;
    }
    if (e.target.closest('.swim-deck-modal .js-modal-close') && opener) {
      var back = opener;
      opener = null;
      setTimeout(function () { back.focus(); }, 0);
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var modal = document.querySelector('.swim-deck-modal.in');
    if (modal) close(modal);
  });

  // Goes through modal.js's own close handler
  function close(modal) {
    modal.querySelector('.js-modal-close').click();
  }

  // Swimmer Info modal (a guest's age group and competition category):
  // starts from what they've picked in the header, if anything, and applies
  // on Confirm, the same as picking both there
  var who = { age: '', sex: '' };

  function renderWho() {
    var modal = document.getElementById('swimDeckWho');
    if (!modal) return;
    var sel = modal.querySelector('[data-who-age]');
    sel.value = who.age;
    set('whoAge', sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : 'Select');
    modal.querySelector('.swim-deck__field').classList.toggle('is-unset', !who.age);
    modal.querySelectorAll('[data-who-sex] [data-value]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.getAttribute('data-value') === who.sex));
    });
    // Confirm waits for both
    modal.querySelector('[data-who-set]').disabled = !(who.age && who.sex);
  }

  function prepareWho() {
    who.age = state.ageChosen ? String(state.ageGroup) : '';
    who.sex = state.sexChosen ? state.sex : '';
    renderWho();
  }

  document.addEventListener('change', function (e) {
    if (!e.target.closest('[data-who-age]')) return;
    who.age = e.target.value;
    renderWho();
  });

  document.addEventListener('click', function (e) {
    var sex = e.target.closest('[data-who-sex] [data-value]');
    if (sex) {
      who.sex = sex.getAttribute('data-value');
      renderWho();
      return;
    }
    if (!e.target.closest('[data-who-set]') || !who.age || !who.sex) return;
    state.ageGroup = who.age; state.ageChosen = true;
    state.sex = who.sex; state.sexChosen = true;
    state.convNeedsTime = true; // Convert a Time's fields, outlined in red next
    close(document.getElementById('swimDeckWho'));
    render();
  });

  // Use suggested goal, in Race Goal's editor: the suggestion becomes your
  // goal
  document.addEventListener('click', function (e) {
    if (!e.target.closest('[data-goal-set]') || !isFinite(state.goalSuggestion)) return;
    state.goal = race(state.goalSuggestion);
    state.goalAuto = false;
    render();
  });

  // The Race Goal track's names under its marks, at pos(time); a name that
  // would run into the one before it (left to right) drops to a second line,
  // and the end ones hang inward so they stay on the card
  function placeTrackNames(times, pos) {
    var names = Array.prototype.slice.call(document.querySelectorAll('[data-goal-track-name]'));
    names.forEach(function (el) {
      var t = times[el.getAttribute('data-goal-track-name')];
      el.hidden = !isFinite(t);
      el.classList.remove('is-low', 'is-start', 'is-end');
      if (!isFinite(t)) return;
      var at = parseFloat(pos(t));
      el.style.left = at + '%';
      if (at < 6) el.classList.add('is-start');
      if (at > 94) el.classList.add('is-end');
    });
    var shownNames = names.filter(function (el) { return !el.hidden; })
      .sort(function (a, b) { return parseFloat(a.style.left) - parseFloat(b.style.left); });
    var lastRight = -Infinity;
    shownNames.forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.width && r.left < lastRight + 6) el.classList.add('is-low');
      else lastRight = r.right;
    });
  }

  // ---------- Drag the goal ----------

  // Your goal's mark, on the Race Goal track and the Time Predictions
  // and Race History charts, slides to change the goal (the track's default
  // goal circle too, which sets it). Each render registers how its mark's
  // position, as a share of its box (0 at the top or left), becomes a time:
  // goalDrag[name] = { axis: 'x' or 'y', toSecs: function (share) }. While
  // dragging only the mark moves, showing its time; letting go sets the goal
  // and renders everything (the charts rescale to it). Arrow keys nudge it
  // by a tenth of a second.
  var goalDrag = {};

  // The attributes that make a mark a handle (charts' marks are re-made each
  // render; the track's are in Summary.njk)
  function goalHandle(name, secs) {
    return ' data-goal-drag="' + name + '" tabindex="0" role="slider" aria-label="Goal time" aria-valuetext="' + race(secs) + '"';
  }

  function setGoalFromDrag(secs, refocus) {
    if (!isFinite(secs) || secs <= 0) return;
    state.goal = race(Math.round(secs * 100) / 100);
    state.goalAuto = false;
    render();
    // The mark is re-made: keep the focus on it
    if (refocus) {
      var el = document.querySelector('[data-goal-drag="' + refocus + '"]:not([hidden])');
      if (el) el.focus();
    }
  }

  (function goalDragging() {
    var drag = null;
    var share = function (e) {
      var v = drag.spec.axis === 'x' ? (e.clientX - drag.box.left) / drag.box.width : (e.clientY - drag.box.top) / drag.box.height;
      return Math.min(1, Math.max(0, v));
    };
    // Capturing, so the Race History chart's drag-to-pan never sees it
    document.addEventListener('pointerdown', function (e) {
      var el = e.target.closest && e.target.closest('[data-goal-drag]');
      var spec = el && goalDrag[el.getAttribute('data-goal-drag')];
      if (!spec || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      e.stopPropagation();
      drag = { el: el, spec: spec, box: el.offsetParent.getBoundingClientRect(), id: e.pointerId, secs: NaN };
      el.setPointerCapture(e.pointerId);
      el.classList.add('is-dragging');
    }, true);
    document.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var f = share(e);
      drag.secs = Math.round(drag.spec.toSecs(f) * 100) / 100;
      drag.el.style[drag.spec.axis === 'x' ? 'left' : 'top'] = (f * 100).toFixed(2) + '%';
      // The track's Goal name follows its mark
      if (drag.spec.axis === 'x') {
        var name = document.querySelector('[data-goal-track-name="goal"]');
        if (name) name.style.left = (f * 100).toFixed(2) + '%';
      }
      drag.el.setAttribute('data-drag-time', race(drag.secs));
    });
    var stop = function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag;
      drag = null;
      d.el.classList.remove('is-dragging');
      d.el.removeAttribute('data-drag-time');
      if (isFinite(d.secs)) setGoalFromDrag(d.secs);
    };
    document.addEventListener('pointerup', stop);
    document.addEventListener('pointercancel', stop);
    // Keyboard, the way the mark moves: on the charts (slower higher) up is
    // slower; on the track (slower on the left) right is faster
    document.addEventListener('keydown', function (e) {
      var el = e.target.closest && e.target.closest('[data-goal-drag]');
      if (!el) return;
      var faster = el.getAttribute('data-goal-drag') === 'track' ?
        { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key] :
        { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!faster) return;
      e.preventDefault();
      var now = state.goal !== '' && validEntry(state.goal) ? parse(state.goal) :
        isFinite(state.goalSuggestion) ? state.goalSuggestion : NaN;
      setGoalFromDrag(now - faster * 0.1, el.getAttribute('data-goal-drag'));
    });
  })();

  // Race Goal: Set this goal / Edit goal opens (or closes) its editor, with
  // the cursor in the goal's minutes; Done closes it
  root.addEventListener('click', function (e) {
    var change = e.target.closest('[data-goal-change]'), done = e.target.closest('[data-goal-done]');
    if (!change && !done) return;
    var editor = root.querySelector('[data-goal-editor]');
    editor.hidden = done ? true : !editor.hidden;
    root.querySelector('[data-goal-change]').setAttribute('aria-expanded', String(!editor.hidden));
    if (!editor.hidden) {
      var box = editor.querySelector('[data-time-part="m"]');
      box.focus();
      box.select();
    } else if (done) {
      root.querySelector('[data-goal-change]').focus();
    }
  });

  // Your races: add (Add a Race modal), and show all or fewer
  // Your Races' filters, and Clear (or Show all races, when none match)
  root.addEventListener('change', function (e) {
    var sel = e.target.closest('[data-races-filter]');
    if (!sel) return;
    state.racesFilter[sel.getAttribute('data-races-filter')] = sel.value;
    render();
  });
  root.addEventListener('click', function (e) {
    if (!e.target.closest('[data-races-clear]')) return;
    state.racesFilter = { course: '', stroke: '', distance: '' };
    render();
    root.querySelector('[data-races-filter="course"]').focus();
  });

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-races-toggle]')) {
      state.racesExpanded = !state.racesExpanded;
      render();
      return;
    }
    if (e.target.closest('[data-save-log]')) {
      saveLog(); // renders once saved
      return;
    }
    if (e.target.closest('[data-add-race]')) {
      addRace();
      return;
    }
  });

  // Race History chart: legend pills and zoom. A line can change the
  // columns' heights, so it re-renders all.
  root.addEventListener('click', function (e) {
    var t = e.target;
    var line = t.closest('[data-trend-line]');
    if (line) {
      var lk = line.getAttribute('data-trend-line');
      trend.hidden[lk] = !trend.hidden[lk];
      render();
      var again = root.querySelector('[data-trend-line="' + lk + '"]');
      if (again) again.focus();
      return;
    }
    // Zoom the years, keeping the middle of the view
    var zb = t.closest('[data-zoom]'), zr = trend.zoom.range;
    if (zb && zr) {
      var mid = zr.end - zr.span / 2, how = zb.getAttribute('data-zoom');
      var ns = how === 'in' ? Math.max(zoomMin(), zr.span * ZOOM_STEP) : Math.min(zr.t1 - zr.t0, zr.span / ZOOM_STEP);
      trend.zoom.span = ns >= zr.t1 - zr.t0 - 1 ? null : ns;
      trend.zoom.end = trend.zoom.span ? mid + ns / 2 : null;
      renderTrend();
      return;
    }
  });

  // Drag the zoomed chart sideways (mouse or touch) to move through the
  // years
  (function dragToPan() {
    var chart = root.querySelector('.swim-trend__chart'), drag = null, frame = 0;
    if (!chart) return;
    chart.addEventListener('pointerdown', function (e) {
      var zr = trend.zoom.range;
      if (!zr || !trend.zoom.span || (e.pointerType === 'mouse' && e.button !== 0)) return;
      drag = { x: e.clientX, end: zr.end, perPx: zr.span / (chart.clientWidth * 0.92), id: e.pointerId };
      chart.setPointerCapture(e.pointerId);
      chart.classList.add('is-dragging');
    });
    chart.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var zr = trend.zoom.range, dx = e.clientX - drag.x;
      if (Math.abs(dx) > 3) trend.dragged = true;
      trend.zoom.end = Math.min(zr.t1, Math.max(zr.t0 + zr.span, drag.end - dx * drag.perPx));
      if (!frame) frame = requestAnimationFrame(function () { frame = 0; renderTrend(); });
    });
    var stop = function () {
      if (!drag) return;
      drag = null;
      chart.classList.remove('is-dragging');
    };
    chart.addEventListener('pointerup', stop);
    chart.addEventListener('pointercancel', stop);
  })();

  // Anyone but a logged-in member (a guest, or logged in without a
  // membership) has no race history or log. On Race Tools, the tools that
  // work without one come first: Calculators, then Race Metrics
  var isMember = !!((USERS[SWIMMER] || {}).loggedIn && (USERS[SWIMMER] || {}).membershipTier);
  // Member features (the Workout Library search) and what anyone else sees
  // in their place
  root.querySelectorAll('[data-members-only]').forEach(function (el) { el.hidden = !isMember; });
  root.querySelectorAll('[data-non-members-only]').forEach(function (el) { el.hidden = isMember; });
  // Sign in, beside Join, only for a guest who isn't logged in
  root.querySelectorAll('[data-signed-out-only]').forEach(function (el) { el.hidden = !!(USERS[SWIMMER] || {}).loggedIn; });
  // Anyone else's member cards are grey (race-tools.css)
  root.classList.toggle('swim-deck--guest', !isMember);
  var sectionsBox = root.querySelector('.swim-deck__sections');
  if (!isMember && RACE_PAGE) {
    ['calculators', 'race-planning'].forEach(function (id) {
      sectionsBox.appendChild(document.getElementById(id));
    });
  }
  // On Training Tools (since 2026-12-17), the pace tools that work without
  // a log come first: Pace and calories, then Target Swim Pace, then
  // Training Metrics' grey boxes
  if (!isMember && TRAINING_PAGE) sectionsBox.appendChild(document.getElementById('training-metrics'));

  // The toolbar has no tabs since 2026-10-29. From 2026-10-28 they were
  // icon links to the two pages (PageTabs.njk); before that, section tabs:
  // the chosen section moved to the top (showFirst), Home put them back in
  // page order, and from the stuck toolbar the page glided to it.

  // MOTHBALLED 2026-10-15: the page scrolls naturally. STICKY switches off
  // all the sticky behavior's script: the toolbar's stuck state and shadow,
  // the stuck headings, the tabs following the scroll, the section pager
  // and its panel pins. To restore, set it to true and uncomment the sticky
  // CSS (race-tools.css, marked MOTHBALLED). With the toolbar never
  // stuck, a tab click only reorders the sections (no scroll).
  var STICKY = false;

  // The sticky toolbar's shadow, only while it's stuck: a zero-height marker
  // just above it scrolls out of view exactly when it sticks
  var toolbar = root.querySelector('.swim-deck__toolbar');
  if (STICKY && toolbar && 'IntersectionObserver' in window) {
    var marker = document.createElement('div');
    marker.setAttribute('aria-hidden', 'true');
    toolbar.parentNode.insertBefore(marker, toolbar);
    new IntersectionObserver(function (entries) {
      var e = entries[0];
      toolbar.classList.toggle('is-stuck', !e.isIntersecting && e.boundingClientRect.top < 0);
    }).observe(marker);
  }

  // Back to top: an up triangle before every section's eyebrow, shown on
  // all but the section on top (CSS :first-child, so it follows the ribbon's
  // reordering on its own), scrolling back to the top of the page
  root.querySelectorAll('.swim-deck__section > .swim-deck__eyebrow').forEach(function (eyebrow) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'swim-deck__to-top';
    btn.setAttribute('data-to-top', '');
    btn.setAttribute('aria-label', 'Back to top');
    btn.title = 'Back to top';
    // The triangle is retired (2026-10-15): the button stays, hidden but for
    // the keyboard, and the heading's text still goes back to top
    // btn.innerHTML = '<svg viewBox="0 0 10 8" aria-hidden="true"><path d="M5 0l5 8H0z"/></svg>';
    eyebrow.insertBefore(btn, eyebrow.firstChild);
  });
  // A section heading stuck at the top (tablet and up, CSS sticky) drops its
  // triangle: is-stuck while it sits at its sticky spot, displaced from where
  // it would be in its section
  // The headings' sticky top, as race-tools.css sets it (read, so the CSS
  // stays the one place to change it)
  function stickyTop(heading) {
    return parseFloat(getComputedStyle(heading).top) || 0;
  }
  var stuckFrame = 0;
  function markStuckHeadings() {
    stuckFrame = 0;
    var wide = !window.matchMedia || matchMedia('(min-width: 768px)').matches;
    root.querySelectorAll('.swim-deck__section > .swim-deck__eyebrow').forEach(function (e) {
      // Its top margin collapses outside its section, so the section's top
      // is where it would sit in place
      var natural = e.parentElement.getBoundingClientRect().top, at = stickyTop(e);
      e.classList.toggle('is-stuck', wide && !!e.offsetParent && natural < at - 0.5 && e.getBoundingClientRect().top <= at + 0.5);
    });
    markCurrentTab(wide);
  }

  // The tabs follow the scroll: while the toolbar is stuck, the tab of the
  // section under it (whose heading is stuck there; on phones, the section
  // just under the toolbar) is lit (.is-current, aria-current), in place of
  // the selected one, which stays aria-pressed for what the clicks do.
  // Near the top, the selected tab is lit again.
  function markCurrentTab(wide) {
    var ribbon = root.querySelector('.swim-ribbon');
    if (!ribbon) return;
    var current = null;
    if (toolbar && toolbar.classList.contains('is-stuck')) {
      var sections = Array.prototype.filter.call(sectionsBox.children, function (s) {
        return s.classList.contains('swim-deck__section') && !s.hidden;
      });
      var line = wide && sections[0] ? stickyTop(sections[0].querySelector('.swim-deck__eyebrow')) + 1 : toolbar.offsetHeight + 9;
      // The last section whose top has passed the line (so the gaps between
      // sections keep the one above); at the very bottom of the page, the
      // last section, which may be too short to reach the line
      var atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      var section = atEnd ? sections[sections.length - 1] : null;
      if (!section) sections.forEach(function (s) { if (s.getBoundingClientRect().top <= line) section = s; });
      if (section) current = section.id;
    }
    ribbon.classList.toggle('is-following', !!current);
    ribbon.querySelectorAll('[data-section]').forEach(function (btn) {
      var on = btn.getAttribute('data-section') === current;
      btn.classList.toggle('is-current', on);
      if (on) btn.setAttribute('aria-current', 'true'); else btn.removeAttribute('aria-current');
    });
  }
  if (STICKY) ['scroll', 'resize'].forEach(function (type) {
    window.addEventListener(type, function () {
      if (!stuckFrame) stuckFrame = requestAnimationFrame(function () {
        markStuckHeadings();
        pageOn();
      });
    }, { passive: true });
  });

  // ---------- Section pager (tablet and up) ----------

  // Each section holds still once its heading docks: its panel is pinned
  // (CSS sticky) for the first 100px of scrolling down (--sd-hold, the room
  // at the section's foot). Past that, the page glides on to the next
  // section, its heading docked. Scrolling up is as normal, and the last
  // section scrolls on to the page's foot.
  var PANELS = '.swim-deck__section > .swim-panel';

  // A panel taller than the window would pin with its foot out of sight:
  // it pins this far above the window's foot instead (--sd-pin-top), so
  // it scrolls until all of it has been seen, then holds
  var PIN_FOOT = 16;
  function pinPanels() {
    root.querySelectorAll(PANELS).forEach(function (panel) {
      panel.style.removeProperty('--sd-pin-top');
      var top = parseFloat(getComputedStyle(panel).top) || 0;
      var room = window.innerHeight - PIN_FOOT - panel.offsetHeight;
      if (room < top) panel.style.setProperty('--sd-pin-top', room + 'px');
    });
  }
  if (STICKY) {
    pinPanels();
    window.addEventListener('resize', pinPanels, { passive: true });
  }
  // Panels change height as they fill (rankings loading, Show all races)
  if (STICKY && 'ResizeObserver' in window) {
    var panelSizes = new ResizeObserver(pinPanels);
    root.querySelectorAll(PANELS).forEach(function (panel) { panelSizes.observe(panel); });
  }

  var lastY = window.scrollY;
  var glide = null; // { to, until } while the page glides to a section
  function pageOn() {
    var y = window.scrollY, down = y > lastY;
    lastY = y;
    if (glide) {
      // Landed, or cut short (the reader scrolled meanwhile): paging again
      if (Math.abs(y - glide.to) < 2 || Date.now() > glide.until) glide = null;
      return;
    }
    var wide = !window.matchMedia || matchMedia('(min-width: 768px)').matches;
    if (!down || !wide || !toolbar || !toolbar.classList.contains('is-stuck')) return;
    var sections = Array.prototype.filter.call(sectionsBox.children, function (s) {
      return s.classList.contains('swim-deck__section') && !s.hidden;
    });
    for (var i = 0; i < sections.length - 1; i++) {
      var panel = sections[i].querySelector(':scope > .swim-panel');
      if (!panel) continue;
      var next = sections[i + 1];
      var line = stickyTop(next.querySelector('.swim-deck__eyebrow'));
      var nextTop = next.getBoundingClientRect().top;
      // Past its hold (moving again, above where it pins), and the next
      // section's heading not yet docked
      if (panel.getBoundingClientRect().top < (parseFloat(getComputedStyle(panel).top) || 0) - 1 && nextTop > line + 1) {
        // As the tabs scroll: 1px past, so the heading is stuck
        var to = Math.round(nextTop + y - line + 1);
        var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
        glide = { to: to, until: Date.now() + 1500 };
        window.scrollTo({ top: to, behavior: still ? 'instant' : 'smooth' });
        return;
      }
    }
  }

  // The triangle, or the heading's text beside it while the triangle shows
  // (the button stays the keyboard's way in)
  root.addEventListener('click', function (e) {
    var heading = e.target.closest('.swim-deck__section > .swim-deck__eyebrow');
    var arrow = heading && heading.querySelector('[data-to-top]');
    if (!e.target.closest('[data-to-top]') && !(arrow && arrow.offsetParent)) return;
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: still ? 'instant' : 'smooth' });
  });

  // Keyboard vs. pointer, for focus rings that :focus-visible gets wrong
  // (the Distance selects). On <html>, since the modals sit outside root.
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Tab') document.documentElement.classList.add('swim-keyboard');
  });
  document.addEventListener('pointerdown', function () {
    document.documentElement.classList.remove('swim-keyboard');
  });

  state.races = loadRaces();
  startFromSwimmer();
  render();
  loadLog(); // renders again with your Fitness Log
  // Which rankings exist; the predictor fetches its events' files from there
  fetch(DATA_BASE + 'available.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    .then(function (data) {
      AVAILABLE = (data && data.datasets) || [];
      render();
    });
})();
