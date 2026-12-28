// Mounts the Swim Tools app's views on this site's host pages
// (data-usms-component="SwimTools"), with what Sitecore will know in
// production and this prototype knows from its personas:
//   - who's visiting: the test swimmer persona.js works out (?swimmerid=,
//     then sessionStorage.activeUser, then the page's default)
//   - where Add to Log goes: the persona's Fitness Log, through the FLOG
//     API (api/flog/, docs/flog-mockup.md) on this site, or on Netlify
//     from GitHub Pages, as src/js/flog/flog-api.js calls it; so a logged
//     workout shows in FLOG and in Training Tools' Training Metrics
//   - where data comes from: the static copy synced into /data/swim-tools/
//     (the app's static adapter), or, with ?swimtools=api, the app's own
//     server on localhost:3000 (next dev in ~/dev/usms/swim-tools), kept for
//     the tab in sessionStorage like the other pins
(function () {
  'use strict';

  var LOGIN_URL = '/account/myusmslogin';
  // Where a non-member joins (Workout Generator's members call to action)
  var JOIN_URL = '/join-usms/membership-comparison.html';
  var API_URL = 'http://localhost:3000';
  var FLOG_API = (location.hostname === 'j-place.github.io' ? 'https://usms-mockup.netlify.app' : '') + '/api/flog';

  function users() {
    var el = document.getElementById('site-users-data');
    try { return JSON.parse(el.textContent).users; } catch { return {}; }
  }

  function persona(all, fallback) {
    var id = (window.usmsPersona || {}).id;
    return id && all[id] ? id : fallback;
  }

  function adapter() {
    var pinned = new URLSearchParams(location.search).get('swimtools');
    try {
      if (pinned) sessionStorage.setItem('swimToolsAdapter', pinned);
      return sessionStorage.getItem('swimToolsAdapter') || 'static';
    } catch {
      return pinned || 'static';
    }
  }

  // The prototype's persona facts as Swim Tools' visitor status. A member
  // is someone with a membership tier, as race-tools.js decides it: a
  // SwimmerId alone (NEW01) isn't a membership (2026-12-28)
  function status(user) {
    if (!user || user.loggedIn !== true) return 'anonymous';
    return user.membershipTier ? 'member' : 'nonmember';
  }

  function mountAll() {
    if (!window.SwimTools) return;
    var all = users();
    document.querySelectorAll('[data-usms-component="SwimTools"]:not([data-props])').forEach(function (el) {
      var id = persona(all, el.dataset.defaultPersona);
      var visitor = { status: status(all[id]), persona: id };
      var data = adapter() === 'api'
        ? { adapter: 'api', apiUrl: API_URL, persona: id }
        : { adapter: 'static', dataUrl: '/data/swim-tools', visitor: visitor, loginUrl: LOGIN_URL, joinUrl: JOIN_URL, flogApi: FLOG_API };
      window.SwimTools.mount(el, { view: el.dataset.view, data: data });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountAll);
  else mountAll();
})();
