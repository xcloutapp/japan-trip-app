// Park day planner: #/park/<date>
// The family's list of rides and shows for a theme park day, with booked times, Express rides and
// wait times anyone can type in. From that, simple rules work out "do this next" and a best-guess
// plan for the rest of the day. Everything is shared, so a change on one phone shows on all of them.
// The thinking happens on the phone (no internet needed). "Copy for Claude" copies where we're at
// as text, for a second opinion.
import * as S from './shared.js';
import { fastPlan } from './disney-fastpass.js';

/* ---------- the parks: areas, walking and rides ---------- */
// Areas sit on a rough grid measured in walking minutes, so walking time = distance + 2.
// These are approximate, good enough to choose between nearby and far away.
const PARKS = {
  usj: {
    name: 'Universal Studios Japan',
    fast: 'Express',
    app: 'USJ app',
    zones: {
      hollywood: ['Hollywood (by the gates)', '🎬', 0, 0],
      minion: ['Minion Park', '🍌', -3, 2],
      snw: ['Super Nintendo World', '🍄', -4, 6],
      wonderland: ['Universal Wonderland', '🎈', 4, 1],
      newyork: ['New York', '🗽', 2, 4],
      sanfran: ['San Francisco', '🌉', 4, 7],
      jurassic: ['Jurassic Park', '🦖', 5, 11],
      amity: ['Amity Village', '🦈', 1, 10],
      waterworld: ['WaterWorld', '🌊', -1, 12],
      hp: ['Harry Potter', '⚡', 3, 13]
    },
    // id: [name, area, kind, usual waits [before 11am, 11-2, 2-5, after 5], minutes it takes, note]
    things: {
      'minion-villain': ['Minion Villain-Con Mission', 'minion', 'ride', [40, 60, 60, 40], 8, 'Shoot the targets, family score battle'],
      'minion-mayhem': ['Minion Mayhem', 'minion', 'ride', [30, 50, 50, 30], 10, 'Screen ride, can upset motion-sick tummies'],
      'freeze-ray': ['Freeze Ray Sliders', 'minion', 'ride', [20, 40, 40, 20], 5, ''],
      'hollywood-dream': ['Hollywood Dream (coaster)', 'hollywood', 'ride', [60, 100, 100, 70], 5, 'Big coaster, pick your own music'],
      backdrop: ['Hollywood Dream Backdrop (backwards)', 'hollywood', 'ride', [50, 80, 80, 60], 5, 'Scarier, runs backwards'],
      'space-fantasy': ['Space Fantasy', 'hollywood', 'ride', [30, 50, 50, 40], 6, 'Spinning indoor coaster'],
      'flying-dino': ['The Flying Dinosaur', 'jurassic', 'ride', [60, 110, 110, 80], 5, 'The biggest thrill in the park'],
      jurassic: ['Jurassic Park: The Ride', 'jurassic', 'ride', [30, 60, 60, 40], 10, 'Big drop, you may get wet'],
      jaws: ['JAWS', 'amity', 'ride', [20, 50, 50, 30], 10, 'Boat ride with a funny guide'],
      waterworld: ['WaterWorld show', 'waterworld', 'show', [20, 20, 20, 20], 20, 'Sit back from the front rows in winter'],
      forbidden: ['Harry Potter and the Forbidden Journey', 'hp', 'ride', [30, 70, 70, 40], 8, 'Bad for motion sickness'],
      hippogriff: ['Flight of the Hippogriff', 'hp', 'ride', [30, 60, 60, 40], 3, 'Small family coaster'],
      ollivanders: ['Ollivanders wand show', 'hp', 'other', [15, 40, 40, 20], 10, ''],
      butterbeer: ['Butterbeer and wands', 'hp', 'food', [10, 25, 25, 15], 20, 'Wands do magic at spots around Hogsmeade'],
      'three-broomsticks': ['Lunch at the Three Broomsticks', 'hp', 'food', [10, 40, 25, 20], 40, ''],
      'hogwarts-night': ['Hogwarts castle light show', 'hp', 'show', [15, 15, 15, 15], 10, 'Set the time from the USJ app'],
      'snw-entry': ['Enter Super Nintendo World', 'snw', 'entry', [5, 5, 5, 5], 5, 'Have the timed entry ready in the USJ app'],
      'mine-cart': ['Mine-Cart Madness', 'snw', 'ride', [150, 200, 200, 150], 5, 'Longest queue in the park. Try the Single Rider line'],
      'mario-kart': ['Mario Kart: Koopa\'s Challenge', 'snw', 'ride', [70, 120, 120, 90], 10, ''],
      yoshi: ['Yoshi\'s Adventure', 'snw', 'ride', [40, 70, 70, 50], 6, ''],
      'power-up': ['Power-Up Band games', 'snw', 'other', [0, 0, 0, 0], 30, 'Punch blocks and play key challenges'],
      kinopio: ['Snack at Kinopio\'s Cafe', 'snw', 'food', [20, 40, 40, 30], 30, ''],
      snoopy: ['Snoopy\'s Flying Ace Adventure', 'wonderland', 'ride', [20, 40, 40, 20], 4, ''],
      parade: ['NO LIMIT! Parade', 'newyork', 'show', [15, 15, 15, 15], 40, 'Watch from the street'],
      'light-up': ['Light Up the Night (Christmas show)', 'newyork', 'show', [20, 20, 20, 20], 30, 'Gramercy Park. Set the time from the USJ app'],
      'joy-lights': ['The Joy of Lights', 'newyork', 'show', [10, 10, 10, 10], 10, 'Gramercy Park'],
      dinner: ['Dinner', 'newyork', 'food', [15, 30, 30, 30], 45, ''],
      shops: ['Shopping and souvenirs', 'hollywood', 'other', [0, 0, 0, 0], 30, '']
    }
  },
  tds: {
    name: 'Tokyo DisneySea',
    fast: 'Premier Access',
    app: 'Tokyo Disney Resort app',
    zones: {
      harbor: ['Mediterranean Harbor (by the gates)', '⛵', 0, 0],
      american: ['American Waterfront', '🗽', 5, 3],
      discovery: ['Port Discovery', '⚡', 8, 7],
      lostriver: ['Lost River Delta', '🗿', 5, 11],
      fantasy: ['Fantasy Springs', '❄️', 1, 15],
      arabian: ['Arabian Coast', '🧞', -3, 12],
      mermaid: ['Mermaid Lagoon', '🧜', -6, 10],
      mysterious: ['Mysterious Island (volcano)', '🌋', 0, 7]
    },
    things: {
      soaring: ['Soaring: Fantastic Flight', 'harbor', 'ride', [150, 170, 160, 110], 10, 'Flying over the world. Calm, everyone can do it'],
      fortress: ['Fortress Explorations', 'harbor', 'other', [0, 0, 0, 0], 20, 'Explore the fort and ship, no queue'],
      journey: ['Journey to the Center of the Earth', 'mysterious', 'ride', [90, 100, 95, 65], 5, 'Dark ride then a fast burst out of the volcano'],
      leagues: ['20,000 Leagues Under the Sea', 'mysterious', 'ride', [20, 20, 20, 15], 8, 'Gentle submarine ride'],
      gyoza: ['Gyoza dog snack (Nautilus Galley)', 'mysterious', 'food', [10, 20, 20, 10], 15, 'Famous DisneySea snack'],
      indy: ['Indiana Jones Adventure', 'lostriver', 'ride', [135, 155, 145, 100], 6, 'Bumpy jeep ride, big favourite'],
      raging: ['Raging Spirits (coaster with a loop)', 'lostriver', 'ride', [45, 50, 50, 35], 3, 'Short coaster, goes upside down'],
      frozen: ['Anna and Elsa\'s Frozen Journey', 'fantasy', 'ride', [120, 150, 140, 90], 8, 'Boat ride. Buy Premier Access first thing'],
      rapunzel: ['Rapunzel\'s Lantern Festival', 'fantasy', 'ride', [60, 70, 65, 45], 5, 'Short, pretty boat ride'],
      peterpan: ['Peter Pan\'s Never Land Adventure', 'fantasy', 'ride', [60, 70, 65, 45], 8, '3D flying ride. Queue is shorter late at night'],
      tinkerbell: ['Fairy Tinker Bell\'s Busy Buggies', 'fantasy', 'ride', [30, 35, 30, 20], 4, 'Small, for little ones'],
      sindbad: ['Sindbad\'s Storybook Voyage', 'arabian', 'ride', [5, 5, 5, 5], 10, 'Gentle boat ride with a catchy song'],
      genie: ['Genie lamp carousel and Arabian Coast', 'arabian', 'other', [5, 10, 10, 5], 15, ''],
      mermaid: ['Mermaid Lagoon (indoor, warm)', 'mermaid', 'other', [0, 0, 0, 0], 20, 'Good place to warm up'],
      tower: ['Tower of Terror', 'american', 'ride', [150, 170, 160, 110], 8, 'Big drops in the dark. Brave ones'],
      toystory: ['Toy Story Mania!', 'american', 'ride', [135, 155, 145, 100], 8, 'Shooting game, family score battle'],
      steamer: ['DisneySea Electric Railway', 'american', 'ride', [5, 5, 5, 5], 6, 'Train to Port Discovery, rests the legs'],
      nemo: ['Nemo & Friends SeaRider', 'discovery', 'ride', [10, 15, 10, 10], 8, 'Screen ride, can upset motion-sick tummies'],
      jubilee: ['Sparkling Jubilee Celebration (harbor show)', 'harbor', 'show', [15, 15, 15, 15], 25, '25th birthday show on the water'],
      christmas: ['Disney Christmas Greeting (harbor)', 'harbor', 'show', [15, 15, 15, 15], 20, 'Christmas show on the water'],
      believe: ['Believe! Sea of Dreams (night show)', 'harbor', 'show', [30, 30, 30, 30], 30, 'Big night show on the harbor. Get a spot 30 min early'],
      projection: ['Sparkling Jubilee Night projection', 'harbor', 'show', [10, 10, 10, 10], 10, ''],
      lunch: ['Lunch', 'american', 'food', [15, 30, 30, 30], 45, 'Mobile order in the Tokyo Disney Resort app saves queueing'],
      dinner: ['Dinner', 'american', 'food', [15, 30, 30, 30], 45, 'Mobile order in the app saves queueing'],
      shops: ['Shopping (Duffy, Christmas souvenirs)', 'harbor', 'other', [0, 0, 0, 0], 30, 'Leave until the end so we don\'t carry bags']
    }
  },
  tdl: {
    name: 'Tokyo Disneyland',
    fast: 'Premier Access',
    app: 'Tokyo Disney Resort app',
    zones: {
      bazaar: ['World Bazaar (by the gates)', '🏪', 0, 0],
      adventure: ['Adventureland', '🌴', -4, 4],
      western: ['Westernland', '🤠', -7, 7],
      critter: ['Critter Country', '🦫', -9, 10],
      fantasy: ['Fantasyland (castle)', '🏰', 0, 7],
      beauty: ['Beauty and the Beast area', '🌹', 3, 11],
      toontown: ['Toontown', '🎈', 6, 13],
      tomorrow: ['Tomorrowland', '🚀', 5, 4]
    },
    things: {
      beast: ['Enchanted Tale of Beauty and the Beast', 'beauty', 'ride', [120, 135, 130, 90], 9, 'The best ride in the park. Buy Premier Access first thing'],
      baymax: ['The Happy Ride with Baymax', 'beauty', 'ride', [120, 135, 130, 90], 3, 'Fun, loud, whippy spinning ride'],
      bigthunder: ['Big Thunder Mountain', 'western', 'ride', [90, 100, 95, 65], 5, 'Runaway mine train coaster'],
      splash: ['Splash Mountain', 'critter', 'ride', [60, 70, 65, 45], 10, 'Big drop, front seats get wet. Ride in the warm middle of the day'],
      canoes: ['Beaver Brothers Explorer Canoes', 'critter', 'ride', [5, 10, 10, 0], 10, 'You paddle! Closes early'],
      pirates: ['Pirates of the Caribbean', 'adventure', 'ride', [20, 20, 20, 15], 15, 'Classic boat ride'],
      jungle: ['Jungle Cruise', 'adventure', 'ride', [10, 15, 10, 10], 10, 'Funny boat ride, better after dark'],
      tiki: ['Enchanted Tiki Room (sit and warm up)', 'adventure', 'show', [10, 10, 10, 10], 15, ''],
      haunted: ['Haunted Mansion (Christmas version)', 'fantasy', 'ride', [60, 70, 65, 45], 15, 'Nightmare Before Christmas makeover'],
      pooh: ['Pooh\'s Hunny Hunt', 'fantasy', 'ride', [50, 60, 55, 40], 5, 'Trackless ride, everyone loves it'],
      peterpan: ['Peter Pan\'s Flight', 'fantasy', 'ride', [30, 35, 30, 20], 3, ''],
      smallworld: ['it\'s a small world (Christmas)', 'fantasy', 'ride', [5, 5, 5, 5], 10, 'Christmas songs'],
      castle: ['Photos at Cinderella Castle', 'fantasy', 'other', [0, 0, 0, 0], 15, ''],
      startours: ['Star Tours', 'tomorrow', 'ride', [5, 5, 5, 5], 7, 'Motion simulator, skip if queasy'],
      monsters: ['Monsters, Inc. Ride & Go Seek!', 'tomorrow', 'ride', [60, 70, 65, 45], 8, 'Torch tag game'],
      gadget: ['Gadget\'s Go Coaster', 'toontown', 'ride', [10, 10, 10, 5], 2, 'Tiny coaster, a laugh'],
      xmasparade: ['Toys Wondrous Christmas! (parade)', 'bazaar', 'show', [30, 30, 30, 30], 40, 'Christmas parade, only this season'],
      harmony: ['Disney Harmony in Color (parade)', 'bazaar', 'show', [20, 20, 20, 20], 40, 'Rides are quieter while it runs'],
      electrical: ['Electrical Parade Dreamlights', 'bazaar', 'show', [30, 30, 30, 30], 45, 'The night parade, lit up. Get a spot 30 min early'],
      fireworks: ['Starbright Christmas fireworks', 'fantasy', 'show', [10, 10, 10, 10], 5, 'Short. Easier to see away from the castle front'],
      popcorn: ['Popcorn bucket hunt', 'adventure', 'food', [15, 20, 20, 15], 15, 'Each cart has a different flavour'],
      lunch: ['Lunch', 'tomorrow', 'food', [15, 30, 30, 30], 45, 'Mobile order in the Tokyo Disney Resort app saves queueing'],
      dinner: ['Dinner', 'bazaar', 'food', [15, 30, 30, 30], 45, 'Mobile order in the app saves queueing'],
      shops: ['Shopping on World Bazaar', 'bazaar', 'other', [0, 0, 0, 0], 30, 'Leave until the end so we don\'t carry bags']
    }
  }
};

const KIND = { ride: '🎢', show: '🎭', food: '🍔', entry: '🎟️', other: '⭐' };
const WEIGHT = { must: 100, want: 60, maybe: 25 };
const PRI = [['must', 'Must do'], ['want', 'Want to'], ['maybe', 'Maybe']];
const FRESH = 45; // a typed-in wait is trusted for this many minutes
const XP_WAIT = 10; // Express / Premier Access queue
let FAST = 'Express'; // what this park calls its paid short queue

/* ---------- time helpers (minutes after midnight) ---------- */
export const toMin = (s) => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
export const clock = (m) => { m = Math.round(m); const h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`; };
const period = (m) => (m < 660 ? 0 : m < 840 ? 1 : m < 1020 ? 2 : 3);
const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };

function nowMin() {
  const q = new URLSearchParams(location.search).get('time');
  if (q && toMin(q) !== null) return toMin(q);
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

/* ---------- the day's list: trip plan + the family's changes ---------- */
export const parkDays = (T) => Object.keys(T.parks || {}).sort();
const dayInfo = (T, date) => (T.parks || {})[date];

function readItems(T, date) {
  const day = dayInfo(T, date);
  const P = PARKS[day.park];
  const st = S.park(date);
  const out = new Map();
  (day.items || []).forEach((x) => out.set(x.id, { ...x }));
  Object.entries(st.i || {}).forEach(([id, raw]) => {
    if (!raw) { out.delete(id); return; }
    try { out.set(id, { ...(out.get(id) || {}), ...JSON.parse(raw), id }); } catch { /* ignore a bad row */ }
  });
  return [...out.values()].map((x) => {
    const c = P.things[x.cat || x.id] || [];
    return {
      id: x.id, cat: x.cat || (P.things[x.id] ? x.id : ''), t: x.t || c[0] || 'Something',
      z: x.z || c[1] || Object.keys(P.zones)[0], k: x.k || c[2] || 'other', usual: c[3] || [20, 30, 30, 20], d: x.d || c[4] || 15,
      note: x.n !== undefined ? x.n : c[5] || '', p: x.p || 'want', at: x.at || '', win: x.win || '', from: x.from || '', to: x.to || '',
      xp: !!x.xp, booked: !!x.booked, after: x.after || '', st: x.st || '', who: x.who || '', o: x.o || 0
    };
  });
}

// Disney days: plan the fast passes we haven't bought yet as if we buy each one at its planned time,
// with a return time about an hour later. Only for planning; nothing is saved.
function withFast(T, date, items) {
  const day = dayInfo(T, date);
  if (!day || !['tds', 'tdl'].includes(day.park)) return items;
  const opens = toMin(day.open) || 540;
  const fp = fastPlan(day.park, items, S.park(date).m || {}, opens);
  const buy = new Map(fp.plan.filter((r) => !r.got && r.buyAt != null).map((r) => [r.x.id, r.buyAt]));
  const got = new Set(fp.plan.filter((r) => r.got).map((r) => r.x.id));
  return items.map((x) => (buy.has(x.id) && !x.booked && !x.st ? { ...x, xp: true, at: '', win: '', from: hhmm(buy.get(x.id) + 60), fpBuy: buy.get(x.id) }
    // A fast pass time guessed before the day (not bought yet): drop it, so the ride is just on our list.
    : x.xp && !x.booked && !got.has(x.id) ? { ...x, xp: false, at: '', win: '' } : x));
}

// Live waits from the parks' feed (js/live.js), per date. A wait someone typed in more recently wins.
const LIVE = {}; // steer the plan (park day only)
const NOW = {};  // shown as "current wait" (any day the park is open)
export function setLive(date, waits, onDay) { NOW[date] = waits || {}; LIVE[date] = onDay ? NOW[date] : {}; }
// What to say about a ride's queue: the live current wait if we have one, else the usual wait for that time.
export function waitLabel(date, x, wait, typed, fast) {
  if (x.xp) return `wait ~${wait} min ${fast || FAST}`;
  const cur = (NOW[date] || {})[x.id];
  if (cur && Date.now() - cur.at < 20 * 60000) return cur.m >= 900 ? 'closed right now' : `current wait ${cur.m} min`;
  return typed ? `wait ${wait} min` : `usual wait ~${wait} min`;
}
function readWaits(date) {
  const w = (S.park(date).w) || {};
  const out = { ...(LIVE[date] || {}) };
  Object.entries(w).forEach(([id, raw]) => { try { const v = JSON.parse(raw); if (v && typeof v.m === 'number' && (!out[id] || v.at > out[id].at)) out[id] = v; } catch { /* ignore */ } });
  return out;
}

const save = (date, it, change) => {
  const keep = ['t', 'z', 'k', 'p', 'at', 'win', 'from', 'to', 'xp', 'booked', 'after', 'st', 'cat', 'who', 'n', 'd'];
  const row = {};
  const merged = { ...it, ...change };
  keep.forEach((k) => { const v = k === 'n' ? merged.note : merged[k]; if (v !== undefined && v !== '' && v !== false) row[k] = v; });
  S.setParkItem(date, it.id, row);
};

/* ---------- the thinking ---------- */
function walk(P, a, b) {
  if (!a || !b || a === b) return a === b ? 1 : 5;
  const A = P.zones[a]; const B = P.zones[b];
  if (!A || !B) return 8;
  return Math.round(Math.hypot(A[2] - B[2], A[3] - B[3]) + 2);
}

// How busy is it compared with a usual busy day? From the waits typed in during the last 45 minutes.
function crowd(items, waits, now) {
  const r = items.map((x) => { const w = waits[x.id]; return w && w.m < 900 && (Date.now() - w.at) / 60000 < FRESH && x.usual[period(now)] ? w.m / x.usual[period(now)] : null; }).filter((x) => x);
  if (!r.length) return 1;
  r.sort((a, b) => a - b);
  const med = Math.min(2, Math.max(0.4, r[Math.floor(r.length / 2)]));
  return 1 + (med - 1) * Math.min(1, r.length / 3); // one wait alone only nudges the guesses
}

function waitFor(x, waits, t, now, factor) {
  if (x.k === 'show') return 15; // get there early for a seat
  if (x.k === 'other' && !x.usual[period(t)]) return 0;
  if (x.xp) return XP_WAIT;
  const w = waits[x.id];
  if (w && (Date.now() - w.at) / 60000 < FRESH && t - now < 30) return w.m;
  return Math.round(x.usual[period(t)] * factor);
}

const done = (items, id) => { const x = items.find((i) => i.id === id); return !x || x.st === 'done' || x.st === 'skip'; };
const closed = (waits, x) => { const w = waits[x.id]; return w && w.m >= 900 && (Date.now() - w.at) / 60000 < FRESH; };

// The next thing with a set time we still have to get to.
function nextFixed(items, t) {
  return items.filter((x) => !x.st && x.p !== 'maybe' && toMin(x.at) !== null && toMin(x.win || x.at) + 10 >= t).sort((a, b) => toMin(a.at) - toMin(b.at))[0] || null;
}

// Score every thing we could do from here at time t. Returns them best first.
function choices(P, items, waits, t, here, now, factor, snoozed = {}) {
  const fixed = nextFixed(items, t);
  const fixedAt = fixed ? toMin(fixed.at) : null;
  const inSnw = here === 'snw';
  return items.filter((x) => !x.st && (toMin(x.at) === null || x.p === 'maybe') && !snoozed[x.id] && !closed(waits, x)
    && (!x.after || items.find((i) => i.id === x.after)?.st === 'done')
    && (toMin(x.from) === null || toMin(x.from) <= t + 20)
    && (toMin(x.to) === null || toMin(x.to) >= t))
    .map((x) => {
      const w = walk(P, here, x.z);
      const wait = waitFor(x, waits, t + w, now, factor);
      const at = toMin(x.at);
      if (at !== null && (t + w > at + 5 || at - (t + w) > 25)) return null; // a "maybe" with a set time: only if we'd be right on time
      const start = Math.max(t + w, toMin(x.from) ?? 0, at ?? 0);
      const end = start + wait + x.d;
      const fits = fixed ? end + walk(P, x.z, fixed.z) + (fixed.k === 'show' ? 15 : 5) <= fixedAt : true;
      const later = Math.round(x.usual[Math.min(3, period(t) + 1)] * factor);
      const saving = x.xp || x.k !== 'ride' ? 0 : Math.max(0, later - wait);
      let score = WEIGHT[x.p] + 0.6 * saving - w - 0.5 * wait - 0.1 * x.d;
      if (at !== null) score += 40;
      // Finish what's here before walking off: each thing still to do here counts against leaving.
      if (x.z !== here) score -= 12 * items.filter((i) => !i.st && i !== x && i.z === here && i.p !== 'maybe' && toMin(i.at) === null && i.k !== 'entry' && (!i.after || items.find((j) => j.id === i.after)?.st === 'done') && (toMin(i.from) === null || toMin(i.from) <= t + 60)).length;
      if (x.k === 'food' && toMin(x.to) !== null) score += 45; // a meal in its time window
      if (inSnw && x.z === 'snw') score += 60; // you can't go back in once you leave
      if (inSnw && x.z !== 'snw' && items.some((i) => i.z === 'snw' && !i.st && i.k !== 'entry' && i.p !== 'maybe')) score -= 80;
      if (x.k === 'food' && toMin(x.to) !== null && toMin(x.to) - t < 60) score += 30; // window closing
      return { x, w, wait, start, end, fits, saving, later, score };
    })
    .filter((c) => c && c.fits)
    .sort((a, b) => b.score - a.score);
}

// A best-guess plan for the rest of the day.
function simulate(P, day, items, waits, now, here, factor) {
  const left = items.map((x) => ({ ...x }));
  const plan = [];
  let t = now;
  let at = here;
  const stop = toMin(day.leave || day.close) || 22 * 60;
  for (let n = 0; n < 40 && t < stop; n += 1) {
    const fixed = nextFixed(left, t);
    const c = choices(P, left, waits, t, at, now, factor)[0];
    const soon = left.filter((x) => !x.st && toMin(x.from) !== null && toMin(x.from) > t + 20 && (!x.after || left.find((j) => j.id === x.after)?.st === 'done')).map((x) => toMin(x.from) - 20).sort((p, q) => p - q)[0];
    if (c) {
      plan.push({ x: c.x, start: c.start, wait: c.wait, end: c.end, walk: c.w });
      c.x.st = 'done'; t = c.end; at = c.x.z;
    } else if (soon !== undefined && (!fixed || soon < toMin(fixed.at) - 30)) {
      if (soon - t >= 15) plan.push({ gap: true, start: t, end: soon, where: 'the next thing' });
      t = soon;
    } else if (fixed) {
      const s = Math.max(t + walk(P, at, fixed.z), toMin(fixed.at));
      const gap = s - (t + walk(P, at, fixed.z));
      if (gap >= 20) plan.push({ gap: true, start: t, end: s - walk(P, at, fixed.z), where: P.zones[fixed.z][0] });
      const wait = fixed.k === 'entry' ? 0 : fixed.xp || fixed.booked ? XP_WAIT : 0;
      plan.push({ x: fixed, start: s, wait, end: s + wait + fixed.d, walk: walk(P, at, fixed.z), fixed: true });
      fixed.st = 'done'; t = s + wait + fixed.d; at = fixed.z;
    } else break;
  }
  const missed = left.filter((x) => !x.st && x.p !== 'maybe');
  return { plan, missed, end: t };
}

/* ---------- the family's own order ---------- */
const isPinned = (x) => toMin(x.at) !== null && x.p !== 'maybe';
// Booked rides have a 30 minute return window from the set time. Shows start on time.
const lastIn = (f) => (toMin(f.win) !== null ? toMin(f.win) : toMin(f.at) + (f.booked ? 30 : 0));

// The order the rules would pick, for when nobody has dragged anything yet (or after "Re-plan for me").
function smartOrder(P, day, items, waits, now, here, factor) {
  const sim = simulate(P, day, items, waits, now, here, factor);
  const ids = sim.plan.filter((s) => !s.gap && !s.fixed).map((s) => s.x.id);
  const rest = items.filter((x) => !x.st && !isPinned(x) && !ids.includes(x.id)).sort((a, b) => WEIGHT[b.p] - WEIGHT[a.p]).map((x) => x.id);
  return [...ids, ...rest];
}

// Disney days: a ride picked by hand ("Go here next", "Swap it in") only sets what's next.
// Everything after it is planned fresh each time, so fast passes, skips and closed rides re-order the day.
// Other parks keep a whole order dragged by hand.
// meta.order is either an array (Go here next: only its first ride counts on Disney days) or
// { hand: [ids] }: a whole order the family set by moving rides up and down. A hand order sticks;
// rides it doesn't mention (new ones) go after it, and done, skipped, closed and fast pass rides still sort themselves.
export function readOrder(meta) {
  try {
    const v = meta && meta.order ? JSON.parse(meta.order) : null;
    if (Array.isArray(v)) return { next: v[0] || null, hand: null, raw: v };
    if (v && Array.isArray(v.hand)) return { next: null, hand: v.hand, raw: v.hand };
  } catch { /* fall through */ }
  return { next: null, hand: null, raw: [] };
}
export function setNext(date, id) {
  const o = readOrder(S.park(date).m || {});
  S.setParkMeta(date, 'order', JSON.stringify(o.hand ? { hand: [id, ...o.hand.filter((i) => i !== id)] } : [id]));
}
export function setHand(date, ids) { S.setParkMeta(date, 'order', JSON.stringify({ hand: ids })); }
function useOrder(day, meta, auto) {
  const o = readOrder(meta);
  if (day.park !== 'tds' && day.park !== 'tdl') return o.raw.length ? o.raw : auto();
  if (o.hand) { const rest = auto(); return Object.assign([...o.hand, ...rest.filter((id) => !o.hand.includes(id))], { strict: true }); }
  if (o.next) { const rest = auto(); return [o.next, ...rest.filter((id) => id !== o.next)]; }
  return auto();
}

// Times for the list in our order. Things with a set time stay pinned at that time;
// anything that would make us late for one moves after it.
function planInOrder(P, day, items, waits, now, here, factor, order) {
  const flex = order.map((id) => items.find((x) => x.id === id)).filter((x) => x && !x.st && !isPinned(x));
  items.filter((x) => !x.st && !isPinned(x) && !flex.includes(x)).forEach((x) => flex.push(x));
  // A ride the live feed says is closed or down right now goes to the end, in case it opens again.
  const shut = flex.filter((x) => closed(waits, x));
  if (shut.length) { const open = flex.filter((x) => !shut.includes(x)); flex.length = 0; flex.push(...open, ...shut); }
  const pins = items.filter((x) => !x.st && isPinned(x)).sort((a, b) => toMin(a.at) - toMin(b.at));
  const placed = new Set();
  const rows = [];
  let t = now;
  let at = here;
  const nextPin = () => pins.find((f) => !placed.has(f.id));
  const placePin = (f) => {
    const w = walk(P, at, f.z);
    const s = Math.max(t + w, toMin(f.at));
    const wait = f.k === 'entry' || f.k === 'show' ? 0 : f.xp || f.booked ? XP_WAIT : 0;
    rows.push({ x: f, start: s, wait, end: s + wait + f.d, walk: w, pin: true, leaveBy: lastIn(f) - w - (f.k === 'show' ? 15 : 5), missed: s > lastIn(f) });
    placed.add(f.id); t = s + wait + f.d; at = f.z;
  };
  const fitEnd = (x) => {
    const w = walk(P, at, x.z);
    const wait = waitFor(x, waits, t + w, now, factor);
    const start = Math.max(t + w, toMin(x.from) ?? 0, toMin(x.at) ?? 0);
    return { w, wait, start, end: start + wait + x.d };
  };
  const fitsBefore = (x, c, f) => !f || c.end + walk(P, x.z, f.z) + (f.k === 'show' ? 15 : 5) <= lastIn(f);
  const queue = [...flex];
  while (queue.length) {
    let x = queue[0];
    if (x.after && pins.some((f) => f.id === x.after && !placed.has(f.id))) { while (!placed.has(x.after)) placePin(nextPin()); }
    let c = fitEnd(x);
    const f = nextPin();
    if (!fitsBefore(x, c, f) && order.strict) { placePin(f); continue; } // a hand order: keep it, just slot the booking in
    if (!fitsBefore(x, c, f)) {
      // Our next pick won't fit before the booked time: fill the gap with a later one that does,
      // rather than standing around until the booking.
      const y = queue.find((q) => q !== x && !q.after && fitsBefore(q, fitEnd(q), f));
      if (!y) { placePin(f); continue; }
      x = y; c = fitEnd(y);
    }
    queue.splice(queue.indexOf(x), 1);
    const typed = waits[x.id] && (Date.now() - waits[x.id].at) / 60000 < FRESH && c.start - now < 30;
    rows.push({ x, start: c.start, wait: c.wait, end: c.end, walk: c.w, typed });
    t = c.end; at = x.z;
  }
  while (nextPin()) placePin(nextPin());
  const stop = toMin(day.leave || day.close) || 1320;
  rows.forEach((r) => { r.late = r.start >= stop; });
  return rows;
}

/* ---------- screen ---------- */
let openPlan = '';
let lastOrder = [];
let drag = null;
export const parkBusy = () => !!drag;

let open = '';        // the list row being edited
let waitOpen = '';    // the ride whose wait chips are showing
let adding = false;
const snooze = {};    // "not now": hidden for 20 minutes on this phone

export function parkCard({ T, I, esc }, date) {
  const day = dayInfo(T, date);
  if (!day || !PARKS[day.park]) return '';
  const items = readItems(T, date);
  const n = items.filter((x) => x.st === 'done').length;
  return `<div class="section"><a class="card card-link pad row park-entry" href="#/park/${date}">
    <span class="park-ic">🎢</span>
    <span class="grow"><span class="title" style="display:block;font-size:17px">Park day planner</span>
    <span class="sub" style="display:block">${esc(day.name || PARKS[day.park].name)} · ${n ? `${n} of ${items.length} done` : `${items.length} things on our list`}</span></span>${I.chevron()}</a></div>`;
}

export function parkScreen(ctx, arg) {
  const { T, esc, fmt, today } = ctx;
  const days = parkDays(T);
  const date = days.includes(arg) ? arg : days.find((d) => d >= today()) || days[0];
  const day = date && dayInfo(T, date);
  if (!day || !PARKS[day.park]) return `<div class="screen"><p class="empty">No park days in the trip yet.</p></div>`;
  const P = PARKS[day.park];
  FAST = P.fast;
  const items = withFast(T, date, readItems(T, date));
  const waits = readWaits(date);
  const meta = S.park(date).m || {};
  const isToday = date === today();
  const opens = toMin(day.open) || 9 * 60;
  const real = nowMin();
  const preview = !isToday || real < opens - 90;
  const now = preview || real < opens ? opens : real;
  const here = (!preview && meta.here) || day.start || Object.keys(P.zones)[0];
  const factor = crowd(items, waits, now);
  Object.keys(snooze).forEach((k) => { if (Date.now() > snooze[k]) delete snooze[k]; });

  const fixed = nextFixed(items, now);
  const list = choices(P, items, waits, now, here, now, factor, snooze);
  const best = list.slice(0, 3);
  const leaveBy = fixed ? toMin(fixed.at) - walk(P, here, fixed.z) - (fixed.k === 'show' ? 15 : 5) : null;
  const goNow = fixed && (leaveBy - now <= 10 || !best.length);
  const sim = simulate(P, day, items, waits, now, here, factor);
  const order = useOrder(day, meta, () => smartOrder(P, day, items, waits, now, here, factor));
  const rows = planInOrder(P, day, items, waits, now, here, factor, order);
  lastOrder = rows.filter((x) => !x.pin).map((x) => x.x.id);
  // What's close to where we are, nearest first.
  const snwIn = here === 'snw' || items.some((x) => x.id === 'snw-entry' && x.st === 'done');
  const firstId = rows[0] && rows[0].x.id;
  const near = Object.entries(P.things).filter(([, c]) => c[2] !== 'entry')
    .map(([id, c]) => ({ id, c, w: walk(P, here, c[1]), item: items.find((x) => x.cat === id || x.id === id) }))
    .filter((n) => n.w <= 8).sort((a, b) => a.w - b.w || a.c[0].localeCompare(b.c[0]));
  const zone = (z) => P.zones[z] || ['Somewhere', '📍'];
  const doneN = items.filter((x) => x.st === 'done').length;

  const tags = (x) => [
    x.booked ? `<span class="ptag booked">Booked ${esc(clock(toMin(x.at)))}</span>` : '',
    !x.booked && toMin(x.at) !== null ? `<span class="ptag time">${x.k === 'entry' && x.win ? `${esc(clock(toMin(x.at)))} to ${esc(clock(toMin(x.win)))}` : esc(clock(toMin(x.at)))}</span>` : '',
    x.fpBuy != null ? `<span class="ptag booked">🎟 Buy fast pass ${x.fpBuy <= (toMin(dayInfo(T, date).open) || 540) ? 'at the gate' : esc(clock(x.fpBuy))}</span>` : x.xp ? `<span class="ptag xp">${FAST}</span>` : '',
    x.after ? `<span class="ptag">After ${esc((items.find((i) => i.id === x.after) || {}).t || 'entry')}</span>` : '',
    x.who ? `<span class="ptag">${esc(x.who)}</span>` : ''
  ].join('');

  const nextCard = (() => {
    if (goNow) {
      return `<div class="pnext go">
        <p class="pnext-k">${toMin(fixed.at) - now <= 0 ? 'Now!' : `Head there now · leave by ${esc(clock(leaveBy))}`}</p>
        <p class="pnext-t">${KIND[fixed.k]} ${esc(fixed.t)}</p>
        <p class="pnext-s">${esc(zone(fixed.z)[1])} ${esc(zone(fixed.z)[0])} · ${fixed.k === 'entry' && fixed.win ? `entry ${esc(clock(toMin(fixed.at)))} to ${esc(clock(toMin(fixed.win)))}` : `starts ${esc(clock(toMin(fixed.at)))}`} · about ${walk(P, here, fixed.z)} min walk</p>
        ${fixed.note ? `<p class="pnext-why">${esc(fixed.note)}</p>` : ''}
        <div class="pnext-btns"><button type="button" class="pbtn ok" data-pdone="${fixed.id}">✓ Done</button><button type="button" class="pbtn" data-pskip="${fixed.id}">Skip it</button></div>
      </div>`;
    }
    if (!best.length) {
      const left = items.filter((x) => !x.st).length;
      return `<div class="pnext"><p class="pnext-k">${left ? 'Nothing fits right now' : 'All done!'}</p><p class="pnext-t">${left ? 'Free time' : '🎉 What a day'}</p><p class="pnext-s">${left ? 'Grab a snack, find a toilet, or add something to the list below.' : 'Time to head back to the hotel.'}</p></div>`;
    }
    const c = best[0];
    return `<div class="pnext">
      <p class="pnext-k">Do this next</p>
      <p class="pnext-t">${KIND[c.x.k]} ${esc(c.x.t)}</p>
      <p class="pnext-s">${esc(zone(c.x.z)[1])} ${esc(zone(c.x.z)[0])} · walk ~${c.w} min · ${c.x.k === 'show' ? 'be there 15 min early' : c.x.k === 'other' && !c.wait ? 'no queue' : waitLabel(date, c.x, c.wait, waits[c.x.id] && (Date.now() - waits[c.x.id].at) / 60000 < FRESH)} · done about ${esc(clock(c.end))}</p>
      <p class="pnext-why">${esc(why(c, fixed, leaveBy, here))}</p>
      <div class="pnext-btns"><button type="button" class="pbtn ok" data-pdone="${c.x.id}">✓ Done</button><button type="button" class="pbtn" data-psnooze="${c.x.id}">Not now</button><button type="button" class="pbtn" data-pskip="${c.x.id}">Skip it</button></div>
    </div>`;
  })();

  const alts = !goNow && best.length > 1 ? `<div class="section" style="padding-top:6px"><p class="section-title" style="font-size:16px">Or instead</p><div class="stack tight">${best.slice(1).map((c) => `<div class="card pad prow">
      <div class="grow"><p class="title" style="font-size:16px">${KIND[c.x.k]} ${esc(c.x.t)}</p><p class="sub">${esc(zone(c.x.z)[0])} · walk ~${c.w} · wait ~${c.wait} min · done ${esc(clock(c.end))}</p></div>
      <button type="button" class="chip" data-pdone="${c.x.id}">✓ Done</button></div>`).join('')}</div></div>` : '';

  const fixedLine = fixed && !goNow ? `<div class="note note-yellow"><div><p class="title" style="font-size:16px">⏰ ${esc(fixed.t)} at ${esc(clock(toMin(fixed.at)))}</p><p>Leave ${esc(zone(here)[0])} by ${esc(clock(leaveBy))} (about ${walk(P, here, fixed.z)} min walk). The suggestions above fit before it.</p></div></div>` : '';

  const zones = `<div class="pzones" role="group" aria-label="Where are we?">${Object.entries(P.zones).map(([k, z]) => `<button type="button" class="chip${k === here ? ' on' : ''}" aria-pressed="${k === here}" data-phere="${k}">${z[1]} ${esc(z[0].replace(/ \(.*\)/, ''))}</button>`).join('')}</div>`;

  const rideRows = items.filter((x) => !x.st && x.k === 'ride' && !x.xp && !x.booked).sort((a, b) => b.usual[period(now)] - a.usual[period(now)]);
  const waitRows = rideRows.map((x) => {
    const w = waits[x.id];
    const fresh = w && (Date.now() - w.at) / 60000 < FRESH;
    const showing = waitOpen === x.id;
    return `<div class="pwait${showing ? ' open' : ''}">
      <button type="button" class="pwait-row" data-pwaitopen="${x.id}" aria-expanded="${showing}">
        <span class="grow"><b>${esc(x.t)}</b><small>${fresh ? `${w.m >= 900 ? 'Closed' : `${w.m} min`} · ${esc(ago(w.at))}${w.by ? ` by ${esc(w.by)}` : ''}` : `Usually ~${Math.round(x.usual[period(now)] * factor)} min now`}</small></span>
        <span class="pwait-n${fresh ? ' fresh' : ''}">${fresh ? (w.m >= 900 ? '✕' : w.m) : '?'}</span>
      </button>
      ${showing ? `<div class="pwait-chips">${[5, 10, 15, 20, 30, 45, 60, 75, 90, 120, 150, 180].map((m) => `<button type="button" class="chip" data-pwait="${x.id}|${m}">${m}</button>`).join('')}<button type="button" class="chip quiet" data-pwait="${x.id}|999">Closed</button></div>` : ''}
    </div>`;
  }).join('');

  const planRows = sim.plan.map((s) => s.gap
    ? `<div class="pplan gap"><span class="pt">${esc(clock(s.start))}</span><span class="grow"><b>Free time</b><small>Snack, shops or toilets${s.where === 'the next thing' ? '' : `, then head to ${esc(s.where)}`}</small></span></div>`
    : `<div class="pplan${s.fixed ? ' fixed' : ''}"><span class="pt">${esc(clock(s.start))}</span><span class="grow"><b>${KIND[s.x.k]} ${esc(s.x.t)}</b><small>${esc(zone(s.x.z)[0])}${s.wait ? ` · wait ~${s.wait} min` : ''}${s.x.xp ? ` · ${FAST}` : ''}${s.x.booked ? ' · booked' : ''}</small></span></div>`).join('');

  const waitChips = (x) => `<div class="pwait-chips" style="padding:0">${[5, 10, 15, 20, 30, 45, 60, 75, 90, 120, 150, 180].map((m) => `<button type="button" class="chip" data-pwait="${x.id}|${m}">${m}</button>`).join('')}<button type="button" class="chip quiet" data-pwait="${x.id}|999">Closed</button></div>`;
  const planEditor = (x) => `<div class="pedit">
      ${x.note ? `<p class="sub">${esc(x.note)}</p>` : ''}
      ${x.k === 'ride' && !x.xp && !x.booked ? `<p class="pedit-l">Wait now (minutes)${waits[x.id] && (Date.now() - waits[x.id].at) / 60000 < FRESH ? ` · ${waits[x.id].m >= 900 ? 'closed' : `${waits[x.id].m} min`} ${esc(ago(waits[x.id].at))}` : ''}</p>${waitChips(x)}` : ''}
      <div class="pedit-row">
        <button type="button" class="chip" data-pdone="${x.id}">✓ Done</button><button type="button" class="chip" data-pskip="${x.id}">Skip</button>
        ${PRI.map(([k, l]) => `<button type="button" class="chip${x.p === k ? ' on' : ''}" aria-pressed="${x.p === k}" data-ppri="${x.id}|${k}">${l}</button>`).join('')}
      </div>
      <label class="pedit-row"><span>Set time</span><input type="time" class="text-input ptime" data-ptime="${x.id}" value="${esc(x.at)}"> ${x.at ? `<button type="button" class="chip quiet" data-ptime-clear="${x.id}">No set time</button>` : ''}</label>
      <button type="button" class="pclose" data-pclose="1">✕ Close</button>
    </div>`;
  const firstPin = rows.find((r) => r.pin);
  const planHtml = rows.map((r, i) => {
    const x = r.x;
    const next = i === 0;
    const sub = [zone(x.z)[0], x.k === 'show' ? 'be there 15 min early' : r.wait && !x.booked ? waitLabel(date, x, r.wait, r.typed) : '', x.booked ? 'booked' : ''].filter(Boolean).join(' · ');
    return `<div class="prow2${r.pin ? ' pin' : ''}${next ? ' next' : ''}${r.late ? ' late' : ''}" data-row="${x.id}"${r.pin ? '' : ' data-flex="1"'}>
      <div class="prow2-top">
        <button type="button" class="prow2-main" data-popenplan="${x.id}" aria-expanded="${openPlan === x.id}">
          <span class="pt">${esc(clock(r.start))}</span>
          <span class="grow">${next ? '<i class="pnext-tag">Next</i>' : ''}<b>${KIND[x.k]} ${esc(x.t)}</b><small>${esc(sub)}</small>${r.pin && lastIn(x) > toMin(x.at) ? `<small>Go any time ${esc(clock(toMin(x.at)))} to ${esc(clock(lastIn(x)))}</small>` : ''}${r.missed ? '<small class="pleave">⚠️ Runs past the return window</small>' : r.pin && r === firstPin && r.leaveBy - now < 90 ? `<small class="pleave">Leave by ${esc(clock(r.leaveBy))} at the latest</small>` : ''}</span>
        </button>
        ${r.pin ? '<span class="ppin" title="Set time">📌</span>' : `<span class="pgrip" data-grip="${x.id}" role="button" aria-label="Drag to move ${esc(x.t)}">≡</span>`}
      </div>
      ${next ? `<div class="pnext-btns2"><button type="button" class="pbtn2 ok" data-pdone="${x.id}">✓ Done</button><button type="button" class="pbtn2" data-pskip="${x.id}">Skip</button></div>` : ''}
      ${openPlan === x.id ? planEditor(x) : ''}
    </div>`;
  }).join('');
  const nearHtml = near.map((n) => {
    const x = n.item;
    const w = waits[x ? x.id : n.id];
    const fresh = w && (Date.now() - w.at) / 60000 < FRESH;
    const waitTxt = n.c[2] === 'show' ? 'show' : x && x.xp ? FAST : fresh ? (w.m >= 900 ? 'closed now' : `wait ${w.m} min (${ago(w.at)})`) : n.c[3][period(now)] ? `usually ~${Math.round(n.c[3][period(now)] * factor)} min` : 'no queue';
    const locked = n.c[1] === 'snw' && !snwIn;
    const state = x && x.st === 'done' ? '<span class="ptag">✓ Done</span>' : x && x.booked ? `<span class="ptag booked">Booked ${esc(clock(toMin(x.at)))}</span>` : x && x.id === firstId ? '<span class="ptag xp">Next</span>' : locked ? '<span class="ptag">Needs entry</span>' : `<button type="button" class="chip" data-pnext="${n.id}">${x && !x.st ? 'Do next' : '+ Do next'}</button>`;
    return `<div class="pnear"><span class="pnear-w">${n.w <= 2 ? 'Here' : `${n.w} min`}</span><span class="grow"><b>${KIND[n.c[2]]} ${esc(n.c[0])}</b><small>${esc(zone(n.c[1])[0])} · ${esc(waitTxt)}${x && !x.st ? ' · on our plan' : ''}</small></span>${state}</div>`;
  }).join('');
  const doneList = items.filter((x) => x.st === 'done');
  const lateN = rows.filter((r) => r.late).length;

  const listRows = PRI.map(([p, label]) => {
    const rows = items.filter((x) => x.p === p).sort((a, b) => (a.st ? 1 : 0) - (b.st ? 1 : 0) || (toMin(a.at) ?? 9999) - (toMin(b.at) ?? 9999));
    if (!rows.length) return '';
    return `<p class="plist-h">${label} <span>${rows.filter((x) => x.st === 'done').length}/${rows.length}</span></p>${rows.map((x) => {
      const ed = open === x.id;
      return `<div class="pitem${x.st ? ` is-${x.st}` : ''}${ed ? ' open' : ''}">
        <button type="button" class="pitem-row" data-popen="${x.id}" aria-expanded="${ed}">
          <span class="pitem-k">${x.st === 'done' ? '✅' : x.st === 'skip' ? '➖' : KIND[x.k]}</span>
          <span class="grow"><b>${esc(x.t)}</b><small>${esc(zone(x.z)[0])}</small><span class="ptags">${tags(x)}</span></span>
        </button>
        ${ed ? `<div class="pedit">
          ${x.note ? `<p class="sub">${esc(x.note)}</p>` : ''}
          <div class="pedit-row">${PRI.map(([k, l]) => `<button type="button" class="chip${x.p === k ? ' on' : ''}" aria-pressed="${x.p === k}" data-ppri="${x.id}|${k}">${l}</button>`).join('')}</div>
          <label class="pedit-row"><span>Set time</span><input type="time" class="text-input ptime" data-ptime="${x.id}" value="${esc(x.at)}"> ${x.at ? `<button type="button" class="chip quiet" data-ptime-clear="${x.id}">No set time</button>` : ''}</label>
          <div class="pedit-row">
            <button type="button" class="chip${x.xp ? ' on' : ''}" aria-pressed="${x.xp}" data-pxp="${x.id}">${FAST}</button>
            ${x.st ? `<button type="button" class="chip" data-pundo="${x.id}">Undo ${x.st === 'done' ? 'done' : 'skip'}</button>` : `<button type="button" class="chip" data-pdone="${x.id}">✓ Done</button><button type="button" class="chip" data-pskip="${x.id}">Skip</button>`}
            <button type="button" class="chip quiet" data-premove="${x.id}">Remove</button>
          </div>
          <button type="button" class="pclose" data-pclose="1">✕ Close</button>
        </div>` : ''}
      </div>`;
    }).join('')}`;
  }).join('');

  const notOn = Object.entries(P.things).filter(([id]) => !items.some((x) => x.cat === id || x.id === id));
  const addForm = adding ? `<form class="card pad padd" id="paddform">
      <label class="section-title" style="font-size:16px" for="padd-pick">Add a ride, show or stop</label>
      <select id="padd-pick" name="pick" class="text-input"><option value="">Pick one…</option>${notOn.map(([id, c]) => `<option value="${id}">${KIND[c[2]]} ${esc(c[0])}</option>`).join('')}<option value="custom">Something else (type it)</option></select>
      <input name="title" class="text-input" placeholder="Or type a name, e.g. Toilets and snacks">
      <select name="zone" class="text-input">${Object.entries(P.zones).map(([k, z]) => `<option value="${k}">${z[1]} ${esc(z[0])}</option>`).join('')}</select>
      <div class="pedit-row">${PRI.map(([k, l], i) => `<label class="chip-radio"><input type="radio" name="p" value="${k}"${i === 1 ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
      <input type="time" name="at" class="text-input" aria-label="Set time (optional)">
      <button class="btn ink" type="submit">Add it</button>
      <button class="btn light" type="button" data-padd="0">Cancel</button>
    </form>` : `<button class="btn ink" type="button" data-padd="1">+ Add a ride, show or stop</button>`;

  return `<div class="screen park-screen">
    <header class="bar plain"><div class="back-space"></div>
      <p class="eyebrow">${esc(fmt(date))} · ${doneN} of ${items.length} done</p>
      <h1>${esc(day.name || P.name)}</h1>
      <p class="lead">${preview ? `Preview from opening time, ${esc(clock(opens))}. On the day it uses the real time.` : `It's ${esc(clock(real))}. ${factor > 1.15 ? 'Busier than usual.' : factor < 0.85 ? 'Quieter than usual.' : ''}`}${Object.keys(NOW[date] || {}).length ? ` Current waits are live (ThemeParks.wiki)${preview ? ', the plan times use usual waits until the day' : ''}.` : ''}</p>
    </header>
    <div class="section" style="padding-top:0">
      <p class="section-title">Our plan</p>
      <p class="sub" style="margin:-4px 0 10px">Drag ≡ to move a ride up or down. 📌 has a set time and stays put. Tap a ride for wait time, done or skip.</p>
      <div class="pplan2" id="pplan2">${planHtml || '<p class="empty">All done! 🎉</p>'}</div>
      ${lateN ? `<p class="sub pmissed">The last ${lateN === 1 ? 'one goes' : `${lateN} go`} past our leave time (${esc(clock(toMin(day.leave || day.close) || 1290))}). Skip something or move it to Maybe.</p>` : ''}
      ${doneList.length ? `<p class="sub pdone">✅ Done: ${doneList.map((x) => esc(x.t)).join(', ')}</p>` : ''}
      ${saved.length ? '<button class="btn light" type="button" data-preplan="1">🔄 Re-plan for me (best order)</button>' : ''}
    </div>
    <div class="section"><p class="section-title">Close to us</p><p class="sub" style="margin:-4px 0 8px">Pick where you are. Nearest first; tap Do next to make it the next ride.</p>${zones}
      <div class="card pnears">${nearHtml || '<p class="empty" style="padding:14px">Nothing close by.</p>'}</div></div>
    ${waitRows ? `<div class="section"><p class="section-title">Wait times</p><p class="sub" style="margin:-4px 0 10px">Optional. Live waits come in by themselves on the day; add one here if a sign says different.</p><div class="card pwaits">${waitRows}</div></div>` : ''}
    <div class="section"><p class="section-title">Our list</p><p class="sub" style="margin:-4px 0 6px">Tap one to change it: Must do, a set time, ${FAST}, done or skip.</p>${listRows}${addForm}</div>
    <div class="section">
      <button class="btn light" type="button" data-pclaude="${date}">💬 Copy for Claude</button>
      <p class="sub" style="margin-top:8px">Copies where we're at, what's done and the waits. Paste it in a Claude chat for a second opinion.</p>
    </div>
    <p class="small-print">Walking times and usual waits are rough guides. Times on the ${P.app} and signs win.</p>
    <div class="end-space"></div>
  </div>`;
}

function why(c, fixed, leaveBy, here) {
  const bits = [];
  if (c.x.p === 'must') bits.push('On the must-do list.');
  if (c.x.xp) bits.push(`${FAST}, so a short queue.`);
  else if (c.saving >= 15) bits.push(`Queue is about ${c.saving} min shorter now than it will be later.`);
  if (c.w <= 3) bits.push('Right here, no long walk.');
  if (here === 'snw' && c.x.z === 'snw') bits.push('Finish Nintendo World first, you can\'t go back in.');
  if (fixed) bits.push(`Still time before ${fixed.t} (leave by ${clock(leaveBy)}).`);
  return bits.join(' ') || 'Best fit for the time we have.';
}

/* ---------- taps ---------- */
let ctxRef = null;
export function wirePark(app, ctx) {
  ctxRef = ctx;
  if (app.dataset.parkWired) return;
  app.dataset.parkWired = '1';
  const dateNow = () => { const [, name, arg] = (location.hash || '').split('/'); if (name !== 'park') return null; const d = parkDays(ctxRef.T); return d.includes(arg) ? arg : d.find((x) => x >= ctxRef.today()) || d[0]; };
  const find = (date, id) => readItems(ctxRef.T, date).find((x) => x.id === id);
  app.addEventListener('click', (e) => {
    const date = dateNow();
    if (!date) return;
    const t = e.target.closest('[data-pnext],[data-pclose],[data-popenplan],[data-preplan],[data-pdone],[data-pskip],[data-pundo],[data-psnooze],[data-phere],[data-pwaitopen],[data-pwait],[data-popen],[data-ppri],[data-pxp],[data-premove],[data-ptime-clear],[data-padd],[data-pclaude]');
    if (!t) return;
    const d = t.dataset;
    const me = S.me() || '';
    if (d.pnext) {
      const items = readItems(ctxRef.T, date);
      const x = items.find((i) => i.cat === d.pnext || i.id === d.pnext);
      const day = dayInfo(ctxRef.T, date);
      const c = PARKS[day.park].things[d.pnext];
      if (!x) S.setParkItem(date, d.pnext, { cat: d.pnext, z: c[1], k: c[2], p: 'want', ...(c[1] === 'snw' && d.pnext !== 'snw-entry' ? { after: 'snw-entry' } : {}) });
      else if (x.st || x.p === 'maybe') save(date, x, { st: '', p: x.p === 'maybe' ? 'want' : x.p });
      const id = x ? x.id : d.pnext;
      S.setParkMeta(date, 'order', JSON.stringify([id, ...lastOrder.filter((i) => i !== id)]));
      window.scrollTo(0, 0);
    }
    else if (d.pclose) { openPlan = ''; open = ''; }
    else if (d.popenplan) openPlan = openPlan === d.popenplan ? '' : d.popenplan;
    else if (d.preplan) S.setParkMeta(date, 'order', '');
    else if (d.pdone) { const x = find(date, d.pdone); if (x) { save(date, x, { st: 'done' }); S.setParkMeta(date, 'here', x.z); } open = ''; }
    else if (d.pskip) { const x = find(date, d.pskip); if (x) save(date, x, { st: 'skip' }); open = ''; }
    else if (d.pundo) { const x = find(date, d.pundo); if (x) save(date, x, { st: '' }); }
    else if (d.psnooze) { snooze[d.psnooze] = Date.now() + 20 * 60000; }
    else if (d.phere) S.setParkMeta(date, 'here', d.phere);
    else if (d.pwaitopen) waitOpen = waitOpen === d.pwaitopen ? '' : d.pwaitopen;
    else if (d.pwait) { const [id, m] = d.pwait.split('|'); S.setParkWait(date, id, { m: Number(m), at: Date.now(), by: me }); waitOpen = ''; }
    else if (d.popen) open = open === d.popen ? '' : d.popen;
    else if (d.ppri) { const [id, p] = d.ppri.split('|'); const x = find(date, id); if (x) save(date, x, { p }); }
    else if (d.pxp) { const x = find(date, d.pxp); if (x) save(date, x, { xp: !x.xp }); }
    else if (d.ptimeClear) { const x = find(date, d.ptimeClear); if (x) save(date, x, { at: '', booked: false, win: '' }); }
    else if (d.premove) {
      if (!t.dataset.armed) { t.dataset.armed = '1'; t.textContent = 'Tap again to remove'; return; }
      S.setParkItem(date, d.premove, null); open = '';
    }
    else if (d.padd) adding = d.padd === '1';
    else if (d.pclaude) { copyForClaude(date, t); return; }
    ctxRef.render();
  });
  app.addEventListener('change', (e) => {
    const t = e.target.closest('[data-ptime]');
    const date = dateNow();
    if (!t || !date) return;
    const x = find(date, t.dataset.ptime);
    if (x) { save(date, x, { at: t.value || '' }); ctxRef.render(); }
  });
  app.addEventListener('submit', (e) => {
    if (e.target.id !== 'paddform') return;
    e.preventDefault();
    const date = dateNow();
    const f = new FormData(e.target);
    const day = dayInfo(ctxRef.T, date);
    const P = PARKS[day.park];
    const pick = f.get('pick');
    const title = String(f.get('title') || '').trim();
    const cat = pick && pick !== 'custom' ? pick : '';
    if (!cat && !title) return;
    const id = cat && !readItems(ctxRef.T, date).some((x) => x.id === cat) ? cat : `own-${Date.now().toString(36)}`;
    const c = cat ? P.things[cat] : null;
    const row = { p: f.get('p') || 'want', z: c ? c[1] : f.get('zone'), k: c ? c[2] : 'other' };
    if (cat) row.cat = cat; else row.t = title;
    if (cat && title) row.t = title;
    if (f.get('at')) row.at = f.get('at');
    if (cat === 'mine-cart' || cat === 'mario-kart' || cat === 'yoshi' || cat === 'power-up' || cat === 'kinopio') row.after = 'snw-entry';
    S.setParkItem(date, id, row);
    adding = false;
    ctxRef.render();
  });
  // Drag ≡ to change the order. Rows move as the finger passes their middle.
  app.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('[data-grip]');
    if (!g || !dateNow()) return;
    e.preventDefault();
    const row = g.closest('.prow2');
    drag = { row, list: row.parentElement, y: e.clientY, date: dateNow() };
    try { g.setPointerCapture(e.pointerId); } catch { /* old browser */ }
    row.classList.add('dragging');
  });
  app.addEventListener('pointermove', (e) => {
    if (!drag) return;
    e.preventDefault();
    const dy = e.clientY - drag.y;
    drag.row.style.transform = `translateY(${dy}px)`;
    const box = drag.row.getBoundingClientRect();
    const mid = box.top + box.height / 2;
    const others = [...drag.list.children].filter((r) => r !== drag.row && r.classList.contains('prow2'));
    const before = others.find((r) => { const b = r.getBoundingClientRect(); return mid < b.top + b.height / 2; });
    const cur = drag.row.nextElementSibling;
    if (before !== cur && !(before === undefined && cur === null)) {
      const oldTop = drag.row.getBoundingClientRect().top - dy;
      if (before) drag.list.insertBefore(drag.row, before); else drag.list.appendChild(drag.row);
      const newTop = drag.row.getBoundingClientRect().top - dy;
      drag.y += newTop - oldTop;
      drag.row.style.transform = `translateY(${e.clientY - drag.y}px)`;
    }
    if (e.clientY < 80) window.scrollBy(0, -12); else if (e.clientY > window.innerHeight - 120) window.scrollBy(0, 12);
  }, { passive: false });
  const endDrag = () => {
    if (!drag) return;
    const ids = [...drag.list.querySelectorAll('.prow2[data-flex]')].map((r) => r.dataset.row);
    const { date } = drag;
    drag.row.style.transform = '';
    drag.row.classList.remove('dragging');
    drag = null;
    S.setParkMeta(date, 'order', JSON.stringify(ids));
    const y = window.scrollY;
    ctxRef.render();
    window.scrollTo(0, y);
  };
  app.addEventListener('pointerup', endDrag);
  app.addEventListener('pointercancel', endDrag);
  // Keep "now" fresh while the screen is open.
  setInterval(() => {
    if (!dateNow() || document.visibilityState !== 'visible') return;
    const a = document.activeElement;
    if (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return;
    if (adding || drag) return;
    const y = window.scrollY;
    ctxRef.render();
    window.scrollTo(0, y);
  }, 60000);
}

async function copyForClaude(date, btn) {
  const T = ctxRef.T;
  const day = dayInfo(T, date);
  const P = PARKS[day.park];
  const items = readItems(T, date);
  const waits = readWaits(date);
  const meta = S.park(date).m || {};
  const now = nowMin();
  const line = (x) => `- ${x.t} (${P.zones[x.z] ? P.zones[x.z][0] : x.z}${x.at ? `, ${x.booked ? 'booked' : 'set'} ${clock(toMin(x.at))}` : ''}${x.xp ? `, ${P.fast}` : ''}${x.p !== 'want' ? `, ${x.p}` : ''})`;
  const text = [
    `Park day planner: ${day.name || P.name}, ${date}. It's ${clock(now)}. We're at ${(P.zones[meta.here] || P.zones[day.start || Object.keys(P.zones)[0]])[0]}.`,
    'There are 8 of us (ages 13 to 49). Please suggest what we should do next and a plan for the rest of the day.',
    '',
    'Still to do:', ...items.filter((x) => !x.st).map(line),
    '', 'Done:', ...(items.filter((x) => x.st === 'done').map((x) => `- ${x.t}`).concat(items.some((x) => x.st === 'done') ? [] : ['- nothing yet'])),
    ...(items.some((x) => x.st === 'skip') ? ['', 'Skipped:', ...items.filter((x) => x.st === 'skip').map((x) => `- ${x.t}`)] : []),
    '', 'Wait times we saw:', ...(Object.entries(waits).map(([id, w]) => { const x = items.find((i) => i.id === id); return x ? `- ${x.t}: ${w.m >= 900 ? 'closed' : `${w.m} min`} (${ago(w.at)})` : null; }).filter(Boolean)),
    `Park closes ${clock(toMin(day.close) || 1320)}. We want to leave by ${clock(toMin(day.leave || day.close) || 1290)}.`
  ].join('\n');
  try { await navigator.clipboard.writeText(text); btn.textContent = '✓ Copied. Paste it into Claude'; }
  catch { window.prompt('Copy this for Claude', text); }
}


// For the Disney Day map: the same plan the day planner shows, in order, plus where we are.
export function dayPlan(T, date, todayStr) {
  const day = dayInfo(T, date);
  if (!day || !PARKS[day.park]) return null;
  const P = PARKS[day.park];
  const items = withFast(T, date, readItems(T, date));
  const waits = readWaits(date);
  const meta = S.park(date).m || {};
  const opens = toMin(day.open) || 9 * 60;
  const real = nowMin();
  const preview = date !== todayStr || real < opens - 90;
  const now = preview || real < opens ? opens : real;
  const here = (!preview && meta.here) || day.start || Object.keys(P.zones)[0];
  const factor = crowd(items, waits, now);
  const order = useOrder(day, meta, () => smartOrder(P, day, items, waits, now, here, factor));
  const rows = planInOrder(P, day, items, waits, now, here, factor, order);
  return { P, day, date, items, rows, here, now, preview, walkMin: (a, b) => walk(P, a, b) };
}
// Mark a plan item done ('done'), skipped ('skip') or back on ('').
export function markItem(T, date, id, st) {
  const x = readItems(T, date).find((i) => i.id === id);
  if (!x) return;
  save(date, x, { st });
  if (st === 'done') S.setParkMeta(date, 'here', x.z);
}
// A fast pass (Premier Access) we bought: pin it at its return time. at '' takes it off again.
export function bookItem(T, date, id, at, win) {
  const x = readItems(T, date).find((i) => i.id === id);
  if (!x) return;
  save(date, x, at ? { at, win, booked: true, xp: true } : { at: '', win: '', booked: false, xp: false });
}
export { PARKS };
export const _test = { PARKS, simulate, choices, walk, readItems, toMin, hhmm, withFast, smartOrder, planInOrder, readWaits, crowd };

// A read-only snapshot for map pins. Keep preview waits out of future day plans.
export function mapWaits(date, now, preview) {
  const typed = readWaits(date);
  return (x) => {
    const id = x.cat || x.id;
    const entries = [typed[x.id], typed[id], NOW[date]?.[id]]
      .filter(w => w && Date.now() - w.at < (w.by === 'live feed' ? 20 : FRESH) * 60000)
      .sort((a,b) => b.at - a.at);
    const current = entries[0];
    const usual = x.usual?.[period(now)] ?? (x.k === 'ride' ? undefined : 0);
    const active = preview ? undefined : current;
    return { current, usual, wait: active?.m ?? usual ?? 30, closed: active?.m >= 900,
      at: toMin(x.at), until: toMin(x.at) === null ? null : lastIn(x),
      from: toMin(x.from), to: toMin(x.to), pin: isPinned(x) || !!(x.booked && x.at) };
  };
}
