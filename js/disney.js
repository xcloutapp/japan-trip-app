// Disney Day: #/disney/<date>[.pick|.list|.spin]
// A little app of its own for each Disney park day. It moves through steps by itself:
//   Pick: everyone rates each ride on their own phone (Must do / Really like / If we have time / Not fussed).
//   Our list: once all of us have picked, the family leaderboard, how many fit in the day, and a spin for ties.
//   Park day: on the day itself, straight to what's next (the park day planner, filled from our list).
// Finished steps get out of the way; a small "Our picks" link keeps them reachable.
// Picks live in state/park <date>.p.<name>.<id>, next to the park planner's own fields.
import * as S from './shared.js';
import { PARKS } from './park.js';

/* ---------- drawings: one simple line picture per kind of ride ---------- */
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
    aquatopia: ['spin', '#9FE6C3', 'Spinning boats that seem to head for the waterfall. Silly fun.', 1, ['Spins', 'Splash']],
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
    buzz: ['game', '#C6B3FF', 'Shoot targets with Buzz Lightyear and battle each other for the top score.', 0, ['Score battle']],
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
    return { id, name: c[0], zone: (P.zones[c[1]] || ['', ''])[0], kind: c[2], usual: c[3], d: c[4], icon: x[0], bg: x[1], what: x[2], scary: x[3], tags: x[4] };
  });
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
  // Fit: 9am to 9pm, less about 1.5 hours for meals. Rides cost the usual midday queue plus the ride and a walk;
  // the first two rides use Premier Access (short queue). Shows cost their length plus getting a spot.
  let left = 12 * 60 - 90;
  let dpa = 2;
  let fit = 0;
  for (const r of rows) {
    if (!r.pts) break;
    let cost;
    if (r.kind === 'ride' && dpa) { cost = 10 + r.d + 8; dpa -= 1; } else if (r.kind === 'ride') cost = r.usual[1] + r.d + 8;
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
  if (v === 'list') return listScreen(ctx, date, day, phase);
  if (v === 'spin') return spinScreen(ctx, date);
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
      <p class="dd-note">On the morning of the ${nth(Number(date.slice(8)))} this turns into the day plan.</p>
      ${isGrownUp() ? `<button class="dd-btn ghost" type="button" data-dd-phase="${date}.pick">Parent: reopen picking</button>` : ''}`;
  } else if (phase === 'park') {
    body = `<a class="dd-big green" href="#/park/${date}"><b>Let's go!</b><span>Our list is in the day planner: what's next, waits and walking.</span><span class="dd-go">Open the day plan</span></a>`;
  } else {
    body = '<div class="dd-card"><p class="dd-h">That was a good day.</p><p class="dd-sub">This Disney day is finished.</p></div>';
  }
  return `<div class="dd">${hero(ctx, date, day, badge)}${top}<div class="dd-body">${body}</div>
    ${phase !== 'pick' ? `<div class="dd-foot"><a class="dd-link" href="#/disney/${date}.list">Our picks</a></div>` : ''}</div>`;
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
  const x = list.find((t) => !mine[t.id]);
  const head = `<div class="dd-top">${backBtn(`#/disney/${date}`, 'Back to Disney Day')}<div class="grow"><p class="dd-title">Pick your rides</p><span class="dd-bar thin"><i style="width:${Math.round((n / list.length) * 100)}%"></i></span></div><b class="dd-count">${n} / ${list.length}</b></div>`;
  if (!x) {
    return `<div class="dd">${head}<div class="dd-body"><div class="dd-card"><p class="dd-h big">All picked!</p><p class="dd-sub">Tap one to change it.</p></div>
      ${list.map((t) => `<div class="dd-row"><span class="dd-dot" style="background:${t.bg}">${icon(t.icon, 18)}</span><b class="grow">${esc(t.name)}</b>
        <span class="dd-seg">${CHOICES.map(([k, , bg]) => `<button type="button" class="${mine[t.id] === k ? 'on' : ''}" style="--c:${bg}" data-dd-pick="${date}|${t.id}|${k}|stay" aria-pressed="${mine[t.id] === k}">${SHORT[k]}</button>`).join('')}</span></div>`).join('')}
      <a class="dd-btn" href="#/disney/${date}">Done</a></div></div>`;
  }
  const others = people(T).filter((p) => p !== me && (picks[p] || {})[x.id]).map((p) => `<span class="dd-said" style="background:${COLOUR[picks[p][x.id]]}">${esc(p)}: ${SHORT[picks[p][x.id]]}</span>`).join('');
  return `<div class="dd dd-pick">${head}
    <div class="dd-stack"><div class="dd-behind"></div>
      <div class="dd-ride">
        <div class="dd-pic" style="background:${x.bg}">${icon(x.icon, 130)}<span class="dd-pill white small">${esc(x.zone)}</span>
          <a class="dd-watch" href="${watchUrl(day.park, x.name)}" target="_blank" rel="noopener"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>Watch the ride</a></div>
        <div class="dd-ride-t">
          <h2>${esc(x.name)}</h2>
          <p>${esc(x.what)}</p>
          <div class="dd-tags">${x.kind === 'ride' ? scaryTag(x.scary) : ''}${x.tags.map((t) => `<span class="dd-tag">${esc(t)}</span>`).join('')}</div>
          ${others ? `<div class="dd-tags"><span class="dd-sub">Already said</span>${others}</div>` : ''}
        </div>
      </div></div>
    <div class="dd-choices">${CHOICES.map(([k, label, bg]) => `<button type="button" style="background:${bg}" data-dd-pick="${date}|${x.id}|${k}">${label}</button>`).join('')}</div>
    ${flip && flip.date === date ? `<button class="dd-undo" type="button" data-dd-undo="1">↩ Undo ${esc(flip.name)}</button>` : ''}
  </div>`;
}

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
  if (app.dataset.ddWired) return;
  app.dataset.ddWired = '1';
  app.addEventListener('click', (e) => {
    const t = e.target.closest('[data-dd-pick],[data-dd-undo],[data-dd-phase],[data-dd-use],[data-dd-spin]');
    if (!t) return;
    const d = t.dataset;
    if (d.ddPick) {
      const [date, id, v, stay] = d.ddPick.split('|');
      const me = S.me();
      if (!me) return;
      const T = ctx.T;
      const x = things(T, date).find((y) => y.id === id);
      const mine = (picksOf(date)[me] || {})[id];
      S.setPick(date, me, id, stay && mine === v ? '' : v);
      flip = stay ? null : { date, id, name: x ? x.name : 'that' };
      ctx.render();
      window.scrollTo(0, 0);
    } else if (d.ddUndo) {
      if (flip && S.me()) S.setPick(flip.date, S.me(), flip.id, '');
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
  const date = disneyDays(T).find((d) => d >= t);
  if (!date) return '';
  const day = T.parks[date];
  const phase = phaseOf(T, date, t);
  const me = S.me();
  const mine = progress(T, date).find((p) => p.name === me);
  const sub = phase === 'park' ? 'Today! Tap for what\'s next.' : phase === 'list' ? 'Our list is in. See what made it.' : mine && mine.n >= mine.of ? 'You\'ve picked. Waiting for the others.' : 'Pick your rides for the day.';
  return `<div class="section"><a class="dd-tile" href="#/disney/${date}"><img src="${day.park === 'tds' ? 'img/places/p-disneysea.jpg' : 'img/places/p-disneyland.jpg'}" alt="">
    <span class="grow"><b>Disney Day</b><small>${esc(PARKS[day.park].name)} · ${Number(date.slice(8))} Dec</small><small>${esc(sub)}</small></span><span class="dd-go small">Open</span></a></div>`;
}
