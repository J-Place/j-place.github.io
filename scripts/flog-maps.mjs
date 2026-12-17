// scripts/flog-maps.mjs
// Writes src/js/flog/challenge-maps.js: the maps on the FLOG mockup's
// challenge cards (Events): the Nile, the Atlantic and the globe, as SVG
// path data. Each has its route (the swim, start to finish) as a polyline,
// and the route's point at every whole percent, so app.js can draw the
// part swum (a line through those points) and its marker without measuring
// anything in the browser.
//
// Coastlines are Natural Earth's (public domain) via the world-atlas
// package. The Nile, its lakes and the Blue Nile, and the Atlantic route's
// ends, are hand-placed waypoints below, so the maps are a simplified
// picture, not survey-accurate.
//
// The map packages aren't the site's dependencies. Install them anywhere
// and point at that folder:
//   mkdir -p /tmp/flog-maps && cd /tmp/flog-maps && npm init -y &&
//   npm i world-atlas@2 topojson-client@3 d3-geo@3
//   FLOG_MAPS_DEPS=/tmp/flog-maps node scripts/flog-maps.mjs
// Same inputs, same file.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const deps = process.env.FLOG_MAPS_DEPS;
if (!deps) {
  console.error('Set FLOG_MAPS_DEPS to a folder with world-atlas, topojson-client and d3-geo installed (see the header).');
  process.exit(1);
}
const req = createRequire(path.join(deps, 'package.json'));
const load = name => import(pathToFileURL(req.resolve(name)).href);
const d3 = await load('d3-geo');
const topojson = await load('topojson-client');
const atlas = file => JSON.parse(fs.readFileSync(path.join(deps, 'node_modules/world-atlas', file), 'utf8'));
const land50 = topojson.feature(atlas('land-50m.json'), atlas('land-50m.json').objects.land);
const land110 = topojson.feature(atlas('land-110m.json'), atlas('land-110m.json').objects.land);

const r1 = n => Math.round(n * 10) / 10;

// A smooth line through projected waypoints (Catmull-Rom), as dense points
function smooth(pts, steps = 12) {
  const out = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([0, 1].map(k => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  return out;
}

function lineD(pts) {
  return 'M' + pts.map(p => r1(p[0]) + ',' + r1(p[1])).join('L');
}

// The point at each whole percent along a polyline: 101 [x, y]
function percents(pts) {
  const lens = [0];
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = lens[lens.length - 1];
  const marks = [];
  let j = 1;
  for (let p = 0; p <= 100; p++) {
    const at = total * p / 100;
    while (j < pts.length - 1 && lens[j] < at) j++;
    const f = (at - lens[j - 1]) / (lens[j] - lens[j - 1] || 1);
    marks.push([r1(pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * f), r1(pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * f)]);
  }
  return marks;
}

// A regional map, square (since 2026-12-17, so the Nile and the Atlantic
// match): Mercator with [west, south, east, north] fitted inside a w × w
// square and centred, the map filling the rest of the square around it
function region(bounds, w) {
  const [west, south, east, north] = bounds;
  const box = { type: 'Polygon', coordinates: [[[west, south], [west, north], [east, north], [east, south], [west, south]]] };
  const p = d3.geoMercator().fitSize([w, w], box).clipExtent([[0, 0], [w, w]]);
  return { p, w, h: w, path: d3.geoPath(p).digits(1) };
}

// ---------- The Nile: from the Kagera's source to the Mediterranean ----------

const NILE = [
  [29.6, -2.9], [30.4, -2.0], [30.8, -1.4], [31.4, -1.1], [31.8, -0.95], // Kagera into Lake Victoria
  [32.6, -0.3], [33.2, 0.4], // across the lake to Jinja
  [33.0, 1.5], [32.3, 2.2], [31.5, 2.5], // Lake Kyoga to Lake Albert
  [32.1, 3.6], [31.6, 4.85], [31.55, 6.2], [30.9, 8.0], [30.4, 9.5], // Nimule, Juba, Bor, the Sudd
  [31.65, 9.55], [32.2, 11.2], [32.65, 13.2], [32.55, 15.6], // Malakal, Kosti, Khartoum
  [33.4, 16.7], [33.98, 17.7], [33.3, 19.5], [31.8, 18.5], [30.5, 19.2], [30.4, 19.8], // the great bend
  [31.35, 21.8], [31.6, 22.4], [32.9, 24.1], [32.65, 25.7], [32.7, 26.2], [32.25, 26.05], // Lake Nasser to Qena
  [31.2, 27.2], [30.75, 28.1], [31.25, 30.05], [30.4, 31.45] // Asyut, Cairo, the delta at Rosetta
];
const BLUE_NILE = [[37.3, 12.0], [37.6, 11.0], [38.0, 10.2], [36.5, 10.1], [35.0, 10.8], [34.3, 11.6], [33.6, 13.2], [32.55, 15.6]];
const LAKES = [
  // Victoria
  [[31.6, -1.5], [31.8, -0.4], [32.3, 0.1], [33.2, 0.4], [33.9, 0.1], [34.1, -0.3], [34.7, -0.4], [34.0, -1.0], [33.9, -2.0], [33.2, -2.6], [32.6, -2.5], [31.9, -2.3], [31.6, -1.5]],
  // Albert
  [[30.5, 1.1], [30.9, 1.7], [31.3, 2.3], [31.45, 2.0], [31.0, 1.3], [30.5, 1.1]],
  // Tana
  [[37.0, 11.7], [37.1, 12.2], [37.4, 12.3], [37.6, 12.0], [37.4, 11.6], [37.0, 11.7]],
  // Nasser
  [[31.3, 21.7], [31.6, 22.6], [32.4, 23.2], [32.9, 24.0], [32.95, 23.8], [32.5, 23.0], [31.8, 22.3], [31.3, 21.7]]
];

function nile() {
  const m = region([22, -4.5, 42, 33], 320);
  const route = smooth(NILE.map(m.p));
  const lakes = { type: 'MultiPolygon', coordinates: LAKES.map(l => [l]) };
  return {
    viewBox: '0 0 ' + m.w + ' ' + m.h,
    land: m.path(land50),
    lakes: m.path(lakes),
    rivers: lineD(smooth(BLUE_NILE.map(m.p))),
    route: lineD(route),
    marks: percents(route)
  };
}

// ---------- The Atlantic: Cape Cod to Lisbon, a great circle ----------

function atlantic() {
  const m = region([-82, 22, 4, 58], 320);
  const from = [-69.95, 41.68];
  const to = [-9.4, 38.7];
  const arc = d3.geoInterpolate(from, to);
  const route = [];
  for (let i = 0; i <= 120; i++) route.push(m.p(arc(i / 120)));
  return {
    viewBox: '0 0 ' + m.w + ' ' + m.h,
    land: m.path(land110),
    route: lineD(route),
    marks: percents(route)
  };
}

// ---------- Around the world: the equator, on a tilted globe ----------

// Seen from 20°N over the Atlantic, so the equator is an ellipse below the
// middle. The swim starts at the globe's left edge and heads east across the
// front (0–50%), then round the back (50–100%), drawn as if seen through.
function world() {
  const size = 220;
  const centerLon = -40;
  const p = d3.geoOrthographic().rotate([-centerLon, -20]).fitExtent([[6, 6], [size - 6, size - 6]], { type: 'Sphere' });
  const path = d3.geoPath(p).digits(1);
  const ring = [];
  for (let i = 0; i <= 360; i += 2) ring.push(p([centerLon - 90 + i, 0]));
  const front = ring.slice(0, 91);
  const back = ring.slice(90);
  return {
    viewBox: '0 0 ' + size + ' ' + size,
    sphere: path({ type: 'Sphere' }),
    land: path(land110),
    graticule: path(d3.geoGraticule().step([30, 30])()),
    route: lineD(front),
    routeBack: lineD(back),
    marks: percents(front).filter((_, i) => i % 2 === 0).concat(percents(back).filter((_, i) => i % 2 === 0).slice(1))
  };
}

const maps = { nile: nile(), atlantic: atlantic(), world: world() };
const out = path.join(root, 'src/js/flog/challenge-maps.js');
fs.writeFileSync(out,
  '// Generated by scripts/flog-maps.mjs: don\'t edit. The challenge maps on\n' +
  '// Events, as SVG path data (Natural Earth coastlines, public domain).\n' +
  'window.FlogChallengeMaps = ' + JSON.stringify(maps) + ';\n');
console.log('Wrote ' + path.relative(root, out) + ' (' + Math.round(fs.statSync(out).size / 1024) + ' KB)');
