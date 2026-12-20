// Disney Day: #/disney/<date>[.pick|.list|.spin|.map]
// A little app of its own for each Disney park day. It moves through steps by itself:
//   Pick: everyone rates each ride on their own phone (Must do / Really like / If we have time / Not fussed).
//   Our list: once all of us have picked, the family leaderboard, how many fit in the day, and a spin for ties.
//   Park day: on the day itself, straight to what's next (the park day planner, filled from our list).
// Finished steps get out of the way; a small "Our picks" link keeps them reachable.
// Picks live in state/park <date>.p.<name>.<id>, next to the park planner's own fields.
import * as S from './shared.js';
import { PARKS, dayPlan, markItem, clock, waitLabel, toMin } from './park.js';
import { readFp } from './disney-fastpass.js';

/* ---------- photos: img/rides/<park>-<id>.jpg ---------- */
// Photos Steve picked (13 Dec), credited to the site each came from.
const PICS = {
  'tds.frozen': 'Photo: note.com',
  'tds.tower': 'Photo: ure.pia.co.jp',
  'tds.journey': 'Photo: tokyodisneyresort.jp',
  'tds.soaring': 'Photo: ameblo.jp',
  'tds.indy': 'Photo: ameblo.jp',
  'tds.toystory': 'Photo: tokyodisneyresort.jp',
  'tds.peterpan': 'Photo: macaro-ni.jp',
  'tds.believe': 'Photo: castel.jp',
  'tds.raging': 'Photo: themeparkreview.com',
  'tds.leagues': 'Photo: tokyodisneyresort.jp',
  'tds.sindbad': 'Photo: tdrnavi.jp',
  'tds.nemo': 'Photo: tokyodisneyresort.jp',
  'tds.rapunzel': 'Photo: theqoo.net',
  'tds.jubilee': 'Photo: news.livedoor.com',
  'tds.christmas': 'Photo: wdwnt.com',
  'tds.gyoza': 'Photo: murakichi.net',
  'tds.tinkerbell': 'Photo: crank-in.net',
  'tdl.beast': 'Photo: gltjp.com',
  'tdl.bigthunder': 'Photo: gltjp.com',
  'tdl.pirates': 'Photo: antonio.world.coocan.jp',
  'tdl.haunted': 'Photo: raphafigs.com.br',
  'tdl.pooh': 'Photo: commons.wikimedia.org',
  'tdl.electrical': 'Photo: dtimes.jp',
  'tdl.fireworks': 'Photo: tokyodisneyresort.jp',
  'tdl.splash': 'Photo: getnews.jp',
  'tdl.monsters': 'Photo: trip.com',
  'tdl.jungle': 'Photo: touringplans.com',
  'tdl.startours': 'Photo: tokyodisneyresort.jp',
  'tdl.baymax': 'Photo: tokyodisneyresort.jp',
  'tdl.canoes': 'Photo: tokyodisneyresort.jp',
  'tdl.peterpan': 'Photo: ure.pia.co.jp',
  'tdl.smallworld': 'Photo: tokyodisneyresort.jp',
  'tdl.xmasparade': 'Photo: wdwnt.com',
  'tdl.harmony': 'Photo: docomo.ne.jp',
  'tdl.popcorn': 'Photo: pinterest.com',
  'tdl.gadget': 'Photo: f.hatena.ne.jp'
};

/* ---------- drawings: one simple line picture per kind of ride (used when there's no photo) ---------- */
const ICON = {
  coaster: 'M2 19c3-9 6-13 9-9s4 7 7 1l4-6M2 19h20M6 19v-5M11 19v-8M16 19v-4',
  boat: 'M3 16c2 0 2-1.5 4.5-1.5S10 16 12 16s2-1.5 4.5-1.5S19 16 21 16M5 12h14l-2 3H7zM12 4v8M12 4l5 5h-5',
  spin: 'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 12h.01M21 3l-6 6',
  ghost: 'M6 21V10a6 6 0 0 1 12 0v11l-2-2-2 2-2-2-2 2-2-2zM10 10h.01M14 10h.01',
  fly: 'M2 13l9-2 4-7 2 1-2 7 6 1 1 2-7 1-3 5-2-1 1-4-8-1z',
  screen: 'M3 5h18v11H3zM8 20h8M12 16v4M9 9l6 2-6 2z',
  game: 'M6 9h12a3 3 0 0 1 3 3v2a3 3 0 0 1-5 2l-1-1H9l-1 1a3 3 0 0 1-5-2v-2a3 3 0 0 1 3-3zM8 11v3M6.5 12.5h3M15 12h.01M17 13.5h.01',
  show: 'M12 2l2.4 5.6L20 9l-4.4 3.8L17 19l-5-3-5 3 1.4-6.2L4 9l5.6-1.4z',
  parade: 'M4 20V9l8-5 8 5v11M9 20v-6h6v6M2 20h20M12 4V1',
  fire: 'M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3',
  food: 'M7 3v8a3 3 0 0 0 6 0V3M10 3v18M17 3c-2 2-2 6 0 8v10'
};

// How good each one is for our group (ages 14 to 49, no little kids): 3 top pick, 2 worth it, 1 only if time.
const REC = {
  tds: { frozen: 3, tower: 3, journey: 3, soaring: 3, indy: 3, toystory: 3, peterpan: 3, believe: 3, raging: 2, leagues: 2, sindbad: 2, nemo: 2, rapunzel: 2, jubilee: 2, christmas: 2, gyoza: 2, tinkerbell: 1 },
  tdl: { beast: 3, bigthunder: 3, pirates: 3, haunted: 3, pooh: 3, electrical: 3, fireworks: 3, splash: 2, monsters: 2, jungle: 2, startours: 2, baymax: 2, canoes: 2, peterpan: 2, smallworld: 2, xmasparade: 2, harmony: 2, popcorn: 2, gadget: 1 }
};
const REC_LABEL = { 3: 'Top pick for us', 2: 'Worth it', 1: 'Only if time' };
const recTag = (n) => (n ? `<span class="dd-rec r${n}">${'★'.repeat(n)}${'☆'.repeat(3 - n)} ${REC_LABEL[n]}</span>` : '');

// The fun bits for each ride: [drawing, colour, what it's like, scary 0-3, extra tags]
const INFO = {
  tds: {
    soaring: ['fly', '#9BD8FF', 'Hang-glide over famous places around the world on a huge dome screen. Calm and beautiful.', 0, ['Everyone']],
    journey: ['coaster', '#FFB067', 'A drill car through glowing caves, then a sudden fast burst out of the volcano.', 2, ['Dark', 'Fast bit']],
    leagues: ['boat', '#8FE3D8', 'A little submarine under the sea, hunting sea creatures with a torch.', 0, ['Gentle']],
    indy: ['coaster', '#E9C46A', 'A bumpy jeep ride through a cursed temple. Rolling boulders, fire and snakes.', 2, ['Bumpy', 'Dark']],
    raging: ['coaster', '#FF8A65', 'A short, punchy coaster that goes upside down through fire and water.', 3, ['Upside down', 'Short']],
    frozen: ['boat', '#B7E1FF', 'Float through Arendelle with the songs. The newest, most loved ride.', 0, ['Everyone', 'Songs']],
    rapunzel: ['boat', '#FFD6A5', 'A short, pretty boat ride under thousands of floating lanterns.', 0, ['Gentle', 'Short']],
    peterpan: ['fly', '#B9F3C1', '3D flying ride with Peter Pan and Tinker Bell. Feels like real flying.', 1, ['3D glasses']],
    tinkerbell: ['spin', '#F7E1FF', 'Tiny buggies in a fairy world. Made for little kids.', 0, ['Little kids']],
    sindbad: ['boat', '#FFE08A', 'A gentle boat ride with a very catchy song you will sing for days.', 0, ['Gentle', 'Catchy song']],
    tower: ['ghost', '#C9B6FF', 'A haunted hotel lift that drops, and drops again, in the dark.', 3, ['Big drops', 'Dark']],
    toystory: ['game', '#FFF07A', 'A giant midway game: shoot targets and battle each other for the top score.', 0, ['Score battle']],
    nemo: ['screen', '#7FD3FF', 'Ride along with Nemo in a "submarine" in front of a big screen.', 1, ['Screen', 'Motion']],
    jubilee: ['show', '#FFC93C', 'The 25th birthday show on the harbour, with boats and lots of characters.', 0, ['Show', '25th birthday']],
    christmas: ['show', '#FF9E9E', 'Christmas show on the harbour with Mickey and friends.', 0, ['Show', 'Christmas']],
    believe: ['fire', '#5C7CFA', 'The big night show on the water: lights, fire, fountains and music.', 0, ['Night show']],
    gyoza: ['food', '#FFD3B6', 'The famous gyoza dog: a hot dog stuffed like a dumpling. Warm in winter.', 0, ['Snack']]
  },
  tdl: {
    beast: ['spin', '#FFB3C7', 'Ride a dancing teacup through the castle and the ballroom. The best ride in the park.', 0, ['Everyone', 'Songs']],
    baymax: ['spin', '#A8E6CF', 'Whippy spinning ride to loud music. Shorter than you would like.', 1, ['Spins', 'Loud']],
    bigthunder: ['coaster', '#FFB067', 'A runaway mine train through red rock canyons. Fast and rattly, no big drops.', 2, ['Fast']],
    splash: ['boat', '#9BD8FF', 'Log boat ride with a big drop at the end. Front seats get wet, so ride when it is warmest.', 3, ['Big drop', 'Gets wet']],
    canoes: ['boat', '#D9B38C', 'You paddle a real canoe round the river. A good laugh as a team. Closes early.', 0, ['Team', 'Outdoors']],
    pirates: ['boat', '#8EC5FF', 'Classic boat ride through pirate battles, with a couple of small drops.', 1, ['Small drop']],
    jungle: ['boat', '#B5F06A', 'A boat ride with a funny skipper. Even better after dark.', 0, ['Funny']],
    haunted: ['ghost', '#C9B6FF', 'Doom buggies through a ghost house, dressed up as The Nightmare Before Christmas.', 1, ['Christmas only']],
    pooh: ['spin', '#FFE08A', 'Ride in a honey pot that bounces and wanders all on its own. Everyone loves it.', 0, ['Everyone']],
    peterpan: ['fly', '#B9F3C1', 'Fly over London in a pirate ship. Short and sweet.', 0, ['Gentle', 'Short']],
    smallworld: ['boat', '#FFD3C2', 'The famous slow boat ride, with Christmas songs this month.', 0, ['Gentle', 'Christmas']],
    startours: ['screen', '#D0D7E6', 'Star Wars flight simulator that shakes you about. Skip if you get queasy.', 1, ['Motion']],
    monsters: ['game', '#B5F06A', 'Torch tag in the dark: find the hidden monsters before they find you.', 0, ['Torch game']],
    gadget: ['coaster', '#FFD3C2', 'A tiny coaster that is over in a minute. A laugh with big people on it.', 1, ['Tiny', 'Short']],
    xmasparade: ['parade', '#FF9E9E', 'The Christmas parade with toys and characters. Only on in this season.', 0, ['Parade', 'Christmas']],
    harmony: ['parade', '#FFC93C', 'The big afternoon parade. Ride queues are shorter while it runs.', 0, ['Parade']],
    electrical: ['parade', '#5C7CFA', 'The night parade covered in lights. The classic one.', 0, ['Night parade']],
    fireworks: ['fire', '#8EA7FF', 'Christmas fireworks over the castle. Short, about 5 minutes.', 0, ['Fireworks']],
    popcorn: ['food', '#FFF07A', 'Each popcorn cart has a different flavour and its own collectable bucket.', 0, ['Snack']]
  }
};

const CHOICES = [
  ['m', 'Must do', '#FF5D8F', 3],
  ['l', 'Really like', '#FFC93C', 2],
  ['t', 'If we have time', '#8EC5FF', 1],
  ['n', 'Not fussed', '#FFFFFF', 0]
];
const SHORT = { m: 'Must', l: 'Like', t: 'If time', n: 'Meh' };
const POINTS = Object.fromEntries(CHOICES.map((c) => [c[0], c[3]]));
const COLOUR = Object.fromEntries(CHOICES.map((c) => [c[0], c[2]]));

/* ---------- reading the day ---------- */
export const disneyDays = (T) => Object.keys(T.parks || {}).filter((d) => INFO[T.parks[d].park]).sort();
const people = (T) => (T.travellers || []).map((p) => p.name);

function things(T, date) {
  const day = T.parks[date];
  const P = PARKS[day.park];
  return Object.entries(INFO[day.park]).filter(([id]) => P.things[id]).map(([id, x]) => {
    const c = P.things[id];
    return { id, name: c[0], zone: (P.zones[c[1]] || ['', ''])[0], kind: c[2], usual: c[3], d: c[4], icon: x[0], bg: x[1], what: x[2], scary: x[3], tags: x[4], rec: (REC[day.park] || {})[id] || 0 };
  }).map((x, i) => ({ x, i })).sort((a, b) => b.x.rec - a.x.rec || a.i - b.i).map((a) => a.x); // best ones first
}

function picksOf(date) {
  const raw = (S.park(date).p) || {};
  const out = {};
  Object.entries(raw).forEach(([name, row]) => { out[name] = Object.fromEntries(Object.entries(row || {}).filter(([, v]) => v)); });
  return out;
}
const meta = (date) => S.park(date).m || {};
const tieOf = (date) => { try { return JSON.parse(meta(date).tie || '{}'); } catch { return {}; } };

// Who still has rides to rate.
function progress(T, date) {
  const list = things(T, date);
  const picks = picksOf(date);
  return people(T).map((name) => ({ name, n: list.filter((x) => (picks[name] || {})[x.id]).length, of: list.length }));
}

// Where this day is up to.
function phaseOf(T, date, today) {
  if (today > date) return 'done';
  if (today === date) return 'park';
  const m = meta(date);
  if (m.phase === 'list') return 'list';
  if (m.phase === 'pick') return 'pick';
  return progress(T, date).every((p) => p.n >= p.of) ? 'list' : 'pick';
}

// The family list, best first, with how many fit in a day.
function ranked(T, date) {
  const list = things(T, date);
  const picks = picksOf(date);
  const tie = tieOf(date);
  const rows = list.map((x) => {
    const said = people(T).map((name) => [name, (picks[name] || {})[x.id]]).filter(([, v]) => v);
    const pts = said.reduce((a, [, v]) => a + POINTS[v], 0);
    const musts = said.filter(([, v]) => v === 'm').length;
    return { ...x, said, pts, musts, won: tie.win === x.id ? 1 : 0 };
  });
  rows.sort((a, b) => b.pts - a.pts || b.musts - a.musts || b.won - a.won || a.name.localeCompare(b.name));
  // Fit: 9am to 9pm, less about 1.5 hours for meals. Rides cost the day's average queue (real December levels) plus the ride and a walk;
  // the first two rides use Premier Access (short queue). Shows cost their length plus getting a spot.
  let left = 12 * 60 - 90;
  let dpa = 2;
  let fit = 0;
  for (const r of rows) {
    if (!r.pts) break;
    let cost;
    if (r.kind === 'ride' && dpa) { cost = 10 + r.d + 8; dpa -= 1; } else if (r.kind === 'ride') cost = Math.round(r.usual.reduce((a, b) => a + b, 0) / 4) + r.d + 8; // the planner dodges the worst times
    else if (r.kind === 'show') cost = r.d + 20;
    else cost = r.usual[1] + r.d + 5;
    if (cost > left) break;
    left -= cost;
    fit += 1;
  }
  const liked = rows.filter((r) => r.pts > 0).length;
  // A tie right on the line: the last one in and the first one out have the same score.
  let tied = [];
  if (fit > 0 && fit < liked) {
    const a = rows[fit - 1];
    const b = rows[fit];
    if (a.pts === b.pts && a.musts === b.musts && !a.won && !b.won) tied = rows.filter((r) => r.pts === a.pts && r.musts === a.musts);
  }
  return { rows, fit, liked, tied };
}

/* ---------- screens ---------- */
let flip = null; // the last pick on this phone, so Undo can take it back

const scaryTag = (n) => `<span class="dd-tag${n > 1 ? ' hot' : ''}">Scary ${'●'.repeat(n)}${'○'.repeat(3 - n)}</span>`;
const icon = (k, size = 120) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[k] || ICON.show}"/></svg>`;
const backBtn = (href, label) => `<a class="dd-round" href="${href}" aria-label="${label}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></a>`;
const initials = (n) => n.slice(0, 2);
const watchUrl = (park, name) => `https://www.youtube.com/results?search_query=${encodeURIComponent(`${park === 'tds' ? 'Tokyo DisneySea' : 'Tokyo Disneyland'} ${name} ride POV`)}`;

export function disneyScreen(ctx, arg = '') {
  const { T, esc, fmt, today } = ctx;
  const days = disneyDays(T);
  const [d0, view] = arg.split('.');
  const date = days.includes(d0) ? d0 : days.find((d) => d >= today()) || days[0];
  if (!date) return '<div class="dd"><p class="dd-empty">No Disney days in the trip.</p></div>';
  const day = T.parks[date];
  const phase = phaseOf(T, date, today());
  const v = view || 'home';
  const top = `<div class="dd-days">${days.map((d) => `<a class="dd-day${d === date ? ' on' : ''}" href="#/disney/${d}"${d === date ? ' aria-current="page"' : ''}>${esc(T.parks[d].park === 'tds' ? 'DisneySea' : 'Disneyland')} ${nth(Number(d.slice(8)))}</a>`).join('')}</div>`;
  if (v === 'pick') return pickScreen(ctx, date, day);
  if (v === 'look') return pickScreen(ctx, date, day); // old link
  if (v === 'list') return listScreen(ctx, date, day, phase);
  if (v === 'spin') return spinScreen(ctx, date);
  if (v === 'classic') return mapScreen(ctx, date, day);
  if (v === 'map' || v === 'plan') return `<main class="dx" data-date="${date}" data-level="${v}"><a href="#/disney/${date}.classic">Loading park… Open classic map</a></main>`;
  return homeScreen(ctx, date, day, phase, top);
}

function hero(ctx, date, day, badge) {
  const { esc, fmt } = ctx;
  const pic = day.park === 'tds' ? 'img/places/p-disneysea.jpg' : 'img/places/p-disneyland.jpg';
  return `<div class="dd-hero"><img src="${pic}" alt="">
    <div class="dd-hero-bar"><a class="dd-pill white" href="#/home">${'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>'}Japan app</a>${badge ? `<span class="dd-pill yellow">${esc(badge)}</span>` : ''}</div>
    <div class="dd-hero-t"><p>${esc(fmt(date))} · ${esc(PARKS[day.park].name)}</p><h1>Disney Day</h1></div></div>`;
}

function homeScreen(ctx, date, day, phase, top) {
  const { T, esc, today, isGrownUp } = ctx;
  const me = S.me();
  const prog = progress(T, date);
  const mine = prog.find((p) => p.name === me);
  const sleeps = Math.round((Date.parse(date) - Date.parse(today())) / 86400000);
  const badge = phase === 'park' ? 'Today!' : phase === 'done' ? '' : `${sleeps} ${sleeps === 1 ? 'sleep' : 'sleeps'} to go`;
  let body = '';
  if (phase === 'pick') {
    const left = prog.filter((p) => p.n < p.of).map((p) => p.name);
    const done = mine && mine.n >= mine.of;
    body = `${me ? `<a class="dd-big pink" href="#/disney/${date}.pick">
        <b>${done ? 'All picked!' : 'Pick your rides'}</b>
        <span>${done ? 'Waiting for the others. You can still change yours.' : `${mine.of} rides and shows. About 3 minutes.`}</span>
        <span class="dd-bar"><i style="width:${mine ? Math.round((mine.n / mine.of) * 100) : 0}%"></i></span>
        <span class="dd-go">${done ? 'Change my picks' : mine.n ? `Keep going (${mine.n} of ${mine.of})` : 'Start'}</span></a>`
      : `<a class="dd-big pink" href="#/me"><b>Who are you?</b><span>Tell the app who is holding this phone, then pick your rides.</span><span class="dd-go">Choose my name</span></a>`}
      <div class="dd-card"><p class="dd-h">Who's picked so far</p>
        <div class="dd-faces">${prog.map((p) => `<span class="dd-face${p.n >= p.of ? ' done' : ''}" title="${esc(p.name)}">${esc(initials(p.name))}</span>`).join('')}</div>
        <p class="dd-sub">${left.length ? `Our list opens when ${esc(andList(left))} ${left.length === 1 ? 'finishes' : 'finish'}.` : 'Everyone is done.'}</p>
        ${isGrownUp() ? `<button class="dd-btn ghost" type="button" data-dd-phase="${date}.list">Parent: open Our list now</button>` : ''}</div>`;
  } else if (phase === 'list') {
    const r = ranked(T, date);
    body = `<a class="dd-big yellow" href="#/disney/${date}.list">
        <b>Our list is in</b><span>${r.fit} ${r.fit === 1 ? 'thing fits' : 'things fit'} the day.${r.tied.length ? ' One tie to settle.' : ''}</span>
        <span class="dd-mini">${r.rows.slice(0, 3).map((x, i) => `<span><i style="background:${x.bg}">${i + 1}</i>${esc(x.name)}</span>`).join('')}</span>
        <span class="dd-go">See the whole list</span></a>
      ${disneyApp(ctx)}
      ${(() => { const plan = dayPlan(T, date, today()); return plan ? fastSteps(ctx, date, plan) + dayList(ctx, date, plan) : ''; })()}
      <p class="dd-note">On the morning of the ${nth(Number(date.slice(8)))} this turns live: next ride, the way there and fast pass reminders.</p>
      ${isGrownUp() ? `<button class="dd-btn ghost" type="button" data-dd-phase="${date}.pick">Parent: reopen picking</button>` : ''}`;
  } else if (phase === 'park') {
    const plan = dayPlan(T, date, today());
    const r = plan && plan.rows[0];
    body = r ? `<a class="dd-big green" href="#/disney/${date}.map">
        <span class="dd-kicker dark">Next up · ${esc(clock(r.start))}</span><b>${esc(r.x.t)}</b>
        <span>${esc(nextLine(plan, r))}</span>
        <span class="dd-go">${MAP_PIN} Show me on the map</span></a>
      ${fastSteps(ctx, date, plan)}${dayList(ctx, date, plan)}`
      : `<a class="dd-big green" href="#/park/${date}"><b>All done!</b><span>Everything on our list is ticked off. Add more in the day plan.</span><span class="dd-go">Open the day plan</span></a>`;
  } else {
    body = '<div class="dd-card"><p class="dd-h">That was a good day.</p><p class="dd-sub">This Disney day is finished.</p></div>';
  }
  return `<div class="dd">${hero(ctx, date, day, badge)}${top}<div class="dd-body">${body}</div>
    ${phase !== 'pick' ? `<div class="dd-foot">${phase === 'list' ? `<a class="dd-link" href="#/disney/${date}.map">Park map</a>` : ''}<a class="dd-link" href="#/disney/${date}.list">Our picks</a></div>` : ''}</div>`;
}

// Before the day: everyone gets the Tokyo Disney Resort app (fast passes are bought in it).
export const DISNEY_APP = 'https://apps.apple.com/au/app/id1313147771';
function disneyApp(ctx) {
  const { T, esc } = ctx;
  const got = S.apps().disney || {};
  const me = S.me();
  const left = people(T).filter((n) => !got[n]);
  if (!left.length) return '';
  return `<div class="dd-card dd-app"><p class="dd-h">📱 Tonight: get the Tokyo Disney Resort app</p>
    <p class="dd-sub">Everyone: download it and make an account. It shows wait times and our tickets, and it's where we buy fast passes. A parent adds all 8 tickets to My Plan, so one phone can buy fast passes for everyone.</p>
    <a class="dd-btn" href="${DISNEY_APP}" target="_blank" rel="noopener">Download from the App Store</a>
    ${me ? `<button type="button" class="dd-btn ghost" data-app="disney|${esc(me)}">${got[me] ? '✓ I have it' : 'I have it'}</button>` : ''}
    <p class="dd-sub">Still to get it: ${esc(andList(left))}.</p></div>`;
}

// Where the plan has us at a given time.
function whereAt(plan, t) {
  const zones = PARKS[plan.day.park].zones;
  const rows = plan.rows.filter((r) => !r.late);
  if (!rows.length || t < rows[0].start - (rows[0].walk || 0)) return 'just through the gate';
  const r = rows.find((a) => t >= a.start - (a.walk || 0) && t < a.end) || rows.filter((a) => a.end <= t).pop() || rows[0];
  const z = zones[r.x.z] ? zones[r.x.z][0].replace(/ \(.*\)/, '') : '';
  return t >= r.start ? `in the queue for ${r.x.t}${z ? ' (' + z + ')' : ''}` : `walking to ${r.x.t}${z ? ' (' + z + ')' : ''}`;
}

// Step by step: when to buy each fast pass, where we'll be, and when we ride. Text only; opens and closes.
function fastSteps(ctx, date, plan) {
  const { esc } = ctx;
  const opens = toMin(plan.day.open) || 540;
  const fp = readFp(meta(date));
  const zones = PARKS[plan.day.park].zones;
  const list = plan.items
    .filter((x) => x.fpBuy != null || (x.booked && x.xp && fp[x.id]))
    .map((x) => ({ x, buy: x.fpBuy != null ? x.fpBuy : toMin(fp[x.id].b), got: !!(x.booked && fp[x.id]) }))
    .sort((a, b) => a.buy - b.buy);
  if (!list.length) return '';
  const steps = list.map(({ x, buy, got }, i) => {
    const ride = plan.rows.find((r) => r.x.id === x.id);
    const z = zones[x.z] ? zones[x.z][0].replace(/ \(.*\)/, '') : '';
    const name = esc(x.t);
    const when = got ? `Bought ${esc(clock(buy))}` : buy <= opens ? `As soon as we are through the gate (${esc(clock(opens))})` : `From ${esc(clock(buy))}`;
    return `<li><b>Step ${i + 1} · ${when}</b>
      ${got ? '' : `<span>Where we'll be: ${esc(whereAt(plan, Math.max(buy, opens)))}.</span>
      <span>Buy: ${name}. Tokyo Disney Resort app › Disney Premier Access. Tick all of our tickets and pick the earliest time. Then tap "I bought it" on our park map.</span>`}
      <span>Ride: ${got && x.at ? `${esc(clock(toMin(x.at)))}${x.win ? '–' + esc(clock(toMin(x.win))) : ''}` : ride && !ride.late ? `about ${esc(clock(ride.start))}` : "doesn't fit in today's plan yet"}${z ? ', ' + esc(z) : ''}.</span></li>`;
  }).join('');
  return `<details class="dd-card dd-fpsteps"><summary>🎟 Fast passes: step by step</summary>
    <ol>${steps}</ol>
    <p class="dd-sub">You can buy them anywhere inside the park, in the app, once our tickets have been scanned at the gate. The next one opens 60 minutes after buying, or sooner if the last pass's time starts first. The 60 minutes counts per ticket, so one phone buying for everyone is best.</p></details>`;
}

// Fast passes still to buy, with the time we can buy each one.
function toBuy(plan) {
  const opens = toMin(plan.day.open) || 540;
  return plan.items.filter((x) => x.fpBuy != null && !x.booked).map((x) => ({ x, buy: Math.max(x.fpBuy, opens) })).sort((a, b) => a.buy - b.buy);
}
// Tells the reminder sender when to buy each fast pass (it alerts 5 minutes before). Saved only when it changes.
function syncRemind(date, plan) {
  const want = JSON.stringify(toBuy(plan).map(({ x, buy }) => ({ id: x.id, n: x.t, t: `${String(Math.floor(buy / 60)).padStart(2, '0')}:${String(buy % 60).padStart(2, '0')}` })));
  if ((meta(date).remind || '[]') !== want) S.setParkMeta(date, 'remind', want);
}

// The whole day on the first screen: done (greyed), now, what's next, what won't fit.
function dayList(ctx, date, plan) {
  const { esc } = ctx;
  syncRemind(date, plan);
  const buys = toBuy(plan);
  const done = plan.items.filter((x) => x.st === 'done');
  const skipped = plan.items.filter((x) => x.st && x.st !== 'done');
  const rows = plan.rows.filter((r) => !r.late);
  const late = plan.rows.filter((r) => r.late);
  const tag = (x) => (x.booked && x.at ? ` <em>🎟 ${esc(clock(toMin(x.at)))}</em>` : x.fpBuy != null ? ' <em>🎟 fast pass</em>' : '');
  return `<div class="dd-card dd-dayl"><p class="dd-h">Our whole day · ${done.length} of ${done.length + plan.rows.length} done</p>
    ${done.map((x) => `<a class="dd-dr past" href="#/disney/${date}.plan"><i>✓</i><span class="t"></span><span class="n">${esc(x.t)}</span></a>`).join('')}
    <div class="dd-now">${plan.preview ? 'Plan starts ' + esc(clock(plan.now)) : 'Now ' + esc(clock(plan.now))}</div>
    ${[...buys.map((b) => ({ at: Math.max(b.buy, plan.now), buy: b })), ...rows.map((r, i) => ({ at: r.start, r, i }))]
      .sort((a, b) => a.at - b.at || (a.buy ? -1 : 1))
      .map(({ at, buy, r, i }) => buy
        ? `<div class="dd-dr buy"><i>🎟</i><span class="t">${esc(clock(at))}</span><span class="n">Buy ${esc(buy.x.t)} fast pass<em>reminder 5 min before</em></span></div>`
        : `<a class="dd-dr${i === 0 ? ' next' : ''}" href="#/disney/${date}.map"><i>${i + 1}</i><span class="t">${esc(clock(r.start))}</span><span class="n">${esc(r.x.t)}${tag(r.x)}</span></a>`).join('')}
    ${late.length ? `<p class="dd-sub">Won't fit today: ${late.map((r) => esc(r.x.t)).join(', ')}.</p>` : ''}
    ${skipped.length ? `<p class="dd-sub dd-skiph">Dropped from the plan</p>${skipped.map((x) => `<a class="dd-dr past skip" href="#/disney/${date}.plan"><i>–</i><span class="t"></span><span class="n">${esc(x.t)}</span></a>`).join('')}` : ''}
    <a class="dd-btn" href="#/disney/${date}.plan">Open the whole day on the map</a></div>`;
}

const nth = (n) => `${n}${[11, 12, 13].includes(n % 100) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
function andList(a) { return a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`; }

function pickScreen(ctx, date, day) {
  const { T, esc } = ctx;
  const me = S.me();
  if (!me) return `<div class="dd"><div class="dd-body" style="padding-top:60px"><a class="dd-big pink" href="#/me"><b>Who are you?</b><span>Choose your name first.</span><span class="dd-go">Choose my name</span></a></div></div>`;
  const list = things(T, date);
  const picks = picksOf(date);
  const mine = picks[me] || {};
  const n = list.filter((x) => mine[x.id]).length;
  // Swipe moves between rides without voting; a button votes and moves on to the next one not picked yet.
  if (lookAt[date] === undefined) lookAt[date] = Math.max(0, list.findIndex((t) => !mine[t.id]));
  const i = Math.max(0, Math.min(list.length - 1, lookAt[date]));
  lookAt[date] = i;
  const x = list[i];
  const all = n === list.length;
  const head = `<div class="dd-top">${backBtn(`#/disney/${date}`, 'Back to Disney Day')}<div class="grow"><p class="dd-title">${all ? 'All picked!' : 'Pick your rides'}</p><span class="dd-bar thin"><i style="width:${Math.round((n / list.length) * 100)}%"></i></span></div><b class="dd-count">${n} / ${list.length}</b></div>`;
  const others = people(T).filter((p) => p !== me && (picks[p] || {})[x.id]).map((p) => `<span class="dd-said" style="background:${COLOUR[picks[p][x.id]]}">${esc(p)}: ${SHORT[picks[p][x.id]]}</span>`).join('');
  const arrow = (dir, label, path) => `<button type="button" class="dd-round" data-dd-look="${date}|${dir}" aria-label="${label}"${(dir < 0 ? i === 0 : i === list.length - 1) ? ' disabled' : ''}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg></button>`;
  return `<div class="dd dd-pick" data-look="${date}">${head}
    <div class="dd-stack"><div class="dd-behind"></div>${rideCard(ctx, day, x, others)}</div>
    <div class="dd-lookbar">${arrow(-1, 'Back one', 'M15 18l-6-6 6-6')}<span class="dd-note grow">${i + 1} of ${list.length} · swipe to look around</span>${arrow(1, 'Next one', 'M9 18l6-6-6-6')}</div>
    <div class="dd-choices">${CHOICES.map(([k, label, bg]) => `<button type="button" class="${mine[x.id] === k ? 'on' : ''}" style="background:${bg}" aria-pressed="${mine[x.id] === k}" data-dd-pick="${date}|${x.id}|${k}">${mine[x.id] === k ? '✓ ' : ''}${label}</button>`).join('')}</div>
    ${flip && flip.date === date ? `<button class="dd-undo" type="button" data-dd-undo="1">↩ Undo ${esc(flip.name)}</button>` : ''}
    ${all ? `<div class="dd-body"><a class="dd-btn pink" href="#/disney/${date}">Done</a></div>` : ''}
  </div>`;
}

// One ride as a big card: picture, what it's like, how good it is for us, what the others said.
function rideCard(ctx, day, x, others = '') {
  const { esc } = ctx;
  return `<div class="dd-stack"><div class="dd-behind"></div>
      <div class="dd-ride">
        <div class="dd-pic${`${day.park}.${x.id}` in PICS ? ' photo' : ''}" style="background:${x.bg}">${`${day.park}.${x.id}` in PICS ? `<img src="img/rides/${day.park}-${x.id}.jpg" alt="" onerror="this.remove()">${PICS[`${day.park}.${x.id}`] ? `<small class="dd-credit">${esc(PICS[`${day.park}.${x.id}`])}</small>` : ''}` : icon(x.icon, 130)}<span class="dd-pill white small">${esc(x.zone)}</span>
          <a class="dd-watch" href="${watchUrl(day.park, x.name)}" target="_blank" rel="noopener"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>Watch the ride</a></div>
        <div class="dd-ride-t">
          <h2>${esc(x.name)}</h2>
          <p>${esc(x.what)}</p>
          <div class="dd-tags">${recTag(x.rec)}${x.kind === 'ride' ? scaryTag(x.scary) : ''}${x.tags.map((t) => `<span class="dd-tag">${esc(t)}</span>`).join('')}</div>
          ${others ? `<div class="dd-tags"><span class="dd-sub">Already said</span>${others}</div>` : ''}
        </div>
      </div></div>`;
}

const lookAt = {}; // which ride each day's Pick screen is showing

function listScreen(ctx, date, day, phase) {
  const { T, esc, isGrownUp } = ctx;
  const r = ranked(T, date);
  const prog = progress(T, date);
  const missing = prog.filter((p) => p.n < p.of).map((p) => p.name);
  const slots = Math.max(r.liked, r.fit, 1);
  const rows = r.rows.filter((x) => x.pts > 0);
  return `<div class="dd">
    <div class="dd-top">${backBtn(`#/disney/${date}`, 'Back to Disney Day')}<h1 class="dd-title grow">Our list</h1>${missing.length ? `<span class="dd-pill white small">${missing.length} still picking</span>` : '<span class="dd-pill green small">All 8 picked</span>'}</div>
    <div class="dd-body">
      <div class="dd-big yellow static">
        <span class="row"><b class="grow">Will it fit?</b><b>${r.fit} of ${rows.length}</b></span>
        <span class="dd-slots" style="grid-template-columns:repeat(${Math.min(slots, 20)},minmax(0,1fr))">${Array.from({ length: Math.min(slots, 20) }, (_, i) => `<i class="${i < r.fit ? 'in' : ''}"></i>`).join('')}</span>
        <span>A busy Christmas day fits about this many, counting real queues, walking and meals, with Premier Access on our top 2 rides.</span>
      </div>
      ${r.tied.length ? `<a class="dd-tie" href="#/disney/${date}.spin"><b>Tie on the line!</b><span>${r.tied.length <= 4 ? esc(andList(r.tied.map((t) => t.name))) : `${r.tied.length} rides`} on ${r.tied[0].pts} points each.${r.tied.length > 6 ? ' The wheel takes the first 6.' : ''}</span><span class="dd-go">Spin for it</span></a>` : ''}
      <div class="dd-list">${rows.map((x, i) => `${i === r.fit ? '<p class="dd-cut"><span>Day is full. Below here: if time</span></p>' : ''}
        <details class="dd-rank${i >= r.fit ? ' out' : ''}"><summary>
          <span class="dd-num" style="background:${x.bg}">${i + 1}</span>
          <span class="grow"><b>${esc(x.name)}</b><span class="dd-dots">${x.said.map(([, v]) => `<i style="background:${COLOUR[v]}"></i>`).join('')}</span></span>
          <b class="dd-pts">${x.pts}</b></summary>
          <p class="dd-who">${x.said.map(([name, v]) => `<span class="dd-said" style="background:${COLOUR[v]}">${esc(name)}: ${SHORT[v]}</span>`).join('')}</p>
        </details>`).join('')}</div>
      ${r.rows.some((x) => !x.pts) ? `<p class="dd-note">Nobody picked: ${esc(r.rows.filter((x) => !x.pts).map((x) => x.name).join(', '))}.</p>` : ''}
      ${isGrownUp() ? `<button class="dd-btn" type="button" data-dd-use="${date}">Put this list in the day planner</button><p class="dd-note">Happens by itself on the morning. Fits go in as Must do or Want to, the rest as Maybe.</p>` : ''}
    </div></div>`;
}

function spinScreen(ctx, date) {
  const { T, esc } = ctx;
  const r = ranked(T, date);
  const tie = tieOf(date);
  const opts = r.tied.length ? r.tied.slice(0, 6) : (tie.ids || []).map((id) => r.rows.find((x) => x.id === id)).filter(Boolean);
  if (!opts.length) return `<div class="dd dark"><div class="dd-top">${backBtn(`#/disney/${date}.list`, 'Back to Our list')}</div><div class="dd-body"><p class="dd-h big">No tie to settle.</p><a class="dd-btn" href="#/disney/${date}.list">Back to Our list</a></div></div>`;
  const step = 360 / opts.length;
  const wheel = opts.map((o, i) => `${o.bg} ${i * step}deg ${(i + 1) * step}deg`).join(',');
  const won = tie.win && opts.find((o) => o.id === tie.win);
  return `<div class="dd dark">
    <div class="dd-top">${backBtn(`#/disney/${date}.list`, 'Back to Our list')}<span class="dd-kicker grow">${opts.length === 2 ? 'Two-way' : opts.length === 3 ? 'Three-way' : `${opts.length}-way`} tie</span></div>
    <div class="dd-body center">
      <h1 class="dd-spin-h">${opts[0].pts} points each.<br>Only one gets the spot.</h1>
      <div class="dd-wheel-box"><svg class="dd-pointer" width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3h16l-8 14z" fill="#FFC93C" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/></svg>
        <div class="dd-wheel" id="ddwheel" style="background:conic-gradient(${wheel})">${opts.map((o, i) => { const a = (i + 0.5) * step; return `<span style="transform:rotate(${a}deg) translateY(-92px) rotate(${-a}deg)">${esc(o.name.split(/[ :(]/)[0])}</span>`; }).join('')}<i></i></div></div>
      <p class="dd-won" id="ddwon">${won ? `${esc(won.name)} is in!` : ''}</p>
      <button class="dd-btn pink big" type="button" data-dd-spin="${date}" data-ids="${opts.map((o) => o.id).join(',')}">${won ? 'Spin again' : 'Spin it'}</button>
    </div></div>`;
}

/* ---------- putting our list into the park day planner ---------- */
let using = false;
function useList(T, date) {
  if (using) return;
  using = true; // each change below redraws the screen, which would start this again
  S.setParkMeta(date, 'used', String(Date.now()));
  const r = ranked(T, date);
  const seed = Object.fromEntries((T.parks[date].items || []).map((x) => [x.id, x]));
  const st = S.park(date).i || {};
  r.rows.forEach((x, i) => {
    let old = seed[x.id] || {};
    try { if (st[x.id]) old = { ...old, ...JSON.parse(st[x.id]) }; } catch { /* keep the seed */ }
    if (!x.pts) { if (seed[x.id] || st[x.id]) S.setParkItem(date, x.id, null); return; }
    const avg = x.pts / Math.max(1, x.said.length);
    const p = i < r.fit ? (avg >= 2.25 ? 'must' : 'want') : 'maybe';
    const row = { ...old, p };
    delete row.id;
    S.setParkItem(date, x.id, row);
  });
  using = false;
}

// On the day itself the list goes into the planner once, by whichever phone opens it first.
export function autoUse(T, today) {
  disneyDays(T).forEach((d) => { if (d === today && !meta(d).used && Object.keys(picksOf(d)).length) useList(T, d); });
}

/* ---------- taps ---------- */
export function wireDisney(app, ctx) {
  mountMap(app, ctx);
  const root = app.querySelector('.dx');
  if (root) {
    const date = root.dataset.date;
    import('./disney-explorer.js').then(({ mountExplorer }) =>
      mountExplorer(root, ctx, { things: things(ctx.T, date), picks: picksOf(date), pics: PICS, spot, choices: CHOICES })
    ).catch(() => {
      root.innerHTML = `<a href="#/disney/${date}.classic">Open classic map</a>`;
    });
  }
  if (app.dataset.ddWired) return;
  app.dataset.ddWired = '1';
  // Swipe through rides on Pick: the card follows the finger, then flies off to the next one.
  let sw = null;
  app.addEventListener('pointerdown', (e) => {
    const look = e.target.closest('.dd-pick');
    const card = look && e.target.closest('.dd-stack');
    if (!card || e.target.closest('a,button')) { sw = null; return; }
    sw = { x: e.clientX, y: e.clientY, id: e.pointerId, card: card.querySelector('.dd-ride'), date: look.dataset.look, moved: false };
  });
  app.addEventListener('pointermove', (e) => {
    if (!sw || e.pointerId !== sw.id) return;
    const dx = e.clientX - sw.x;
    const dy = e.clientY - sw.y;
    if (!sw.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) sw.moved = true;
    if (sw.moved && sw.card) { sw.card.style.transition = 'none'; sw.card.style.transform = `translateX(${dx}px) rotate(${dx / 25}deg)`; }
  });
  const endSwipe = (e) => {
    if (!sw || e.pointerId !== sw.id) return;
    const s2 = sw;
    sw = null;
    const dx = e.clientX - s2.x;
    const n = things(ctx.T, s2.date).length;
    const i = lookAt[s2.date] || 0;
    const to = Math.max(0, Math.min(n - 1, i + (dx < 0 ? 1 : -1)));
    if (!s2.moved || e.type === 'pointercancel' || Math.abs(dx) < 60 || to === i) {
      if (s2.card) { s2.card.style.transition = 'transform .2s'; s2.card.style.transform = ''; }
      return;
    }
    if (s2.card) { s2.card.style.transition = 'transform .15s ease-in'; s2.card.style.transform = `translateX(${dx < 0 ? -500 : 500}px) rotate(${dx < 0 ? -12 : 12}deg)`; }
    setTimeout(() => { lookAt[s2.date] = to; ctx.render(); }, 140);
  };
  app.addEventListener('pointerup', endSwipe);
  app.addEventListener('pointercancel', endSwipe);
  app.addEventListener('click', (e) => {
    const t = e.target.closest('[data-dd-pick],[data-dd-undo],[data-dd-phase],[data-dd-use],[data-dd-spin],[data-dd-pin],[data-dd-done],[data-dd-skip],[data-dd-next],[data-dd-zoom],[data-dd-me],[data-dd-close],[data-dd-look]');
    if (!t) return;
    const d = t.dataset;
    if (mapTap(d, ctx)) return;
    if (d.ddLook) { const [date, dir] = d.ddLook.split('|'); lookAt[date] = (lookAt[date] || 0) + Number(dir); ctx.render(); return; }
    if (d.ddPick) {
      const [date, id, v, stay] = d.ddPick.split('|');
      const me = S.me();
      if (!me) return;
      const T = ctx.T;
      const x = things(T, date).find((y) => y.id === id);
      S.setPick(date, me, id, v);
      flip = { date, id, name: x ? x.name : 'that', at: lookAt[date] };
      const list = things(T, date);
      const now = picksOf(date)[me] || {};
      const i = list.findIndex((y) => y.id === id);
      const nxt = [...list.slice(i + 1), ...list.slice(0, i)].find((y) => !now[y.id]);
      lookAt[date] = nxt ? list.indexOf(nxt) : Math.min(list.length - 1, i + 1);
      ctx.render();
      window.scrollTo(0, 0);
    } else if (d.ddUndo) {
      if (flip && S.me()) { S.setPick(flip.date, S.me(), flip.id, ''); lookAt[flip.date] = flip.at; }
      flip = null;
      ctx.render();
    } else if (d.ddPhase) {
      const [date, ph] = d.ddPhase.split('|');
      S.setParkMeta(date, 'phase', ph);
      ctx.render();
    } else if (d.ddUse) {
      useList(ctx.T, d.ddUse);
      t.textContent = '✓ In the day planner';
    } else if (d.ddSpin) {
      const ids = d.ids.split(',');
      const win = ids[Math.floor(Math.random() * ids.length)];
      const i = ids.indexOf(win);
      const step = 360 / ids.length;
      // land the pointer (at the top) somewhere inside the winner's slice
      const land = 360 - ((i + 0.2 + Math.random() * 0.6) * step);
      const w = document.getElementById('ddwheel');
      const turns = (Number(w.dataset.turns) || 0) + 5;
      w.dataset.turns = turns;
      w.style.transform = `rotate(${turns * 360 + land}deg)`;
      t.disabled = true;
      document.getElementById('ddwon').textContent = '';
      setTimeout(() => {
        S.setParkMeta(d.ddSpin, 'tie', JSON.stringify({ ids, win, by: S.me() || '', at: Date.now() }));
        const r = ranked(ctx.T, d.ddSpin).rows.find((x) => x.id === win);
        const won = document.getElementById('ddwon');
        if (won) won.textContent = `${r ? r.name : 'It'} is in!`;
        t.disabled = false;
        t.textContent = 'Spin again';
      }, 3200);
    }
  });
}

// The tile on Today that opens it, shown until the last Disney day is over.
export function disneyTile(ctx) {
  const { T, esc, today } = ctx;
  const t = today();
  // Only on the Disney days themselves (21 and 22 Dec): on Today that day, and on those day pages.
  const date = ctx.date || t;
  if (!disneyDays(T).includes(date)) return '';
  const day = T.parks[date];
  const phase = phaseOf(T, date, t);
  const me = S.me();
  const mine = progress(T, date).find((p) => p.name === me);
  const sub = phase === 'park' ? 'Today! Tap for what\'s next.' : phase === 'list' ? 'Our list is in. See what made it.' : mine && mine.n >= mine.of ? 'You\'ve picked. Waiting for the others.' : 'Pick your rides for the day.';
  return `<div class="section"><a class="dd-tile" href="#/disney/${date}"><img src="${day.park === 'tds' ? 'img/places/p-disneysea.jpg' : 'img/places/p-disneyland.jpg'}" alt="">
    <span class="grow"><b>Disney Day</b><small>${esc(PARKS[day.park].name)} · ${Number(date.slice(8))} Dec</small><small>${esc(sub)}</small></span><span class="dd-go small">Open</span></a></div>`;
}

/* ---------- park map: the real street map, our plan as numbered pins, and a blue dot for us ---------- */
// Where each ride is, read off OpenStreetMap (13 Dec). Things not listed sit in the middle of their land.
const LL = {
  tdl: {
    gate: [35.635081, 139.878938], bazaar: [35.634297, 139.879743], castle: [35.632103, 139.88073], pirates: [35.634763, 139.881374],
    jungle: [35.633978, 139.882393], tiki: [35.634166, 139.881513], bigthunder: [35.63264, 139.883659], splash: [35.630782, 139.882768],
    canoes: [35.630891, 139.883841], haunted: [35.630521, 139.882125], smallworld: [35.630477, 139.881159], peterpan: [35.631593, 139.881191],
    pooh: [35.630172, 139.880548], beast: [35.630455, 139.877919], baymax: [35.631244, 139.878938], gadget: [35.630695, 139.87875],
    monsters: [35.633891, 139.878348], startours: [35.633586, 139.87816], popcorn: [35.633337, 139.880333],
    xmasparade: [35.63315, 139.880226], harmony: [35.63315, 139.880226], electrical: [35.63315, 139.880226], fireworks: [35.63315, 139.880226]
  },
  tds: {
    gate: [35.627024, 139.888122], soaring: [35.627721, 139.885461], fortress: [35.625759, 139.885193], leagues: [35.626937, 139.884388],
    journey: [35.626108, 139.884528], gyoza: [35.625803, 139.884689], indy: [35.626588, 139.880612], raging: [35.627678, 139.880719],
    sindbad: [35.628768, 139.881792], genie: [35.62855, 139.88125], mermaid: [35.627024, 139.882436], tower: [35.623971, 139.888251],
    toystory: [35.624451, 139.888787], steamer: [35.62465, 139.8871], nemo: [35.624974, 139.882489],
    rapunzel: [35.628986, 139.879646], peterpan: [35.627809, 139.879003], tinkerbell: [35.62807, 139.8797], frozen: [35.629976, 139.877168],
    jubilee: [35.626152, 139.886105], christmas: [35.626152, 139.886105], believe: [35.626152, 139.886105], projection: [35.626152, 139.886105]
  }
};
const MAP_PIN = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
const TILE = 256;
const ZOOMS = [16, 17, 18];
const px = (lat, lon, z) => {
  const n = 2 ** z * TILE;
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
};
const metres = ([a, b], [c, d]) => {
  const k = Math.PI / 180;
  const x = (d - b) * k * Math.cos(((a + c) / 2) * k);
  return Math.hypot(x, (c - a) * k) * 6371000;
};

const map = { z: 17, sel: '', date: '', gps: null, watch: null, err: '', scroll: null };

// Where a plan item is: its own spot, else the middle of its land.
function spot(park, x) {
  const ll = LL[park];
  if (ll[x.cat || x.id]) return ll[x.cat || x.id];
  const P = PARKS[park];
  const pts = Object.entries(P.things).filter(([id, c]) => c[1] === x.z && ll[id]).map(([id]) => ll[id]);
  if (!pts.length) return ll.gate;
  return [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
}
const inPark = (park, g) => g && metres(g, LL[park].gate) < 1500;
function walkTo(plan, r) {
  const g = map.gps;
  if (inPark(plan.day.park, g)) return Math.max(1, Math.round((metres(g, spot(plan.day.park, r.x)) * 1.35) / 65));
  return r.walk;
}
function nextLine(plan, r) {
  const x = r.x;
  const w = walkTo(plan, r);
  return [
    PARKS[plan.day.park].zones[x.z] ? PARKS[plan.day.park].zones[x.z][0] : '',
    w ? `walk ~${w} min${inPark(plan.day.park, map.gps) ? ' from you' : ''}` : 'right here',
    x.k === 'show' ? 'be there 15 min early' : x.booked ? 'booked' : r.wait ? waitLabel(plan.date, x, r.wait, r.typed, 'Premier Access') : ''
  ].filter(Boolean).join(' · ');
}

function mapScreen(ctx, date, day) {
  const { T, esc, today } = ctx;
  const plan = dayPlan(T, date, today());
  if (map.date !== date) { map.date = date; map.sel = ''; map.scroll = null; }
  const park = day.park;
  const z = map.z;
  // The map covers the whole park with a little room round the edge.
  const all = Object.values(LL[park]).map(([a, b]) => px(a, b, z));
  const pad = 70 * 2 ** (z - 16);
  const x0 = Math.min(...all.map((p) => p[0])) - pad;
  const y0 = Math.min(...all.map((p) => p[1])) - pad;
  const W = Math.round(Math.max(...all.map((p) => p[0])) + pad - x0);
  const H = Math.round(Math.max(...all.map((p) => p[1])) + pad - y0);
  const at = (ll) => { const [x, y] = px(ll[0], ll[1], z); return [Math.round(x - x0), Math.round(y - y0)]; };
  let tiles = '';
  for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + W) / TILE); tx++) {
    for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + H) / TILE); ty++) {
      tiles += `<img class="ddm-tile" alt="" src="https://tile.openstreetmap.org/${z}/${tx}/${ty}.png" style="left:${Math.round(tx * TILE - x0)}px;top:${Math.round(ty * TILE - y0)}px">`;
    }
  }
  const rows = plan ? plan.rows.filter((r) => !r.late || r === plan.rows[0]) : [];
  const done = plan ? plan.items.filter((x) => x.st === 'done') : [];
  const big = z >= 18;
  // Pins: done ones grey, the plan numbered in order, next one big and pink. Later pins drawn first so earlier ones sit on top.
  // Pins on the same spot (shows on the parade route) fan out round it so each can be tapped.
  const taken = [];
  const place = (x) => {
    let [l, t] = at(spot(park, x));
    for (let k = 0; k < 12 && taken.some(([a, b]) => Math.hypot(a - l, b - t) < 30); k++) {
      const a = (k * Math.PI) / 3;
      const rr = 32 * (1 + Math.floor(k / 6));
      [l, t] = at(spot(park, x));
      l += Math.round(Math.cos(a) * rr); t += Math.round(Math.sin(a) * rr);
    }
    taken.push([l, t]);
    return [l, t];
  };
  const order = [...rows.map((r) => r.x), ...done];
  const where = Object.fromEntries(order.map((x) => [x.id, place(x)]));
  const short = (t) => t.replace(/ \(.*\)/, '');
  const pin = (x, cls, label, name) => {
    const [l, t] = where[x.id];
    return `<button type="button" class="ddm-pin ${cls}${map.sel === x.id ? ' sel' : ''}${l > W - 180 ? ' left' : ''}" style="left:${l}px;top:${t}px" data-dd-pin="${x.id}" aria-label="${esc(x.t)}"><i>${label}</i>${name ? `<span>${esc(short(x.t))}</span>` : ''}</button>`;
  };
  const pins = [
    ...done.map((x) => pin(x, 'done', '✓', false)),
    ...rows.map((r, i) => ({ r, i })).reverse().map(({ r, i }) => pin(r.x, `${i === 0 ? 'next' : ''}${r.x.k === 'show' ? ' show' : ''}`, i + 1, i === 0 || big || map.sel === r.x.id))
  ].join('');
  const [gx, gy] = at(LL[park].gate);
  const gate = `<span class="ddm-gate" style="left:${gx}px;top:${gy}px">Entrance</span>`;
  const sel = map.sel && plan && (rows.find((r) => r.x.id === map.sel) || (done.find((x) => x.id === map.sel) && { x: done.find((x) => x.id === map.sel), doneAlready: true }));
  const n = sel ? rows.indexOf(sel) : -1;
  const r0 = rows[0];
  const card = sel ? `<div class="ddm-card">
      <button type="button" class="ddm-x" data-dd-close="1" aria-label="Close">✕</button>
      <p class="dd-kicker dark">${sel.doneAlready ? 'Done ✓' : n === 0 ? `Next up · ${esc(clock(sel.start))}` : `Number ${n + 1} · about ${esc(clock(sel.start))}`}</p>
      <p class="ddm-t">${esc(sel.x.t)}</p>
      ${sel.doneAlready ? '' : `<p class="ddm-s" id="ddwalk" data-id="${sel.x.id}">${esc(nextLine(plan, sel))}</p>
      <div class="ddm-btns">${n === 0 ? `<button type="button" class="dd-btn pink" data-dd-done="${sel.x.id}">✓ Done</button>` : sel.pin ? '' : `<button type="button" class="dd-btn pink" data-dd-next="${sel.x.id}">Do this next</button>`}<button type="button" class="dd-btn" data-dd-skip="${sel.x.id}">Skip</button></div>`}
    </div>`
    : r0 ? `<div class="ddm-card">
      <p class="dd-kicker dark">Next up · ${esc(clock(r0.start))}${plan.preview ? ' (on the day)' : ''}</p>
      <p class="ddm-t">${esc(r0.x.t)}</p>
      <p class="ddm-s" id="ddwalk" data-id="${r0.x.id}">${esc(nextLine(plan, r0))}</p>
      <div class="ddm-btns"><button type="button" class="dd-btn pink" data-dd-done="${r0.x.id}">✓ Done</button><a class="dd-btn" href="#/park/${date}">Whole plan</a></div>
    </div>`
    : `<div class="ddm-card"><p class="ddm-t">Nothing left on the plan</p><p class="ddm-s">Add more in the day plan.</p><a class="dd-btn" href="#/park/${date}">Open the day plan</a></div>`;
  return `<div class="dd ddm">
    <div class="dd-top">${backBtn(`#/disney/${date}`, 'Back to Disney Day')}<h1 class="dd-title grow">${esc(PARKS[park].name)}</h1>
      <button type="button" class="dd-round" data-dd-zoom="-1" aria-label="Zoom out"${z <= ZOOMS[0] ? ' disabled' : ''}>−</button><button type="button" class="dd-round" data-dd-zoom="1" aria-label="Zoom in"${z >= ZOOMS[ZOOMS.length - 1] ? ' disabled' : ''}>+</button></div>
    <a class="dd-link" href="#/disney/${date}.map">Open illustrated map</a><div class="ddm-wrap">
      <div class="ddm-scroll" id="ddmap" data-park="${park}" data-x0="${x0}" data-y0="${y0}" data-z="${z}">
        <div class="ddm-board" style="width:${W}px;height:${H}px">${tiles}${gate}${pins}<span class="ddm-me" id="ddme" hidden></span></div>
      </div>
      <button type="button" class="ddm-find" data-dd-me="1">${MAP_PIN}<span id="ddmetxt">Find me</span></button>
      <p class="ddm-credit">© OpenStreetMap contributors</p>
    </div>
    ${card}
  </div>`;
}

// After each draw: keep the scroll where it was, and keep the blue dot going while the map is open.
function mountMap(app, ctx) {
  const el = app.querySelector('#ddmap');
  if (!el) {
    if (map.watch !== null && navigator.geolocation) navigator.geolocation.clearWatch(map.watch);
    map.watch = null;
    return;
  }
  const centre = (ll) => {
    const [x, y] = px(ll[0], ll[1], Number(el.dataset.z));
    el.scrollLeft = x - Number(el.dataset.x0) - el.clientWidth / 2;
    el.scrollTop = y - Number(el.dataset.y0) - el.clientHeight / 2;
  };
  const park = el.dataset.park;
  if (map.scroll && map.scroll.z === map.z && !map.toNext) { el.scrollLeft = map.scroll.l; el.scrollTop = map.scroll.t; }
  else {
    const plan = dayPlan(ctx.T, map.date, ctx.today());
    const focus = map.toNext && plan && plan.rows[0] ? spot(park, plan.rows[0].x) : map.scroll && map.scroll.ll ? map.scroll.ll : inPark(park, map.gps) ? map.gps : plan && plan.rows[0] ? spot(park, plan.rows[0].x) : LL[park].gate;
    centre(focus);
    map.toNext = false;
  }
  const remember = () => {
    const z = Number(el.dataset.z);
    const n = 2 ** z * TILE;
    const cx = el.scrollLeft + el.clientWidth / 2 + Number(el.dataset.x0);
    const cy = el.scrollTop + el.clientHeight / 2 + Number(el.dataset.y0);
    const lon = (cx / n) * 360 - 180;
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * cy) / n))) * 180) / Math.PI;
    map.scroll = { z, l: el.scrollLeft, t: el.scrollTop, ll: [lat, lon] };
  };
  el.addEventListener('scroll', remember, { passive: true });
  remember();
  el.querySelectorAll('.ddm-tile').forEach((i) => i.addEventListener('error', () => { i.style.visibility = 'hidden'; }));
  const draw = () => {
    const dot = app.querySelector('#ddme');
    const txt = app.querySelector('#ddmetxt');
    if (!dot) return;
    if (map.err) { if (txt) txt.textContent = map.err; }
    const g = map.gps;
    if (!g) { dot.hidden = true; return; }
    if (!inPark(park, g)) { dot.hidden = true; if (txt) txt.textContent = 'Not in the park yet'; return; }
    const z = Number(el.dataset.z);
    const [x, y] = px(g[0], g[1], z);
    const mpp = (156543.03 * Math.cos((g[0] * Math.PI) / 180)) / 2 ** z;
    dot.hidden = false;
    dot.style.left = `${Math.round(x - Number(el.dataset.x0))}px`;
    dot.style.top = `${Math.round(y - Number(el.dataset.y0))}px`;
    dot.style.setProperty('--acc', `${Math.max(18, Math.min(220, ((g[2] || 20) / mpp) * 2))}px`);
    if (txt) txt.textContent = 'Find me';
    const w = app.querySelector('#ddwalk');
    if (w) {
      const plan = dayPlan(ctx.T, map.date, ctx.today());
      const r = plan && plan.rows.find((y2) => y2.x.id === w.dataset.id);
      if (r) w.textContent = nextLine(plan, r);
    }
  };
  map.redraw = draw;
  map.remember = remember;
  map.centre = centre;
  draw();
  if (map.watch === null && navigator.geolocation) {
    map.watch = navigator.geolocation.watchPosition(
      (p) => { map.gps = [p.coords.latitude, p.coords.longitude, p.coords.accuracy]; map.err = ''; if (map.redraw) map.redraw(); },
      (e) => { map.err = e.code === 1 ? 'Location is off' : 'Finding you…'; if (map.redraw) map.redraw(); },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 }
    );
  }
}

function mapTap(d, ctx) {
  const date = map.date;
  if (map.remember && document.getElementById('ddmap')) map.remember();
  if (d.ddPin) { map.sel = map.sel === d.ddPin ? '' : d.ddPin; ctx.render(); return true; }
  if (d.ddClose) { map.sel = ''; ctx.render(); return true; }
  if (d.ddZoom) {
    const i = Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(map.z) + Number(d.ddZoom)));
    map.z = ZOOMS[i];
    ctx.render();
    return true;
  }
  if (d.ddMe) {
    if (!navigator.geolocation) { map.err = 'No location on this phone'; if (map.redraw) map.redraw(); return true; }
    if (inPark(ctx.T.parks[date].park, map.gps)) map.centre(map.gps);
    else if (map.redraw) map.redraw();
    return true;
  }
  if (d.ddDone) { markItem(ctx.T, date, d.ddDone, 'done'); map.sel = ''; map.toNext = true; ctx.render(); return true; }
  if (d.ddSkip) { markItem(ctx.T, date, d.ddSkip, 'skip'); map.sel = ''; map.toNext = true; ctx.render(); return true; }
  if (d.ddNext) {
    const plan = dayPlan(ctx.T, date, ctx.today());
    const ids = plan.rows.filter((r) => !r.pin).map((r) => r.x.id);
    S.setParkMeta(date, 'order', JSON.stringify([d.ddNext, ...ids.filter((i) => i !== d.ddNext)]));
    map.sel = '';
    map.toNext = true;
    ctx.render();
    return true;
  }
  return false;
}
