// scripts/test-swimmers.js
// Writes the test swimmers spreadsheet from the data itself, so it can't
// drift: docs/test-swimmers.csv (opens in Excel or Google Sheets) and the
// table in docs/test-swimmers.md, between its BEGIN/END markers.
//
// Usage: npm run personas:sheet
//
// One row per src/_data/users.json record: its ?swimmerid= value, its
// testCase, and the facts pages read from it. Club admin comes from the club
// side (clubsLocal.json contact.userKey / adminUserKeys), as production
// looks it up; race history from raceHistory.json; the log from the FLOG
// seed rule (scripts/flog-seed.js).

'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const users = require(path.join(root, 'src/_data/users.json'));
const clubs = require(path.join(root, 'src/_data/clubsLocal.json')).clubs;
const history = require(path.join(root, 'src/_data/raceHistory.json'));

const TIERS = {
  usmsStandard: 'Standard',
  usmsStandardEventLicense: 'Standard',
  usmsPlus: 'Plus',
  usmsYearPlus: 'Year Plus',
  usmsYearPlusEventLicense: 'Year Plus'
};

function clubsAdministered(id) {
  return Object.keys(clubs).filter(abbr => {
    const c = clubs[abbr];
    return (c.contact && c.contact.userKey === id) || (c.adminUserKeys || []).includes(id);
  });
}

const yes = b => (b ? 'Yes' : 'No');

function row(id, u) {
  const member = !!(u.loggedIn && u.membershipTier);
  const admin = clubsAdministered(id);
  const coach = u.coachCertification ? 'Certified' : u.coachSelfIdentified ? 'Self-identified' : 'No';
  const log = !member ? 'No (not a member)' : u.flogLog === false ? 'Empty'
    : u.flogStopDaysAgo ? `Older swims only (last ${u.flogStopDaysAgo}+ days ago)` : 'Sample swims, up to yesterday';
  return {
    'SwimmerId': id,
    'URL': `?swimmerid=${id}`,
    'Use case': u.testCase || '',
    'Name': u.loggedIn ? [u.firstName, u.lastName].filter(Boolean).join(' ') : '',
    'Logged in': yes(u.loggedIn),
    'Membership status': u.membershipStatus || (u.loggedIn ? 'None (non-member)' : ''),
    'Current member': yes(member),
    'Tier': TIERS[u.membershipTier] || '',
    'Event license': u.membershipTier ? yes(/EventLicense$/.test(u.membershipTier)) : '',
    'Club admin': admin.length ? admin.join(', ') : 'No',
    'Event director': yes(u.eventDirector),
    'Coach': coach,
    'Payment card expired': yes(u.cardExpired),
    'Race history': yes(((history.swimmers || {})[id] || {}).races && history.swimmers[id].races.length),
    'Fitness Log': log,
    'Swim Tools': member ? 'Full tools' : u.loggedIn ? 'Preview with Join' : 'Preview with Log in'
  };
}

const rows = Object.entries(users).map(([id, u]) => row(id, u));
const cols = Object.keys(rows[0]);

const csvCell = v => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const csv = [cols, ...rows.map(r => cols.map(c => r[c]))].map(line => line.map(csvCell).join(',')).join('\n') + '\n';
fs.writeFileSync(path.join(root, 'docs/test-swimmers.csv'), csv);

const mdCell = v => String(v).replace(/\|/g, '\\|');
const md = [
  `| ${cols.join(' | ')} |`,
  `|${cols.map(() => '---').join('|')}|`,
  ...rows.map(r => `| ${cols.map(c => mdCell(c === 'SwimmerId' || c === 'URL' ? '`' + r[c] + '`' : r[c])).join(' | ')} |`)
].join('\n');
const docPath = path.join(root, 'docs/test-swimmers.md');
const doc = fs.readFileSync(docPath, 'utf8');
const begin = '<!-- BEGIN test-swimmers (npm run personas:sheet) -->';
const end = '<!-- END test-swimmers -->';
const i = doc.indexOf(begin), j = doc.indexOf(end);
if (i < 0 || j < 0) throw new Error('docs/test-swimmers.md: BEGIN/END markers missing');
fs.writeFileSync(docPath, doc.slice(0, i + begin.length) + '\n' + md + '\n' + doc.slice(j));

console.log(`Wrote docs/test-swimmers.csv and the table in docs/test-swimmers.md: ${rows.length} test swimmers`);
