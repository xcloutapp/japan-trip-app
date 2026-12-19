// Live wait times for the Tokyo Disney parks, from the free ThemeParks.wiki feed (it lets phones read it directly).
// Fetched when the day planner or Disney Day is open, then every 5 minutes while the app is in front.
// Every ride then shows its "current wait". Only on the park day itself do they also steer the plan
// (as waits "by live feed"; anything typed in later still wins).
import { catalog } from './disney-catalog.js';
import { setLive } from './park.js';

const PARK = { tds: '67b290d5-3478-4f23-b601-2f8fb71ba803', tdl: '3cc919f1-d16d-43e0-8c3f-1dd269bd1a42' };
// Our id: words the feed's name starts with (lower case).
const NAMES = {
  tds: {
    soaring: 'soaring', journey: 'journey to the center', leagues: '20,000 leagues', indy: 'indiana jones', raging: 'raging spirits',
    frozen: 'anna and elsa', rapunzel: 'rapunzel', peterpan: 'peter pan', tinkerbell: 'fairy tinker bell', sindbad: 'sindbad',
    tower: 'tower of terror', toystory: 'toy story mania', steamer: 'disneysea electric railway (american', nemo: 'nemo & friends'
  },
  tdl: {
    beast: 'enchanted tale of beauty', baymax: 'the happy ride with baymax', bigthunder: 'big thunder', splash: 'splash mountain',
    canoes: 'beaver brothers', pirates: 'pirates of the caribbean', jungle: 'jungle cruise', tiki: 'the enchanted tiki room',
    haunted: 'haunted mansion', pooh: 'pooh\'s hunny hunt', peterpan: 'peter pan\'s flight', smallworld: '“it\'s a small world', startours: 'star tours',
    monsters: 'monsters, inc', gadget: 'gadget\'s go coaster'
  }
};
const EVERY = 5 * 60000;
let timer = null;
let busy = false;
let hooked = false;
let on = null; // { park, date, redraw }

function key(park) { return `live-${park}`; }
function load(park) { try { return JSON.parse(localStorage.getItem(key(park)) || 'null'); } catch { return null; } }

// Turn the feed into { ourId: { m, at, by } }. m 999 = closed or down right now.
export function parseLive(park, data, now = Date.now()) {
  const rides = (data.liveData || []).filter((l) => l.entityType === 'ATTRACTION');
  const open = rides.filter((l) => l.status === 'OPERATING').length;
  if (open < rides.length * 0.3) return {}; // the park isn't open yet (or has closed): nothing useful
  const out = {};
  const names = Object.fromEntries(Object.entries(catalog[park] || {}).map(([id, [title]]) => [id, title.toLowerCase().replace(/’/g, "'")]));
  Object.entries({ ...names, ...NAMES[park] }).forEach(([id, start]) => {
    const l = rides.find((r) => (r.name || '').toLowerCase().replace(/’/g, '\'').startsWith(start));
    if (!l) return;
    const fresh = !l.lastUpdated || now - Date.parse(l.lastUpdated) < 90 * 60000;
    if (!fresh && l.status === 'OPERATING') return;
    const w = ((l.queue || {}).STANDBY || {}).waitTime;
    if (l.status === 'DOWN' || l.status === 'CLOSED' || l.status === 'REFURBISHMENT') out[id] = { m: 999, at: now, by: 'live feed' };
    else if (typeof w === 'number') out[id] = { m: w, at: now, by: 'live feed' };
  });
  return out;
}

async function pull(force) {
  if (!on || busy) return;
  const old = load(on.park);
  if (!force && old && Date.now() - old.at < EVERY - 10000) { setLive(on.date, old.waits, on.onDay); return; }
  const request = on;
  busy = true;
  try {
    const res = await fetch(`https://api.themeparks.wiki/v1/entity/${PARK[on.park]}/live`, { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    const waits = parseLive(request.park, await res.json());
    if (on !== request) return;
    localStorage.setItem(key(on.park), JSON.stringify({ at: Date.now(), waits }));
    setLive(on.date, waits, on.onDay);
    if (on.redraw) on.redraw();
  } catch { /* no signal: keep the last ones, they age out by themselves */ }
  finally { busy = false; if (on && on !== request) pull(); }
}

// Call on each draw of the planner or Disney Day, with the date it shows (or none for the next park day).
export function liveFor(T, date, today) {
  const parks = T.parks || {};
  if (!parks[date]) date = Object.keys(parks).sort().find((d) => d >= today);
  const day = parks[date];
  if (!day || !PARK[day.park] || date < today) { stop(); return; }
  if (!on || on.date !== date) {
    on = { park: day.park, date, onDay: date === today };
    const old = load(day.park);
    if (old) setLive(date, old.waits, on.onDay);
    pull();
  }
  if (!timer) {
    timer = setInterval(() => { if (document.visibilityState === 'visible') pull(); }, 60000);
    if (!hooked) { hooked = true; document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pull(); }); }
  }
}
export function liveRedraw(fn) { if (on) on.redraw = fn; }
function stop() { if (timer) clearInterval(timer); timer = null; on = null; }
