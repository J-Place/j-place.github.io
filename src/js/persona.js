// ============================================================
// Who's visiting: the one place the prototype works out its simulated
// visitor. Loaded in <head> on every page (base.njk), right after the
// #site-users-data island, so it runs before every page script; they read
// window.usmsPersona instead of the URL.
//
//   ?swimmerid=<id>   a test swimmer's SwimmerId (a src/_data/users.json
//                     key). Everything else about the visitor (logged in,
//                     membership, tier, club admin, event director, coach,
//                     payment card, log) is on that record, as production
//                     reads it from the member record. "L…" ids are the
//                     non-member club admin and event director.
//   ?swimmerid=null   logged out (the users.json record keyed "null")
//   ?user=<key>       the old persona keys, kept as an alias for old links
//
// Order: the URL, then the swimmer saved for the tab
// (sessionStorage.activeUser), then the page's own swimmerId (frontmatter).
// A pinned page (pinSwimmer frontmatter) skips the saved swimmer. The test
// swimmers and their use cases: docs/test-swimmers.md.
// ============================================================
(function () {
  'use strict';
  var STORAGE_KEY = 'activeUser';

  // Retired persona keys (2026-12-28) → their test swimmer
  var ALIASES = {
    NEW: 'null',
    NEW01: 'VE5DG',
    NONMEMBER: 'VE5DG',
    STNDRD: '9EEH3',
    EVTLIC: 'ZH4RG',
    YRPLUS: 'Z5NHV',
    YRPLIC: 'Z34YE',
    COACH: 'F4935',
    NOFLOG: 'KMFW5',
    CLBADM: 'LZ9JG',
    CLUBADMINONLY: 'LZ9JG'
  };

  var island = document.getElementById('site-users-data');
  var users = {};
  try { users = JSON.parse(island.textContent).users || {}; } catch {}

  function known(id) {
    if (id == null || id === '') return null;
    var key = Object.prototype.hasOwnProperty.call(ALIASES, id) ? ALIASES[id] : id;
    return Object.prototype.hasOwnProperty.call(users, key) ? key : null;
  }

  var params = new URLSearchParams(window.location.search);
  var fromUrl = known(params.has('swimmerid') ? params.get('swimmerid') : params.get('user'));
  var pinned = !!(island && island.hasAttribute('data-pin-default'));
  var saved = null;
  try { saved = known(sessionStorage.getItem(STORAGE_KEY)); } catch {}
  var fallback = known(island && island.getAttribute('data-default-swimmer'));

  var id = null, source = 'none';
  if (fromUrl) { id = fromUrl; source = 'url'; }
  else if (saved && !pinned) { id = saved; source = 'saved'; }
  else if (fallback) { id = fallback; source = 'default'; }

  if (source === 'url') {
    try { sessionStorage.setItem(STORAGE_KEY, id); } catch {}
  }

  var user = id ? users[id] : null;
  window.usmsPersona = {
    // the users.json key ("null" when logged out), or null when the page
    // names no swimmer and none was chosen
    id: id,
    user: user,
    source: source,
    loggedIn: !!(user && user.loggedIn === true),
    // A current membership: production's Registered, Renewed or Returned
    // status. The prototype's records carry a membershipTier only while the
    // membership is current, so the tier is the test, everywhere.
    isMember: !!(user && user.loggedIn === true && user.membershipTier)
  };
})();
