import * as I from './icons.js';
import { unlock, savedCode, forgetCode, openFile, sealBlob, openSealed } from './lock.js';
import { addPhoto, removePhoto, photosFor, shrink } from './store.js';
import * as S from './shared.js';
import * as Wx from './weather.js';
import { moneyScreen, wireMoney } from './money.js';
import { mapScreen, wireMap } from './map.js';
import { daysScreen, wireDays, plansScreen, past } from './days.js';
import { drawStepMap } from './stepmap.js';
import { budgetScreen, wireBudget } from './budget.js';
import { initTix, addedCards, addButton, todayTix, addedPage, onBookedTicket, addScreen, hydrateTix } from './addtix.js';
import { placeScreen, ideasScreen, dayIdeas, initIdeas, hydrateIdeas } from './ideas.js';
import { parkScreen, parkCard, wirePark, parkBusy } from './park.js';
import { disneyScreen, wireDisney, disneyTile, autoUse, disneyDays } from './disney.js';
import { liveFor, liveRedraw } from './live.js';

const app = document.getElementById('app');
let T = null; // the trip, once unlocked

/* ---------- small helpers ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parse = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = (iso) => { const d = parse(iso); return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const dayNum = (iso) => parse(iso).getDate();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);

// "?today=2026-12-18" lets us preview what the app looks like on a trip day.
function today() {
  const q = new URLSearchParams(location.search).get('today');
  return q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : iso(new Date());
}

const allBookings = () => T.journeys.flatMap((j) => (j.bookings || []).map((b) => ({ ...b, journey: j })));
const toBook = () => allBookings().filter((b) => b.status !== 'booked');

function status(j) {
  if (j.idea) return 'idea';
  const b = j.bookings || [];
  if (b.some((x) => x.status !== 'booked')) return 'book';
  if (j.booked || b.length) return 'booked';
  if (j.tapOn) return 'tap';
  if (j.steps.some((x) => x.taxi)) return 'hotel';
  return '';
}
const hotelFor = (date) => T.hotels.find((h) => h.checkIn <= date && date < h.checkOut);

/* ---------- shared pieces ---------- */
function bagBadge(bags) {
  if (bags === 'big') return `<span class="bag-badge bag-big">${I.suitcase()}${I.backpack()} Suitcases and backpacks</span>`;
  if (bags === 'small') return `<span class="bag-badge bag-small">${I.backpack()} Backpacks only</span>`;
  return `<span class="bag-badge bag-none">Day bags only</span>`;
}
function statusBadge(j) {
  const s = status(j);
  if (s === 'book') return '<span class="status st-book">Book now</span>';
  if (s === 'idea') return '<span class="status st-idea">Idea, not booked</span>';
  if (s === 'booked') return '<span class="status st-booked">Booked</span>';
  if (s === 'tap') return '<span class="status st-tap">Tap on with Suica</span>';
  if (s === 'hotel') return '<span class="status st-tap">Hotel books the taxi</span>';
  return '';
}
function journeyCard(j) {
  const first = (j.steps.find((x) => /\d/.test(x.time || '')) || {}).time || '';
  const st = status(j);
  const flag = st === 'book' ? '<span class="flag red">To book</span>' : st === 'idea' ? '<span class="flag idea">Idea</span>' : st === 'tap' ? '<span class="flag">Suica</span>' : '';
  const bags = j.bags === 'big' ? 'Big bags' : j.bags === 'small' ? 'Backpacks' : 'Day bags';
  return `<a class="lrow jrow" href="#/journey/${j.id}">${j.photo ? `<img class="lthumb" src="${j.photo}" alt="" loading="lazy">` : `<span class="lthumb">${I.kindTile(j.kind, 44)}</span>`}<span class="grow"><b>${esc(j.title)}</b><small>${first ? `${esc(first)} · ` : ''}${esc(j.sub)}</small><small>${bags}</small></span>${flag}${I.chevron(16)}</a>`;
}
// The day as a story in photo chapters: the morning at the hotel, then each journey, then tonight's hotel.
// Every time, ticket and place shows once. Morning-plan times that a journey step already covers are left
// out, tickets sit on the step they are for, places sit in the chapter they belong to.
// now: the Today tab. Steps already done are greyed with a tick, the one we are on is marked, and
// chapters that are finished or still to come fold to one photo row.
function storyNowMins(date) {
  const q = new URLSearchParams(location.search).get('now');
  if (q && /^\d{1,2}:\d{2}$/.test(q)) { const [h, m] = q.split(':').map(Number); return h * 60 + m; }
  const d = new Date();
  if (iso(d) !== date) return iso(d) < date ? -1 : 24 * 60;
  return d.getHours() * 60 + d.getMinutes();
}
function buildStory(date) {
  const js = T.journeys.filter((j) => j.date === date).map((j) => ({ j, first: j.steps.map((s) => clockOf(s.time, null)).find((x) => x !== null) ?? 9 * 60 }))
    .sort((a, b) => a.first - b.first).map((x) => x.j);
  const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const allSteps = js.flatMap((j) => j.steps.map((s) => ({ s, mins: clockOf(s.time, null) })));
  const covered = (x) => allSteps.some(({ s, mins }) => mins === x.mins || norm(s.title) === norm(x.title)
    || norm(s.title).includes(norm(showClock(x.mins))));
  const me = S.me();
  const tixBtn = (id) => {
    const k = T.tickets.find((x) => x.id === id);
    if (!k) return '';
    const seat = me && (k.seats || []).find((s) => s.name === me);
    return `<a class="st-tix" href="#/ticket/${k.id}">${I.qr(30)}<span class="grow"><b>${seat || (k.seats || []).length ? 'Show my ticket' : 'Show the ticket'}</b><small>${seat ? `Your seat: car ${esc(seat.car)}, seat ${esc(seat.seat)}` : esc(k.title)}</small></span>${I.chevron(16)}</a>`;
  };
  const row = (o) => ({ mins: null, time: '', icon: '', title: '', sub: '', href: '', tags: [], extra: '', ...o });
  const arrive = Math.max(-1, ...allSteps.map((x) => x.mins ?? -1));
  // Rows a journey step already says: check-in when a step checks us in, dinner when we only arrive late at night.
  const said = (x) => (/^Check in/.test(x.title) && allSteps.some(({ s }) => /check[ -]?in/i.test(s.title)))
    || (/^#\/dinner\//.test(x.href) && arrive >= 20 * 60);
  const extra = itemsFor(date).filter((x) => x.mins >= 0 && !/^#\/journey\//.test(x.href) && !said(x) && !(/^#\/morning\//.test(x.href) && covered(x)))
    .map((x) => row({ mins: x.mins, time: showClock(x.mins), icon: `<span class="st-ic">${x.icon}</span>`, title: x.title, sub: x.sub, href: x.href, hl: /^#\/morning\//.test(x.href) && /downstairs|lobby/i.test(x.title) }));
  const firstStart = js.length ? Math.min(...js.map((j) => j.steps.map((s) => clockOf(s.time, null)).find((x) => x !== null) ?? 9 * 60)) : 24 * 60;
  const early = (x) => /^#\/morning\//.test(x.href) || /^Check out/.test(x.title);
  const morningRows = extra.filter((x) => x.mins < firstStart || (early(x) && !js.length));
  const laterRows = extra.filter((x) => !morningRows.includes(x));
  const chapters = [];
  const outH = T.hotels.find((h) => h.checkOut === date);
  const stayH = hotelFor(date);
  const wakeH = outH || (stayH && stayH.checkIn !== date ? stayH : null);
  const bagChip = (b) => b === 'big' ? `<span class="st-bag">${I.suitcase(18)}${I.backpack(18)} Suitcases</span>` : b === 'small' ? `<span class="st-bag">${I.backpack(18)} Backpacks only</span>` : '';
  if (morningRows.length) {
    chapters.push({ title: wakeH ? `Morning at ${wakeH.short}` : 'Morning at home', img: wakeH && wakeH.img, kind: 'walk', hotel: true,
      link: morningFor(date) ? [`#/morning/${date}`, isGrownUp() ? 'Change times' : 'Morning plan'] : null, rows: morningRows.sort((a, b) => a.mins - b.mins) });
  }
  js.forEach((j) => {
    const bookings = j.bookings || [];
    const rows = j.steps.map((s, i) => {
      const b = s.booking && bookings.find((x) => x.id === s.booking);
      const pics = (s.go && s.go.pics) || [];
      const tags = [];
      if (s.go) tags.push(`${I.tripMap(16)} Map${s.go.time ? ` · ${esc(s.go.time)}` : ''}`);
      if (pics.length > 1) tags.push(`📷 ${pics.length} photos`);
      return row({
        mins: clockOf(s.time, null), time: s.time || '', title: s.title, sub: s.detail, href: `#/step/${j.id}.${i}`, tags,
        icon: pics.length ? `<img class="st-thumb" src="${esc(pics[0][0])}" alt="" loading="lazy">` : `<span class="st-ic">${I.kindTile(s.kind, 36, true)}</span>`,
        back: s.back && !(j.steps[i - 1] || {}).back,
        extra: `${s.taxi ? taxiSlot(s.taxi) : ''}${b && b.status === 'booked' && b.ticket ? tixBtn(b.ticket) : ''}${s.story && storyOf(s.story) ? `<a class="st-tix st-story" href="#/story/${s.story}">📖 <span class="grow"><b>${esc(storyOf(s.story).button || 'Read the story')}</b></span>${I.chevron(16)}</a>` : ''}`
      });
    });
    // Morning-plan times that fall inside this journey go in among its steps, by time.
    const start = rows.map((r) => r.mins).find((m) => m !== null) ?? 9 * 60;
    const lastM = [...rows].reverse().map((r) => r.mins).find((m) => m !== null) ?? start;
    laterRows.filter((x) => /^#\/morning\//.test(x.href) && x.mins >= start && x.mins <= lastM && !x.used).forEach((x) => {
      x.used = true;
      const at = rows.findIndex((r) => r.mins !== null && r.mins > x.mins);
      rows.splice(at < 0 ? rows.length : at, 0, x);
    });
    const st = status(j);
    const foot = [];
    if (j.kind === 'plane' && T.tickets.some((k) => k.id === 'flights')) foot.push(tixBtn('flights'));
    if (j.kind === 'plane' && date === T.start && T.vjwCodes) foot.push(`<a class="st-tix" href="#/doc/vjw">${I.qr(30)}<span class="grow"><b>Visit Japan Web QR codes</b><small>Immigration and customs when we land</small></span>${I.chevron(16)}</a>`);
    const place = T.places.find((p) => p.date === date && p.id === j.id);
    chapters.push({ title: j.title, img: j.photo || (place && place.img), kind: j.kind, jid: j.id, bags: bagChip(j.bags),
      flag: st === 'book' && isGrownUp() ? '<span class="flag red">To book</span>' : st === 'idea' ? '<span class="flag idea">Idea</span>' : '',
      link: [`#/journey/${j.id}`, 'Details'], rows, foot, places: place ? [place] : [] });
  });
  const tonightH = hotelFor(date);
  const left = laterRows.filter((x) => !x.used);
  // Check-in opens before we get there: show it without a time, first thing tonight.
  left.forEach((x) => { if (/^Check in/.test(x.title) && x.mins < arrive) { x.mins = -1; x.time = ''; } });
  const placesLeft = T.places.filter((p) => p.date === date && !js.some((j) => j.id === p.id));
  if (tonightH && (left.length || placesLeft.length || tonightH !== wakeH)) {
    chapters.push({ title: `Tonight: ${tonightH.short}`, img: tonightH.img, kind: 'walk', tonight: true, hotel: true,
      link: [`#/hotel/${tonightH.id}`, 'Hotel'], rows: left.sort((a, b) => a.mins - b.mins), places: placesLeft });
  } else if (chapters.length) {
    const last = chapters[chapters.length - 1];
    last.rows.push(...left.sort((a, b) => a.mins - b.mins));
    last.places = [...(last.places || []), ...placesLeft];
  }
  // Tickets for the day that no step carries (bought in the app, or dated today only).
  const shown = new Set(js.flatMap((j) => j.steps.map((s) => ((j.bookings || []).find((b) => b.id === s.booking) || {}).ticket)).filter(Boolean));
  if (js.some((j) => j.kind === 'plane')) shown.add('flights');
  const other = T.tickets.filter((k) => k.date === date && !shown.has(k.id));
  return { chapters, other, tixBtn };
}
function storyRow(r, cls = '') {
  const m = /^(\d{1,2}:\d{2})\s*(am|pm)\b/i.exec(r.time || '');
  const time = m ? `${m[1]}<small>${m[2].toLowerCase()}</small>` : `<small>${esc(r.time || '')}</small>`;
  return `${r.back ? `<p class="ds-back">${I.hotel(20)} Getting back to the hotel</p>` : ''}<div class="st-row${r.hl ? ' hl' : ''}${cls}">
    <a class="st-open" href="${r.href}"><span class="st-time">${time}</span>${r.icon}<span class="grow"><b>${esc(r.title)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}${r.tags.length ? `<span class="st-tags">${r.tags.map((t) => `<i>${t}</i>`).join('')}</span>` : ''}</span>${cls.includes('done') ? `<span class="st-done" aria-label="Done">✓</span>` : I.chevron(16)}</a>
    ${r.extra ? `<div class="st-extra">${r.extra}</div>` : ''}
  </div>`;
}
const storyBanner = (c, n) => `<div class="st-banner${c.hotel ? ' hotel' : ''}${c.img ? '' : ' plain'}">${c.img ? `<img src="${esc(c.img)}" alt="" loading="lazy">` : `<span class="st-noimg" style="background:${(I.KIND[c.kind] || I.KIND.walk).tint}">${I.kindTile(c.kind, 64, true)}</span>`}
  <span class="st-num${c.tonight ? ' night' : ''}">${n}</span>${c.bags ? `<span class="st-bags">${c.bags}</span>` : ''}</div>`;
function dayStory(date, { now = false } = {}) {
  const { chapters, other } = buildStory(date);
  if (!chapters.length && !other.length) return '';
  const nowM = now ? storyNowMins(date) : null;
  // Which rows are done: a row is done once the next timed row has started.
  const flat = chapters.flatMap((c, ci) => c.rows.map((r) => ({ r, ci })));
  let lastM = -1;
  flat.forEach((x) => { if (x.r.mins !== null && x.r.mins >= 0) lastM = x.r.mins; x.m = x.r.mins !== null && x.r.mins >= 0 ? x.r.mins : lastM; });
  const curI = now ? flat.reduce((a, x, i) => (x.m <= nowM && x.m >= 0 ? i : a), -1) : -1;
  const openCh = now ? (curI >= 0 ? flat[curI].ci : 0) : -1;
  const html = chapters.map((c, ci) => {
    const rowsH = c.rows.map((r) => {
      const i = flat.findIndex((x) => x.r === r);
      return storyRow(r, now && i < curI ? ' done' : now && i === curI ? ' cur' : '');
    }).join('');
    const placeH = (c.places || []).map((p) => `<a class="st-more" href="#/place/${p.id}">${p.img === c.img ? `<span class="st-ic">${I.tripMap(30)}</span>` : `<img src="${esc(p.img)}" alt="" loading="lazy">`}<span class="grow"><b>Explore ${esc(p.name)}</b><small>${esc(p.note || '')}</small></span>${I.chevron(16)}</a>`).join('');
    const span = c.rows.map((r) => r.mins).filter((m) => m !== null && m >= 0);
    const when = span.length ? `${showClock(span[0])}${span.length > 1 ? ` to ${showClock(span[span.length - 1])}` : ''}` : '';
    const head = `<div class="st-head"><span class="grow"><b>${esc(c.title)}</b>${when ? `<small>${when}</small>` : ''}</span>${c.flag || ''}${c.link ? `<a class="st-link" href="${c.link[0]}">${esc(c.link[1])} ${I.chevron(12)}</a>` : ''}</div>`;
    const body = `${head}<div class="st-rows">${rowsH}</div>${(c.foot || []).length ? `<div class="st-extra">${c.foot.join('')}</div>` : ''}${placeH}`;
    if (!now || ci === openCh) return `<section class="st-ch">${storyBanner(c, ci + 1)}${body}</section>`;
    const done = ci < openCh;
    return `<details class="st-ch st-fold${done ? ' was' : ''}"><summary>${c.img ? `<img src="${esc(c.img)}" alt="">` : `<span class="st-noimg sm" style="background:${(I.KIND[c.kind] || I.KIND.walk).tint}">${I.kindTile(c.kind, 40, true)}</span>`}<span class="grow"><b>${ci + 1} · ${esc(c.title)}</b><small>${done ? 'Done' : when || 'Later'}${c.rows.some((r) => r.extra.includes('st-tix')) ? ' · ticket inside' : ''}</small></span>${done ? '<span class="st-done" aria-label="Done">✓</span>' : I.chevron(16)}</summary>${body}</details>`;
  }).join('');
  const otherH = other.length ? `<div class="section"><p class="section-title">Other tickets today</p><div class="list">${other.map((k) => `<a class="lrow" href="#/ticket/${k.id}"><span class="lthumb">${I.kindTile(k.kind, 40)}</span><span class="grow"><b>${esc(k.title)}</b>${k.detail ? `<small>${esc(k.detail)}</small>` : ''}</span><span class="tix-btn">Show</span></a>`).join('')}</div></div>` : '';
  return `<div class="section st-story">${html}</div>${otherH}`;
}
// What is happening now and next on the Today tab, from the same rows as the story.
function storyNow(date) {
  const { chapters } = buildStory(date);
  const nowM = storyNowMins(date);
  const flat = chapters.flatMap((c) => c.rows.map((r) => ({ r, c })));
  let cur = null; let next = null;
  flat.forEach((x) => { if (x.r.mins === null || x.r.mins < 0) return; if (x.r.mins <= nowM) cur = x; else if (!next) next = x; });
  return { cur, next, nowM };
}
// One step of a journey, opened from a day or a journey: a street map with the way to go, how long it
// takes, which line and platform, and buttons for turn-by-turn directions in Apple Maps or Google Maps.
function stepPage(arg) {
  const [jid, n] = String(arg || '').split('.');
  const j = T.journeys.find((x) => x.id === jid);
  const i = Number(n);
  const s = j && j.steps[i];
  if (!s) return notFound();
  const g = s.go || null;
  const b = s.booking && (j.bookings || []).find((x) => x.id === s.booking);
  const prev = i > 0 ? `#/step/${j.id}.${i - 1}` : '';
  const next = i < j.steps.length - 1 ? `#/step/${j.id}.${i + 1}` : '';
  const ll = (p) => `${p[1]},${p[2]}`;
  const dest = g && (g.to[3] || ll(g.to));
  const fly = g && g.mode === 'car' ? ['d', 'driving'] : g && g.mode === 'walk' ? ['w', 'walking'] : ['r', 'transit'];
  const boat = g && g.mode === 'boat';
  const apple = g && g.from && !boat ? `https://maps.apple.com/?saddr=${encodeURIComponent(ll(g.from))}&daddr=${encodeURIComponent(dest)}&dirflg=${fly[0]}`
    : g ? `https://maps.apple.com/?q=${encodeURIComponent(dest)}&ll=${encodeURIComponent(ll(g.to))}` : `https://maps.apple.com/?q=${encodeURIComponent(s.title)}`;
  const google = g && g.from && !boat ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(ll(g.from))}&destination=${encodeURIComponent(dest)}&travelmode=${fly[1]}`
    : g ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(dest)}` : '';
  return `<div class="screen step-screen">
    <div class="plain-head"></div>
    <div class="card lift overlap">
      <p class="eyebrow">${fmt(j.date)} · ${esc(j.title)} · Step ${i + 1} of ${j.steps.length}</p>
      <div class="row" style="gap:12px;margin-top:8px">${I.kindTile(s.kind, 52, true)}<div class="grow">${s.time ? `<p class="ds-time" style="font-size:15px">${esc(s.time)}</p>` : ''}<h1 style="font-size:22px">${esc(s.title)}</h1></div></div>
      ${s.detail ? `<p class="sub" style="font-size:15px;margin-top:10px">${esc(s.detail)}</p>` : ''}
    </div>
    ${g && g.pics && g.pics.length ? `<div class="section"><p class="section-title">What it looks like</p><div class="step-pics">${g.pics.map(([src, cap], k) => `<figure class="step-pic"><a href="${esc(src)}" target="_blank" rel="noopener"><img src="${esc(src)}" alt="${esc(cap)}" loading="lazy"></a><figcaption><b>${k + 1}</b>${esc(cap)}</figcaption></figure>`).join('')}</div></div>` : ''}
    ${g ? `<div class="section">
      <div class="step-map" data-stepmap="${esc(j.id)}.${i}"></div>
      <div class="sm-key">${g.from ? `<span><i class="sm-dot from"></i>${esc(g.from[0])}</span>` : ''}<span><i class="sm-dot to"></i>${esc(g.to[0])}</span></div>
      ${g.time ? `<p class="step-time">${I.kindTile(g.mode === 'walk' ? 'walk' : s.kind, 30, true)}<span>${esc(g.time)}</span></p>` : ''}
    </div>` : ''}
    ${g && g.info && g.info.length ? `<div class="section"><div class="list step-info">${g.info.map(([k, v]) => `<div class="lrow"><span class="si-k">${esc(k)}</span><span class="grow si-v">${esc(v)}</span></div>`).join('')}</div></div>` : ''}
    ${g && g.how && g.how.length ? `<div class="section"><p class="section-title">Exactly what to do</p><ol class="step-how">${g.how.map((h) => `<li>${esc(h)}</li>`).join('')}</ol></div>` : ''}
    ${s.taxi || (b && b.status === 'booked' && b.ticket) ? `<div class="section">${s.taxi ? taxiSlot(s.taxi) : ''}${b && b.status === 'booked' && b.ticket ? `<a class="ticket-slot" href="#/ticket/${b.ticket}">${I.qr(40)}<p><b>Booked.</b> Tap for the booking number and QR code.</p></a>` : ''}</div>` : ''}
    <div class="section"><div class="stack tight">
      <a class="btn" href="${apple}" target="_blank" rel="noopener">${boat ? 'Show where it ends' : !g || !g.from ? 'Show it' : g.mode === 'walk' ? 'Walking directions' : g.mode === 'car' ? 'Driving route' : 'Train directions'} in Apple Maps ${I.external()}</a>
      ${google ? `<a class="btn ghost" href="${google}" target="_blank" rel="noopener">Or in Google Maps ${I.external()}</a>` : ''}
    </div>
    ${g ? '<p class="small-print">Apple Maps and Google Maps show the live walk, every turn and the next trains.</p>' : ''}</div>
    <div class="section"><div class="step-nav">
      ${prev ? `<a class="btn ghost" href="${prev}">${I.back()} Step ${i}</a>` : '<span></span>'}
      ${next ? `<a class="btn ghost" href="${next}">Step ${i + 2} ${I.chevron(14)}</a>` : `<a class="btn ghost" href="#/journey/${j.id}">Whole journey ${I.chevron(14)}</a>`}
    </div></div>
    <div class="end-space"></div>
  </div>`;
}
function wireStep(root) {
  const el = root.querySelector('[data-stepmap]');
  if (!el) return;
  const [jid, n] = el.dataset.stepmap.split('.');
  const g = T.journeys.find((x) => x.id === jid).steps[Number(n)].go;
  const from = g.from && [g.from[1], g.from[2]];
  const to = [g.to[1], g.to[2]];
  drawStepMap(el, {
    mode: g.mode,
    pts: from ? [from, ...(g.via || []), to] : [to],
    zoom: g.zoom,
    pins: [...(from ? [{ ll: from, label: esc(g.from[0]) }] : []), ...(g.stops || []).map((p) => ({ ll: [p[1], p[2]], label: esc(p[0]), small: true })), { ll: to, label: esc(g.to[0]), end: true }]
  });
}
const header = (title, lead, color, dark = false) => `
  <header class="bar plain">
    <div class="back-space"></div>
    <h1>${title}</h1>
    ${lead ? `<p class="lead">${lead}</p>` : ''}
  </header>`;

/* ---------- screens ---------- */
function home() {
  const t = today();
  const before = t < T.start;
  const after = t > T.end;
  const during = !before && !after;
  const left = daysBetween(t, T.start);
  const todo = toBook();
  const m = morningFor(t);
  const times = m ? S.timesFor(m) : [];
  const lobby = times.find((x) => x.kind === 'lobby') || times[times.length - 1];
  const rest = times.filter((x) => x !== lobby && x.kind);
  const me = S.me();
  const k = me && T.tickets.find((x) => x.date >= t && daysBetween(t, x.date) <= 1 && (x.seats || []).some((s) => s.name === me));
  const seat = k && k.seats.find((x) => x.name === me);
  const tonight = hotelFor(t);
  const items = during ? itemsFor(t).filter((x) => x.mins >= 0 && !(lobby && x.title === lobby.title) && !rest.some((r) => r.title === x.title)).sort((a, b) => a.mins - b.mins) : [];
  const allDay = during ? itemsFor(t).filter((x) => x.mins < 0) : [];
  const nowD = new Date();
  const ready = readyGaps();
  const msg = S.messages().slice(-1)[0];
  const n = unread();
  const top = during ? `${fmt(t)} · Day ${daysBetween(T.start, t) + 1} of ${daysBetween(T.start, T.end) + 1}` : before ? `${left} ${left === 1 ? 'day' : 'days'} to go` : 'Home again';
  const dayTitle = during ? (T.journeys.find((j) => j.date === t) || {}).title || (tonight ? tonight.city : '') : T.title;
  return `<div class="screen today">
    <header class="t-head">
      <div class="row"><p class="t-date grow">${top}</p><a class="me-btn" href="${me ? '#/settings' : '#/me'}" aria-label="Settings">${me ? esc(me) : 'Who are you?'} ${I.gear(18)}${ready.mine.length ? '<b class="me-dot" aria-label="Not set up yet"></b>' : ''}</a></div>
      <h1>${(() => { const out = T.hotels.find((h) => h.checkOut === t); return during && tonight ? (out ? `${esc(out.city)} to ${esc(tonight.city)}` : esc(tonight.city)) : esc(T.title); })()}</h1>
    </header>
    <div class="t-photo"><img src="${heroPhoto(t, during, tonight)}" alt=""></div>
    ${newMessages(n)}
    ${before ? (() => { const go = leaveAt(); const close = go - Date.now() <= 2 * 86400000; return `<a class="now" href="#/days/${T.start}">
      <p class="now-k">We fly ${fmt(T.start)}${close ? ` · leave home ${showClock(leaveMins())}` : ''}</p>
      ${close ? `<p class="now-t clock" data-countdown="${go}">${countdown(go)}</p>` : `<p class="now-t">${left}<span>${left === 1 ? 'day to go' : 'days to go'}</span></p>`}
      <p class="now-s">${(() => { const f = T.journeys.find((j) => j.date === T.start); return f ? esc(f.title) + ' · ' + esc(f.sub) : ''; })()}</p>
      <p class="now-go">See the whole trip ${I.chevron(14)}</p>
    </a>`; })() : ''}
    ${before ? `${todo.length && isGrownUp() ? `<div class="section"><p class="h2">Still to book <span class="fam-n">${todo.length}</span></p><div class="list">${todo.map((b) => `<a class="lrow" href="#/journey/${b.journey.id}"><span class="lt">${dayNum(b.journey.date)}<i>Dec</i></span><span class="grow"><b>${esc(b.label)}</b><small>${esc(b.site || '')}</small></span><span class="flag red">Book</span>${I.chevron(16)}</a>`).join('')}</div></div>` : ''}
    <div class="section"><p class="h2">First day · ${fmt(T.start)}</p><div class="list">${itemsFor(T.start).sort((a, b) => a.mins - b.mins).map((x) => `<a class="lrow" href="${x.href}"><span class="lt">${x.mins < 0 ? 'Later' : showClock(x.mins).replace(/(am|pm)$/, '<i>$1</i>')}</span><span class="grow"><b>${esc(x.title)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span>${I.chevron(16)}</a>`).join('')}</div></div>` : ''}
    ${(() => {
      const sn = during ? storyNow(t) : null;
      const lobbyM = lobby ? clockOf(lobby.time, null) : null;
      if (lobby && (!sn || lobbyM === null || sn.nowM <= lobbyM)) return `<a class="now" href="#/morning/${t}">
      <p class="now-k">Be downstairs by</p>
      <p class="now-t">${esc(lobby.time.replace(/(am|pm)$/, ''))}<span>${esc((lobby.time.match(/(am|pm)$/) || [''])[0])}</span></p>
      <p class="now-s">${esc(lobby.title)}${lobby.detail ? ` · ${esc(lobby.detail)}` : ''}</p>
    </a>`;
      const x = sn && (sn.cur || sn.next);
      if (!x) return '';
      const pic = (/src="([^"]+)"/.exec(x.r.icon) || [])[1] || x.c.img;
      const tm = showClock(x.r.mins);
      return `<a class="now now-pic" href="${x.r.href}">${pic ? `<img src="${esc(pic)}" alt="">` : ''}<div class="now-body">
      <p class="now-k">${sn.cur ? 'Now' : 'Next'} · ${esc(x.c.title)}</p>
      <p class="now-t">${tm.replace(/(am|pm)$/, '<span>$1</span>')}</p>
      <p class="now-s">${esc(x.r.title)}</p>
      ${sn.cur && sn.next ? `<p class="now-n">Next: ${showClock(sn.next.r.mins)} ${esc(sn.next.r.title)}</p>` : ''}
    </div></a>`;
    })()}
    ${k && k.date !== t ? `<a class="tix" href="#/ticket/${k.id}">${I.qr(44)}<span class="grow"><b>${esc(k.title)}${k.date === t ? '' : ' · tomorrow'}</b><small>Car ${esc(seat.car)}, seat ${esc(seat.seat)}</small></span><span class="tix-btn">Show ticket</span></a>` : ''}
    ${disneyTile({ T, esc, today })}
    ${during ? parkEntry(t) : ''}
    ${during ? todayTix(t) : ''}
    ${during ? `<div class="today-steps">${dayStory(t, { now: true })}</div><p class="small-print"><a href="#/days/${t}">See today on the Days tab ${I.chevron(12)}</a></p>` : ''}
    ${!during && (items.length || allDay.length) ? `<div class="section"><p class="h2">Today</p><div class="list">${items.map((x) => `<a class="lrow" href="${x.href}"><span class="lt">${showClock(x.mins).replace(/(am|pm)$/, '<i>$1</i>')}</span><span class="grow"><b>${esc(x.title)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span>${/journey/.test(x.href) && isGrownUp() && status(T.journeys.find((j) => x.href.endsWith(j.id))) === 'book' ? '<span class="flag red">To book</span>' : ''}${I.chevron(16)}</a>`).join('')}${allDay.map((x) => `<a class="lrow" href="${x.href}"><span class="lt">Today</span><span class="grow"><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></span>${I.chevron(16)}</a>`).join('')}</div></div>` : ''}
    ${msg && !n ? `<div class="section"><p class="h2">Family</p><a class="list lrow msg" href="#/chat/family"><span class="grow"><b>${esc(msg.from)}</b><small>${esc(msg.text)}</small></span>${I.chevron(16)}</a></div>` : ''}
    <div class="section"><div class="quick">
      <a href="#/money"><span>¥</span>Money</a>
      <a href="#/phrases"><span lang="ja">あ</span>Phrases</a>
      <a href="#/weather"><span data-weather="temp">${I.weatherIcon('part', 28)}</span>Weather</a>
      <a href="https://maps.apple.com/?q=7-Eleven" target="_blank" rel="noopener"><span>7</span>7-Eleven</a>
      <a href="https://maps.apple.com/?q=restaurants" target="_blank" rel="noopener"><span>🍜</span>Food</a>
    </div></div>
    ${todo.length && isGrownUp() && !before ? `<div class="section"><a class="list lrow" href="#/tickets"><span class="grow"><b>Still to book</b><small>${esc(summariseTodo(todo))}</small></span><span class="flag red">${todo.length}</span>${I.chevron(16)}</a></div>` : ''}
    <p class="small-print" style="margin-top:20px">Trip details updated ${fmt(T.updated)}</p>
    <div class="end-space"></div>
  </div>`;
}

// What still needs setting up: apps to install, reminders, and who is using this phone.
function readyGaps() {
  const me = S.me();
  const mine = [];
  const others = [];
  if (!me) return { mine: ['Pick your name'], others, href: '#/me' };
  const got = S.apps();
  const has = (a, n) => !!((got[a.id] || {})[n]);
  const needs = (a, n) => a.who === 'all' || (T.parents || []).includes(n);
  const missing = APPS.filter((a) => needs(a, me) && !has(a, me));
  if (missing.length) mine.push(missing.length === 1 ? `Install ${missing[0].name}` : `${missing.length} apps to install`);
  if (pushSupported() && !pushOn()) mine.push('Reminders off');
  if (isGrownUp()) {
    const behind = NAMES().filter((n) => n !== me && APPS.some((a) => needs(a, n) && !has(a, n)));
    if (behind.length) others.push(`${behind.length > 2 ? `${behind.length} others` : behind.join(' and ')} still need apps`);
  }
  return { mine, others, href: '#/apps' };
}

// The photo at the top of Today: where we sleep tonight, or Mt Fuji before and after the trip.
const heroPhoto = (t, during, tonight) => (during && tonight && tonight.img) || 'img/places/p-kawaguchiko.jpg';

// When we leave home on the first day (the first thing on the plan), as a time on this phone.
const leaveMins = () => Math.max(0, Math.min(...itemsFor(T.start).map((x) => x.mins).filter((m) => m >= 0), 6 * 60));
const leaveAt = () => parse(T.start).getTime() + leaveMins() * 60000;
function countdown(at) {
  const ms = Math.max(0, at - Date.now());
  const sec = Math.floor(ms / 1000);
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
  const pad = (v) => String(v).padStart(2, '0');
  return ms ? `${d ? `${d}<i>d</i> ` : ''}${d ? pad(h) : h}<i>h</i> ${pad(m)}<i>m</i> ${pad(x)}<i>s</i>` : 'Time to go!';
}
setInterval(() => { document.querySelectorAll('[data-countdown]').forEach((el) => { el.innerHTML = countdown(Number(el.dataset.countdown)); }); }, 1000);

// Unread messages (family and your private chats), right at the top of Today. Tap one to open its chat.
function newMessages(n) {
  if (!n) return '';
  const me = S.me();
  const keys = [null, ...myChats().map((c) => c.key)];
  const list = keys.flatMap((k) => S.messages(k).filter((m) => m.from !== me && m.at > seen(k))).sort((a, b) => a.at - b.at).slice(-3);
  const cut = (x) => (x.length > 120 ? `${x.slice(0, 118)}…` : x);
  return `<div class="section"><p class="h2">New messages <span class="fam-n">${n}</span></p><div class="list">${list.map((m) => `<a class="lrow msg" href="#/chat/${m.chat || 'family'}"><span class="grow"><b style="color:${nameColour(m.from)}">${m.chat ? '🔒 ' : ''}${esc(m.from)}${m.chat && chatPeople(m.chat).length > 2 ? ` in ${esc(chatName(m.chat))}` : ''}</b><small>${esc(cut(textOf(m)))}</small></span><span class="flag">${timeStr(m.at)}</span></a>`).join('')}${n > 3 ? `<a class="lrow" href="#/chat"><span class="grow"><b>${n - 3} more</b></span>${I.chevron(16)}</a>` : ''}</div></div>`;
}

// Once the trip is over every day is "past", so all days and tickets show again, with no Past button.
const tripOver = () => today() > T.end;
const isGrownUp = () => !!S.parent() || (T.parents || []).includes(S.me());

// Your own ticket for today, or the next one with your seat, so it is one tap from opening the app.
function myTicketCard(t) {
  const me = S.me();
  if (!me) return '';
  const k = T.tickets.find((x) => x.date >= t && (x.seats || []).some((s) => s.name === me));
  if (!k || (k.date !== t && daysBetween(t, k.date) > 1)) return '';
  const s = k.seats.find((x) => x.name === me);
  return `<div class="section"><a class="card card-link my-ticket" href="#/ticket/${k.id}">${I.kindTile(k.kind, 52)}<span class="grow"><span class="eyebrow" style="display:block">Your ticket · ${k.date === t ? 'today' : 'tomorrow'}</span><span class="title" style="display:block;margin-top:2px">${esc(k.title)}</span><span class="sub" style="display:block">Car ${esc(s.car)}, seat ${esc(s.seat)}. Tap to show the code.</span></span>${I.chevron()}</a></div>`;
}

function latestMessage() {
  const list = S.messages();
  const m = list[list.length - 1];
  const n = unread();
  if (!m) return '';
  return `<div class="section"><a class="card card-link" href="#/chat/family">${I.chat(36)}<span class="grow"><span class="eyebrow" style="display:block">${n ? `${n} new message${n > 1 ? 's' : ''}` : 'Latest message'}</span><span class="sub" style="display:block;color:var(--ink)"><b style="color:${nameColour(m.from)}">${esc(m.from)}:</b> ${esc(m.text.length > 90 ? `${m.text.slice(0, 88)}…` : m.text)}</span></span>${I.chevron()}</a></div>`;
}

function homeMornings(t) {
  const tom = iso(new Date(parse(t).getTime() + 86400000));
  const cards = [];
  const mt = morningFor(t);
  if (mt) cards.push(morningCard(mt, 'Today'));
  const mn = morningFor(tom);
  if (mn) cards.push(morningCard(mn, 'Tomorrow'));
  return cards.length ? `<div class="section stack tight">${cards.join('')}</div>` : '';
}

function summariseTodo(todo) {
  const n = { parking: 0, bullet: 0, bus: 0, van: 0 };
  todo.forEach((b) => {
    if (b.id === 'p7') n.parking++;
    else if (b.id.startsWith('nozomi')) n.bullet++;
    else if (b.id.startsWith('bus')) n.bus++;
    else n.van++;
  });
  const p = [];
  if (n.parking) p.push('Parking');
  if (n.bullet) p.push(`${n.bullet} bullet train${n.bullet > 1 ? 's' : ''}`);
  if (n.bus) p.push(`${n.bus} bus${n.bus > 1 ? 'es' : ''}`);
  if (n.van) p.push(`${n.van} airport van${n.van > 1 ? 's' : ''}`);
  return p.join(', ');
}

const FILTERS = [
  { id: 'all', label: 'All', kinds: null },
  { id: 'bullet', label: 'Bullet trains', kinds: ['bullet'] },
  { id: 'road', label: 'Cars and vans', kinds: ['car', 'van'] },
  { id: 'metro', label: 'Trains', kinds: ['metro'] },
  { id: 'bus', label: 'Bus', kinds: ['bus'] },
  { id: 'plane', label: 'Planes', kinds: ['plane'] }
];
let tripFilter = 'all';

// Getting around: the journey cards under each date, as before. Tap a date to fold that day up or open it again.
let closedDays = new Set();
function trip() {
  const f = FILTERS.find((x) => x.id === tripFilter) || FILTERS[0];
  const list = T.journeys.filter((j) => !f.kinds || f.kinds.includes(j.kind));
  const t = today();
  const allDates = [...new Set(list.map((j) => j.date))];
  const dates = past.show || tripOver() ? allDates : allDates.filter((d) => d >= t);
  const pastN = allDates.length - dates.length;
  const groups = dates.map((d) => {
    const js = list.filter((j) => j.date === d);
    const open = !closedDays.has(d);
    return `<div class="day-group${open ? ' open' : ''}">
      <button type="button" class="day-label day-toggle" data-day="${d}" aria-expanded="${open}">
        <span class="grow">${fmt(d)}${d === t ? '<span class="today-pill">Today</span>' : ''}${open ? '' : `<small>${js.length} journey${js.length > 1 ? 's' : ''}</small>`}</span>
        <span class="day-chev">${I.chevron(18)}</span>
      </button>
      ${open ? `<div class="list">${js.map(journeyCard).join('')}</div>` : ''}
    </div>`;
  }).join('');
  const todo = T.journeys.filter((j) => status(j) === 'book').length;
  return `<div class="screen">
    ${header('Getting around', `${T.journeys.length} journeys · ${todo} still to book`, 'var(--blue)')}
    <div class="section" style="padding-bottom:0"><a class="card card-link money-link" href="#/days"><span class="money-icon" style="background:#0E7FA0">🗾</span><span class="grow"><span class="title" style="display:block">Day by day, with maps</span><span class="sub" style="display:block">Where we are each day, and our plans</span></span>${I.chevron()}</a>${bagsLink('Where the suitcases are each day, and sending them ahead')}</div>
    ${T.transportNote ? `<div class="section" style="padding-bottom:0"><a class="note note-green card-link" href="#/taxis"><span style="flex-shrink:0">${I.kindTile('van', 44)}</span><div class="grow"><p class="title">${esc(T.transportNote.title)}</p><p>${esc(T.transportNote.text)}</p></div><span class="note-go">${I.chevron(18)}</span></a></div>` : ''}
    <div class="day-tools">${!tripOver() && (pastN || past.show) ? `<button type="button" class="chip" data-act="show-past" aria-pressed="${past.show}">${past.show ? 'Hide past days' : `Show ${pastN} past day${pastN > 1 ? 's' : ''}`}</button>` : ''}<button type="button" class="chip" data-act="open-all">Expand all</button><button type="button" class="chip" data-act="close-all">Collapse all</button></div>
    <div class="section stack" style="padding-top:6px">${groups || '<p class="empty">Nothing here.</p>'}</div>
    <div class="end-space"></div>
  </div>`;
}

// Step through the trip one journey at a time: buttons at the bottom, or swipe left and right.
function journeyNav(j) {
  const i = T.journeys.indexOf(j);
  const prev = T.journeys[i - 1];
  const next = T.journeys[i + 1];
  const btn = (x, dir) => x ? `<a class="jnav ${dir}" href="#/journey/${x.id}" data-swipe="${dir}">${dir === 'prev' ? I.back() : ''}<span class="grow"><small>${dir === 'prev' ? 'Before' : 'Next'} · ${esc(fmt(x.date))}</small><b>${esc(x.title)}</b></span>${dir === 'next' ? I.chevron(18) : ''}</a>` : '<span class="jnav empty"></span>';
  return `<div class="section jnav-row">${btn(prev, 'prev')}${btn(next, 'next')}</div>`;
}

function journey(id) {
  const j = T.journeys.find((x) => x.id === id);
  if (!j) return notFound();
  const k = I.KIND[j.kind];
  const t = today();
  const bookings = j.bookings || [];
  const todo = bookings.filter((b) => b.status !== 'booked');
  const tonight = hotelFor(j.date);
  const isLastOfDay = T.journeys.filter((x) => x.date === j.date).pop() === j;

  const head = j.photo
    ? `<div class="photo-head"><img src="${j.photo}" alt=""></div>`
    : `<div class="plain-head"></div>`;

  let bagNote;
  if (j.bags === 'big') bagNote = `<div class="note note-orange"><span style="display:flex;flex-shrink:0">${I.suitcase(44)}${I.backpack(40)}</span><div><p class="title">Suitcases and backpacks</p><p>Everyone brings their big suitcase and their backpack.</p></div></div>`;
  else if (j.bags === 'small') bagNote = `<div class="note note-green"><span style="flex-shrink:0">${I.backpack(48)}</span><div><p class="title">Backpacks only today</p><p>${esc(j.bagNote || 'Just your backpack today.')}</p></div></div>`;
  else bagNote = `<div class="note note-blue"><div><p class="title">Day bags only</p><p>Leave the big bags at the hotel. Bring water, a jacket and your Suica.</p></div></div>`;
  const bd = bagDayFor(j.date);
  if (bd) bagNote = bagNote.replace(/^<div class="note([^"]*)">([\s\S]*)<\/div>$/, `<a class="note$1 card-link" href="#/bagday/${bd.id}">$2<span class="note-go">${I.chevron(18)}</span></a>`);

  const steps = j.steps.map((s, i) => {
    const b = s.booking && bookings.find((x) => x.id === s.booking);
    const homeBar = s.back && !(j.steps[i - 1] || {}).back ? `<div class="home-bar">${I.hotel(28)} Getting back to the hotel</div>` : '';
    return `${homeBar}<div class="step">
      <div class="rail">${I.kindTile(s.kind, 60, true)}${i < j.steps.length - 1 ? '<div class="line"></div>' : ''}</div>
      <div class="body">
        <a class="step-open" href="#/step/${j.id}.${i}"><span class="grow">
        <span class="time">${esc(s.time)}</span>
        <span class="title" style="margin-top:2px">${esc(s.title)}</span>
        <span class="detail">${esc(s.detail)}</span>
        ${s.go ? `<span class="ds-map">${I.tripMap(18)} Map${s.go.time ? ` · ${esc(s.go.time)}` : ''}${s.go.pics && s.go.pics.length ? ` · 📷 ${s.go.pics.length} photo${s.go.pics.length > 1 ? "s" : ""}` : ''}</span>` : ''}
        </span>${I.chevron(16)}</a>
        ${s.taxi ? taxiSlot(s.taxi) : ''}
        ${b ? (b.status === 'booked' && b.ticket ? `<a class="ticket-slot" href="#/ticket/${b.ticket}">${I.qr(40)}<p><b>Booked.</b> Tap for the booking number and QR code.</p></a>` : `<div class="ticket-slot">${I.qr(40)}<p>Not booked yet. The booking number and QR code will show here once it is.</p></div>`) : ''}
      </div>
    </div>`;
  }).join('');

  const helpers = todo.map((b) => `<div class="card helper">
      <p class="eyebrow" style="color:var(--red)">Book it</p>
      <h3>${esc(b.label)}</h3>
      <p class="sub" style="margin-top:6px">Choose exactly this:</p>
      <ol>${b.choose.map((c) => `<li>${esc(c)}</li>`).join('')}</ol>
      ${b.tip ? `<p class="tip">${esc(b.tip)}</p>` : ''}
      <a class="btn" href="${esc(b.url)}" target="_blank" rel="noopener">Open ${esc(b.site)} ${I.external()}</a>
    </div>`).join('');

  return `<div class="screen">
    ${head}
    <div class="card lift overlap">
      <p class="eyebrow">${fmt(j.date)}${j.bigDay ? ' · Big travel day' : ''}${j.date === t ? ' · Today' : ''}</p>
      <h1>${esc(j.title)}</h1>
      <p class="sub" style="font-size:15px;margin-top:6px">${esc(j.sub)}</p>
      <div class="badges" style="margin-top:12px">${statusBadge(j)}</div>
    </div>
    ${morningFor(j.date) && T.journeys.find((x) => x.date === j.date) === j ? `<div style="margin:12px 16px 0">${morningCard(morningFor(j.date), 'Before we go')}</div>` : ''}
    ${bagNote}
    ${j.tip ? `<div class="note note-yellow"><div><p class="title">Tip</p><p>${esc(j.tip)}</p></div></div>` : ''}
    ${(j.facts || []).length ? `<div class="section"><div class="card"><p class="section-title" style="margin-top:0">Good to know</p>${j.facts.map(([k, v]) => `<p class="fact-row"><b>${esc(k)}</b><span>${esc(v)}</span></p>`).join('')}</div></div>` : ''}
    ${j.steps.filter((x) => x.story && storyOf(x.story)).map((x) => `<div class="section"><a class="card card-link" href="#/story/${x.story}"><span class="big-emoji">📖</span><span class="grow"><span class="title" style="display:block">${esc(storyOf(x.story).title)}</span><span class="sub" style="display:block">${esc(storyOf(x.story).intro)}</span></span>${I.chevron()}</a></div>`).join('')}
    ${(j.links || []).length ? `<div class="section">${j.links.map((l) => `<a class="btn ${l.cls === 'klook' ? 'klook' : 'ink'}" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ${I.external()}</a>`).join('')}</div>` : ''}
    <div class="steps">${steps}</div>
    ${helpers ? `<div style="padding-top:4px">${helpers}</div>` : ''}
    ${todo.length ? '<p class="small-print">Times are examples until the tickets are booked.</p>' : ''}
    ${tonight && isLastOfDay ? `<div class="section"><a class="card card-link" href="#/hotel/${tonight.id}">${I.hotel(40)}<span class="grow"><span class="eyebrow" style="display:block">Tonight</span><span class="title" style="display:block">${esc(tonight.short)}</span></span>${I.chevron()}</a></div>` : ''}
    ${journeyNav(j)}
    <div class="end-space"></div>
  </div>`;
}

// Tap a big thing to open its own page, where you can explore it on the web and save ideas.
function placeCard(p) {
  const n = S.ideas().filter((x) => x.place === p.id).length;
  return `<a class="card photo-card place place-link" href="#/place/${p.id}">
    <img src="${p.img}" alt="${esc(p.name)}" loading="lazy">
    <div class="pad row" style="gap:12px;padding:12px 16px 14px">
      <div class="date-block"><b>${dayNum(p.date)}</b><small>Dec</small></div>
      <div class="grow"><p class="title" style="font-size:17px">${esc(p.name)}</p><p class="sub" style="margin:0">${esc(p.note)}</p><span class="explore-hint">🔎 Explore${n ? ` · ${n} saved` : ''}</span></div>
      ${I.chevron()}
    </div>
  </a>`;
}

function places() {
  return `<div class="screen">
    ${header('Places and big days', `${T.places.length} things we're excited about`, 'var(--ink)')}
    <div class="section stack" style="gap:14px">${T.places.map(placeCard).join('')}</div>
    <div class="end-space"></div>
  </div>`;
}

/* ---------- bags ---------- */
const bagPics = (w, s = 34) => w === 'us' ? `${I.suitcase(s)}<span style="margin-left:-10px">${I.backpack(s - 4)}</span>` : w === 'truck' ? I.truck(s) : I.backpack(s);
// Bags no longer has a Home tile, so Getting around, each journey and Hotels link to it instead.
const bagDayFor = (date) => T.bags.days.filter((d) => d.date <= date).pop() || T.bags.days[0];
const bagsLink = (sub, style = 'margin-top:10px') => `<a class="card card-link money-link" href="#/bags" style="${style}"><span class="money-icon" style="background:#FFE8D1">${I.suitcase(26)}<span style="margin-left:-8px;display:flex">${I.backpack(22)}</span></span><span class="grow"><span class="title" style="display:block">Our bags</span><span class="sub" style="display:block">${sub}</span></span>${I.chevron()}</a>`;
const hotelName = (id) => id === 'haneda' ? 'Haneda Airport, Terminal 3' : ((T.hotels.find((h) => h.id === id) || {}).short || id);
const SEND_STATUS = { booked: ['Booked', 'st-booked'], planned: ['Planned', 'st-booked'], optional: ['Optional', 'st-tap'], sent: ['Sent', 'st-sent'] };
const sendStatus = (s) => { const [l, c] = SEND_STATUS[s.tracking ? 'sent' : s.status] || SEND_STATUS.optional; return `<span class="status ${c}">${l}</span>`; };

function sendCard(s) {
  return `<a class="card card-link send-card" href="#/send/${s.id}">
    ${I.truck(44)}
    <span class="grow"><span class="eyebrow" style="display:block">${fmt(s.date)}</span>
    <span class="title" style="display:block;font-size:17px;margin-top:2px">${esc(hotelName(s.from))} to ${esc(hotelName(s.to))}</span></span>
    ${sendStatus(s)}
  </a>`;
}

function bags() {
  return `<div class="screen">
    ${header('Our bags', 'Where are the big suitcases each day? Tap a day for more.', 'var(--orange)', true)}
    <div class="legend">
      <div><span class="pics">${I.suitcase(40)}<span style="margin-left:-8px">${I.backpack(34)}</span></span><p>Suitcases and backpacks</p></div>
      <div><span class="pics">${I.truck(40)}</span><p>On the truck</p></div>
      <div><span class="pics">${I.backpack(40)}</span><p>Backpacks only</p></div>
    </div>
    <div class="section"><p class="section-title">Sending suitcases ahead</p>
      <p class="sub" style="margin:-4px 0 10px">We hand them in at the hotel front desk and they go to the next hotel for us. Tap one for the details.</p>
      <div class="stack tight">${T.bags.sends.map(sendCard).join('')}</div></div>
    <div class="section"><p class="section-title">Day by day</p><div class="stack tight">
      ${T.bags.days.map((d) => `<a class="bag-day card-link" href="#/bagday/${d.id}"><div class="when">${esc(d.dates)}</div><div class="pics">${bagPics(d.where)}</div><p class="grow">${esc(d.text)}</p>${I.chevron(18)}</a>`).join('')}
    </div></div>
    <div class="end-space"></div>
  </div>`;
}

function sendPage(id) {
  const s = T.bags.sends.find((x) => x.id === id);
  if (!s) return notFound();
  const to = T.hotels.find((h) => h.id === s.to);
  const facts = [
    ['Send on', fmt(s.date)], ['Bags ready by', s.readyBy], ['Where', s.readyWhere],
    ['Goes to', hotelName(s.to)], ['Arrives', s.arriveText || fmt(s.arrive)], ['Who sends them', s.company || T.bags.company], ['Cost', s.cost || T.bags.cost]
  ];
  return `<div class="screen">
    ${header(`${esc(hotelName(s.from))} to ${esc(hotelName(s.to))}`, s.status === 'optional' ? 'Optional. Only if we decide to.' : s.status === 'booked' ? 'Booked' : 'Planned', 'var(--purple)')}
    <div class="section"><div class="card pad">
      <dl class="facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    </div></div>
    <div class="note note-yellow"><div><p class="title">Why</p><p>${esc(s.why)}</p></div></div>
    <div class="note note-green">${I.backpack(44)}<div><p class="title">Your backpack</p><p>${esc(s.bagsNote)}</p></div></div>
    ${s.todo ? `<div class="note note-orange"><div><p class="title">Before we go</p><p>${esc(s.todo)}</p></div></div>` : ''}
    <div class="section">
      ${s.ticket ? `<a class="ticket-slot" href="#/ticket/${s.ticket}">${I.qr(40)}<p><b>Booked.</b> Tap for the QR code to show the front desk.</p></a>` : `<button type="button" class="btn ink" data-big="send:${s.id}">Show the front desk</button>`}
      ${s.ref ? `<button type="button" class="card ref-card" data-copy="${esc(s.ref)}" style="margin-top:12px"><span class="eyebrow">${esc(s.refLabel || 'Booking number')}</span><span class="ref-big">${esc(s.ref)}</span><span class="copy-hint">Tap to copy</span></button>` : `<div class="card pad" style="margin-top:12px"><p class="eyebrow">Tracking number</p><p class="title" style="margin-top:4px">${s.tracking ? esc(s.tracking) : 'Added once the bags are sent'}</p></div>`}
    </div>
    ${to ? `<div class="section"><a class="card card-link" href="#/hotel/${to.id}">${I.hotel(40)}<span class="grow"><span class="eyebrow" style="display:block">Where they go</span><span class="title" style="display:block">${esc(to.short)}</span></span>${I.chevron()}</a></div>` : ''}
    <div class="end-space"></div>
  </div>`;
}

function bagDay(id) {
  const d = T.bags.days.find((x) => x.id === id);
  if (!d) return notFound();
  const send = d.send && T.bags.sends.find((s) => s.id === d.send);
  const stay = hotelFor(d.date);
  const label = { us: 'Suitcases and backpacks are with us', truck: 'Suitcases are on the truck', pack: 'Backpacks only today' }[d.where];
  return `<div class="screen">
    ${header(esc(d.dates), esc(label), 'var(--orange)', true)}
    <div class="section"><div class="card pad row">${'<span class="pics" style="display:flex;align-items:flex-end">' + bagPics(d.where, 52) + '</span>'}<p class="title grow" style="font-size:17px">${esc(d.text)}</p></div></div>
    ${d.readyBy ? `<div class="section"><div class="card pad"><dl class="facts"><dt>Bags ready by</dt><dd>${esc(d.readyBy)}</dd><dt>Where</dt><dd>${esc(d.readyWhere)}</dd></dl></div></div>` : ''}
    ${(d.detail || []).length ? `<div class="section"><div class="card pad"><ul class="bullets">${d.detail.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div>` : ''}
    ${send ? `<div class="section"><p class="section-title">${send.status === 'optional' ? 'Option: send suitcases ahead' : 'Sending suitcases ahead'}</p>${sendCard(send)}</div>` : ''}
    ${stay ? `<div class="section"><a class="card card-link" href="#/hotel/${stay.id}">${I.hotel(40)}<span class="grow"><span class="eyebrow" style="display:block">Staying at</span><span class="title" style="display:block">${esc(stay.short)}</span></span>${I.chevron()}</a></div>` : ''}
    <div class="end-space"></div>
  </div>`;
}

/* ---------- hotels ---------- */
function hotels() {
  const t = today();
  const nights = T.hotels.reduce((n, h) => n + daysBetween(h.checkIn, h.checkOut), 0);
  return `<div class="screen" style="background:#FFF4F7">
    ${header('Our hotels', `${T.hotels.length} hotels · ${nights} nights. Tap one for details.`, 'var(--pink)')}
    <div class="section" style="padding-bottom:0">${bagsLink('Which hotels get the big suitcases, and sending them ahead', '')}</div>
    <div class="section stack" style="gap:16px">
      ${T.hotels.map((h) => {
        const n = daysBetween(h.checkIn, h.checkOut);
        const now = h.checkIn <= t && t < h.checkOut;
        return `<a class="card photo-card card-link-block${now ? ' tonight' : ''}" href="#/hotel/${h.id}">
          <img src="${h.img}" alt="${esc(h.name)}" loading="lazy">
          <div class="pad stack tight">
            <p class="title" style="font-size:19px">${esc(h.name)} <span class="sub" style="font-size:15px">· ${esc(h.city)}</span></p>
            <div class="row" style="gap:10px"><span class="nights">${n} night${n > 1 ? 's' : ''}</span><span class="title grow" style="font-size:17px">${fmt(h.checkIn)} to ${fmt(h.checkOut)}</span>${I.chevron()}</div>
            ${now ? '<p class="eyebrow" style="color:var(--pink)">We are here tonight</p>' : ''}
            <p class="sub" style="margin:0">${esc(h.note)}</p>
          </div>
        </a>`;
      }).join('')}
    </div>
    <div class="end-space"></div>
  </div>`;
}

// Opens the phone's Mail app with the subject and booking details already typed in.
const mailto = (to, subject, body) => `mailto:${to || ''}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
const KLOOK_BOOKINGS = 'https://www.klook.com/en-AU/bookings/';

function hotelPage(id) {
  const h = T.hotels.find((x) => x.id === id);
  if (!h) return notFound();
  const n = daysBetween(h.checkIn, h.checkOut);
  const q = encodeURIComponent(`${h.name}, ${h.address}`);
  const facts = [
    ['Dates', `${fmt(h.checkIn)} to ${fmt(h.checkOut)} (${n} night${n > 1 ? 's' : ''})`],
    ['Check-in', h.checkInTime], ['Check-out', h.checkOutTime], ['Rooms', h.rooms],
    ['Breakfast', h.breakfast ? 'Included' : 'Not included'], ['Booked on', h.bookedVia]
  ];
  return `<div class="screen" style="background:#FFF4F7">
    <div class="photo-head"><img src="${h.img}" alt="${esc(h.name)}"></div>
    <div class="card lift overlap">
      <p class="eyebrow">${esc(h.city)}</p>
      <h1>${esc(h.name)}</h1>
      <p class="sub" style="font-size:15px;margin-top:6px">${esc(h.note)}</p>
    </div>
    <div class="section"><div class="card pad"><dl class="facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      ${h.extra ? `<p class="sub" style="margin-top:10px">${esc(h.extra)}</p>` : ''}
    </div></div>
    <div class="section"><p class="section-title">Our bags here</p>
      <a class="note flush card-link ${h.bags === 'big' ? 'note-orange' : 'note-green'}" href="#/bagday/${bagDayFor(h.checkIn).id}"><span style="display:flex;flex-shrink:0;align-items:flex-end">${h.bags === 'big' ? I.suitcase(44) + I.backpack(38) : I.backpack(44)}</span><div class="grow"><p class="title">${h.bags === 'big' ? 'Suitcases and backpacks' : 'Backpacks only'}</p><p>${h.bags === 'big' ? 'Our big suitcases are with us at this hotel.' : 'The big suitcases are not here. Just your backpack.'}</p></div><span class="note-go">${I.chevron(18)}</span></a>
      ${T.bags.sends.filter((x) => x.from === h.id || x.to === h.id).map((x) => `<div style="margin-top:10px">${sendCard(x)}</div>`).join('')}
      ${bagsLink('Every day, and sending suitcases ahead')}
    </div>
    ${taxisFor(h.id).length ? `<div class="section"><p class="section-title">Taxis to ask this hotel for</p><div class="stack tight">${taxisFor(h.id).map(taxiCard).join('')}</div></div>` : ''}
    <div class="section"><div class="card pad">
      <p class="eyebrow">Address</p><p class="title" style="margin-top:4px;font-size:17px">${esc(h.address)}</p>
      <a class="btn" href="https://maps.apple.com/?q=${q}" target="_blank" rel="noopener">Open in Maps ${I.external()}</a>
      <button type="button" class="btn ink" data-big="hotel:${h.id}">Show the taxi driver</button>
      <div class="link-row">
        ${h.phone ? `<a href="tel:${h.phone.replace(/[^+\d]/g, '')}">Call ${esc(h.phone)}</a>` : ''}
        <a href="${mailto(h.email, `Our booking: ${fmt(h.checkIn)} to ${fmt(h.checkOut)}, 8 guests`, `Hello ${h.name},\n\nWe have a booking with you from ${fmt(h.checkIn)} to ${fmt(h.checkOut)} for 8 guests (${h.rooms}). ${h.bookedVia ? `Booked on ${h.bookedVia}.` : ''}\n\n\n\nThank you,\n${S.me() || ''}`)}">Email the hotel</a>
        <a href="https://www.google.com/search?q=${encodeURIComponent(h.name + ' official website')}" target="_blank" rel="noopener">Hotel website ${I.external(14)}</a>
      </div>
    </div></div>
    <div class="end-space"></div>
  </div>`;
}

/* ---------- taxis the hotel books for us ---------- */
const WD_JA = ['日', '月', '火', '水', '木', '金', '土'];
const taxisFor = (hotelId) => (T.taxis || []).filter((x) => x.hotel === hotelId);
const time12 = (hm) => { const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`; };
const timeJa = (hm) => { const [h, m] = hm.split(':').map(Number); return `${h < 12 ? '午前' : '午後'}${h % 12 || 12}時${m ? `${String(m).padStart(2, '0')}分` : ''}`; };
const dateJa = (iso) => { const d = parse(iso); return `${d.getMonth() + 1}月${d.getDate()}日（${WD_JA[d.getDay()]}）`; };
const taxiTitle = (x) => x.title || `Taxi to ${x.to.en.replace(/ \(.*\)$/, '')}`;
// The request, line by line, in Japanese with English underneath.
function taxiLines(x) {
  const h = T.hotels.find((y) => y.id === x.hotel);
  const lines = [
    ['日時', `${dateJa(x.date)} ${timeJa(x.time)}`, 'When', `${fmt(x.date)}, ${time12(x.time)}`],
    ['出発', `このホテル（${h ? h.name : ''}）`, 'From', `This hotel${h ? ` (${h.name})` : ''}`],
    ['行き先', x.to.ja, 'To', x.to.en],
    ['人数', '8名', 'People', '8'],
    ['荷物', x.bags === 'big' ? '大きいスーツケース8個とリュック8個' : 'リュックのみ（8個）', 'Bags', x.bags === 'big' ? '8 big suitcases and 8 backpacks' : 'Backpacks only (8)'],
    ['車', x.cars.ja, 'Cars', x.cars.en],
    ['予約名', 'クラウト（Clout）', 'Name', 'Clout']
  ];
  if (x.why) lines.push(['メモ', x.why.ja, 'Note', x.why.en]);
  return lines;
}
function taxiCard(x) {
  return `<div class="card pad stack tight">
    <p class="eyebrow">${esc(fmt(x.date))} · ${esc(time12(x.time))}${x.optional ? ' · only if we want it' : ''}</p>
    <p class="title">${esc(taxiTitle(x))}</p>
    <p class="sub" style="margin:0">${esc(x.cars.en)}. ${x.bags === 'big' ? 'All 8 suitcases.' : 'Backpacks only.'}</p>
    <p class="sub" style="margin:0"><b>Ask the front desk:</b> ${esc(x.ask)}.</p>
    <button type="button" class="btn ink" data-big="taxi:${x.id}">Show the front desk</button>
  </div>`;
}
function taxiSlot(id) {
  const x = (T.taxis || []).find((y) => y.id === id);
  if (!x) return '';
  return `<button type="button" class="ticket-slot taxi-slot" data-big="taxi:${x.id}">${I.hotel(36)}<p><b>The hotel books this.</b> ${esc(x.ask)}. Tap to show the front desk our request in Japanese.</p></button>`;
}
function showTaxi(id) {
  const x = (T.taxis || []).find((y) => y.id === id);
  if (!x) return;
  const el = document.createElement('div');
  el.className = 'big-show big-taxi';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Please book a taxi for us');
  el.innerHTML = `<p class="big-jp" lang="ja">タクシーの予約をお願いします</p>
    <p class="big-en">Please book a taxi for us</p>
    <dl class="taxi-dl">${taxiLines(x).map(([kj, vj, ke, ve]) => `<dt lang="ja">${esc(kj)}<small>${esc(ke)}</small></dt><dd><span lang="ja">${esc(vj)}</span><small>${esc(ve)}</small></dd>`).join('')}</dl>
    <p class="big-en" lang="ja">よろしくお願いします。<br><small>Thank you very much.</small></p>
    <div class="big-actions"><button type="button" data-act="close">Close</button></div>`;
  el.addEventListener('click', (e) => { if (e.target.closest('button')?.dataset.act === 'close') el.remove(); });
  document.body.appendChild(el);
}
function taxisScreen() {
  const list = [...(T.taxis || [])].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return `<div class="screen">
    ${header('Taxis in Japan', 'Everything we could book ahead is booked. The hotel front desk books these for us.', 'var(--orange)')}
    <div class="section"><div class="note note-green"><div><p class="title">How it works</p><p>When we check in, show the front desk the request (tap "Show the front desk"). It is in Japanese, with the time, where we are going, 8 people and our bags. Pay the driver in cash or by card at the end.</p></div></div></div>
    <div class="section stack">${list.map((x) => {
      const h = T.hotels.find((y) => y.id === x.hotel);
      return `<div><p class="section-title" style="margin-bottom:6px">${esc(h ? h.short : '')}</p>${taxiCard(x)}</div>`;
    }).join('')}</div>
    <div class="end-space"></div>
  </div>`;
}

/* ---------- phrases and translating ---------- */
function phrases() {
  return `<div class="screen">
    ${header('Phrases and translating', 'Tap a phrase to show it big, or to hear it.', 'var(--teal)')}
    <div class="section"><div class="card pad">
      <p class="title">Translate a sign or menu</p>
      <ol class="steps-list">
        <li>Open the <b>Translate</b> app (it comes with every iPhone).</li>
        <li>Tap <b>Camera</b> at the bottom.</li>
        <li>Point it at the sign or menu. The English appears on top.</li>
      </ol>
      <p class="sub">Download Japanese first so it works with no internet: Translate app, then the language button, then Download Languages, Japanese.</p>
      <a class="btn" href="https://translate.google.com/?sl=ja&amp;tl=en&amp;op=images" target="_blank" rel="noopener">Or use Google Translate ${I.external()}</a>
    </div></div>
    ${T.phrases.map((g, gi) => `<div class="section"><p class="section-title">${esc(g.group)}</p><div class="card phrase-list">
      ${g.items.map(([en, jp, ro], i) => `<button type="button" class="phrase" data-big="phrase:${gi}:${i}"><span class="grow"><span class="en">${esc(en)}</span><span class="ro">${esc(ro)}</span></span><span class="jp" lang="ja">${esc(jp)}</span></button>`).join('')}
    </div></div>`).join('')}
    <div class="section"><div class="card pad emergency">
      <p class="title">Emergency numbers in Japan</p>
      <div class="row" style="margin-top:10px;gap:10px">
        <a class="sos" href="tel:110"><b>110</b><span>Police</span></a>
        <a class="sos" href="tel:119"><b>119</b><span>Ambulance and fire</span></a>
      </div>
    </div></div>
    <div class="end-space"></div>
  </div>`;
}

function speak(text) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP';
    u.rate = 0.85;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch { /* no voice available */ }
}

function showBig(key) {
  const [type, a, b] = key.split(':');
  let jp, en, extra = '';
  if (type === 'phrase') {
    const [e, j, r] = T.phrases[+a].items[+b];
    jp = j; en = e; extra = r;
  } else if (type === 'hotel') {
    const h = T.hotels.find((x) => x.id === a);
    jp = 'このホテルまでお願いします'; en = 'Please take me to this hotel';
    extra = `<b>${esc(h.name)}</b><br>${esc(h.address)}`;
  } else if (type === 'taxi') {
    showTaxi(a);
    return;
  } else if (type === 'send') {
    const s = T.bags.sends.find((x) => x.id === a);
    const to = T.hotels.find((x) => x.id === s.to);
    jp = 'この荷物をこのホテルに送りたいです'; en = 'I want to send this luggage to this hotel';
    extra = to ? `<b>${esc(to.name)}</b><br>${esc(to.address)}<br>Arrive by ${fmt(s.arrive)}. Guest name: Katrina Clout.` : `<b>Haneda Airport, Terminal 3</b><br>Cathay Pacific CX549, ${fmt(s.arrive)}. Guest name: Katrina Clout.`;
  }
  const el = document.createElement('div');
  el.className = 'big-show';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', en);
  el.innerHTML = `<p class="big-jp" lang="ja">${esc(jp)}</p>
    <p class="big-extra">${type === 'phrase' ? esc(extra) : extra}</p>
    <p class="big-en">${esc(en)}</p>
    <div class="big-actions"><button type="button" data-act="speak">Say it out loud</button><button type="button" data-act="close">Close</button></div>`;
  el.addEventListener('click', (e) => {
    const act = e.target.closest('button')?.dataset.act;
    if (act === 'speak') speak(jp);
    if (act === 'close') el.remove();
  });
  document.body.appendChild(el);
}

/* ---------- tickets wallet ---------- */
let usedOpen = false;
function tickets() {
  const t = today();
  const all = [...T.tickets.map((k) => ({ date: k.date, html: `<a class="card tk card-link" href="#/ticket/${k.id}">${I.kindTile(k.kind, 56)}<div class="grow"><p class="eyebrow">${fmt(k.date)}</p><p class="title" style="margin-top:2px">${esc(k.title)}</p>${k.refs && k.refs[0] ? `<p class="ref-line">${esc(k.refs[0].value)}</p>` : `<p class="sub">${esc(k.detail)}</p>`}${k.print && k.date >= t ? `<span class="print-flag">${I.printer()} Print before we go</span>` : ''}${addedCount(k)}</div>${I.chevron()}</a>` })), ...addedCards()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  // Tickets for days that have passed are used: they sit in a folded list at the bottom.
  const coming = tripOver() ? all : all.filter((x) => !x.date || x.date >= t);
  const used = tripOver() ? [] : all.filter((x) => x.date && x.date < t);
  const todo = toBook().filter((b) => b.journey.date >= t);
  const nights = T.hotels.reduce((n, h) => n + daysBetween(h.checkIn, h.checkOut), 0);
  return `<div class="screen">
    ${header('Tickets and documents', 'Everything you might need to show someone', '#FFC93C', true)}
    ${myTicketCard(today())}
    <div class="section"><p class="section-title">Documents</p><div class="list">
      <a class="lrow" href="#/suica"><img class="lthumb doc-ic suica-thumb" src="img/suica/card.jpg" alt=""><span class="grow"><b>Suica</b><small>How to add it to Apple Wallet</small></span>${I.chevron(16)}</a>
      <a class="lrow" href="#/passports"><span class="lthumb doc-ic">${I.passport(30)}</span><span class="grow"><b>Passports</b><small>Locked. Only parents can see everyone's.</small></span>${I.chevron(16)}</a>
      ${DOCS.map((d) => `<a class="lrow" href="#/doc/${d.id}"><span class="lthumb doc-ic">${d.icon()}</span><span class="grow"><b>${esc(d.title)}</b><small>${esc(docSub(d))}</small></span>${I.chevron(16)}</a>`).join('')}
    </div></div>
    <div class="section"><p class="section-title">Our tickets</p>${addButton()}<div class="stack"${addButton() ? ' style="margin-top:12px"' : ''}>
      ${coming.map((x) => x.html).join('')}
      ${coming.length ? '' : '<p class="empty">No tickets left. Welcome home!</p>'}
      <a class="card tk card-link" href="#/hotels" style="align-items:center">${I.hotel(48)}<span class="grow"><span class="title" style="display:block">All ${T.hotels.length} hotels</span><span class="sub" style="display:block">${nights} nights for all 8, booked on Booking.com.</span></span>${I.chevron()}</a>
    </div></div>
    ${used.length ? `<div class="section"><details class="used-tix"${usedOpen ? ' open' : ''}><summary class="btn light">Used tickets (${used.length})</summary><div class="stack" style="margin-top:12px">${used.reverse().map((x) => x.html).join('')}</div></details></div>` : ''}
    ${todo.length && isGrownUp() ? `<div class="section"><p class="section-title">Still to book (${todo.length}, parents)</p><div class="stack">
      ${todo.map((b) => `<a class="card card-link" href="#/journey/${b.journey.id}">${I.kindTile(b.journey.kind, 56)}<span class="grow"><span class="eyebrow" style="display:block">${fmt(b.journey.date)}</span><span class="title" style="display:block;font-size:17px;margin-top:2px">${esc(b.label)}</span></span><span class="status st-book">Book now</span></a>`).join('')}
    </div></div>` : ''}
    <div class="end-space"></div>
  </div>`;
}

// Documents kept on this phone: travel insurance, Visit Japan Web codes and anything else to show someone.
const DOCS = [
  { id: 'insurance', title: 'Travel insurance', icon: () => I.shield(30), lead: 'The policy, and who to call if something goes wrong.', fields: [['insurer', 'Insurer'], ['policy', 'Policy number'], ['phone', 'Emergency phone (24 hours)']], add: 'Add the policy (PDF or photo)' },
  { id: 'vjw', title: 'Visit Japan Web', icon: () => I.qr(30), lead: 'How to fill in the arrival form, then keep your immigration and customs QR codes here so they open with no internet.', fields: [], add: 'Add a screenshot' },
  { id: 'other', title: 'Other documents', icon: () => I.ticket(30), lead: 'Anything else you might have to show someone, like a booking email or a letter.', fields: [], add: 'Add a PDF or photo' }
];
const docInfo = (id) => { try { return JSON.parse(localStorage.getItem(`doc-${id}`)) || {}; } catch { return {}; } };
const docCount = {};
const docSub = (d) => { const i = d.id === 'insurance' && T.insurance ? { policy: T.insurance.policy } : docInfo(d.id); const n = docCount[d.id]; const bits = []; if (i.policy) bits.push(`Policy ${i.policy}`); if (n) bits.push(`${n} file${n > 1 ? 's' : ''} on this phone`); return bits.length ? bits.join(' · ') : 'Nothing added yet'; };
// Visit Japan Web QR codes (trip.json `vjwCodes` {name: encrypted file}). Your own big, everyone's below.
function vjwCodes() {
  const codes = T.vjwCodes || {};
  const names = T.travellers.map((t) => t.name).filter((n) => codes[n]);
  if (!names.length) return '';
  const who = S.me();
  const card = (n, big) => `<figure class="card qr-card${big ? '' : ' small'}"><img data-file="${codes[n]}" data-zoom data-qr data-caption="${esc(n)}: Visit Japan Web" alt="Visit Japan Web QR code for ${esc(n)}"><figcaption><b>${esc(big ? 'Show this at immigration and customs' : n)}</b>${big ? '<br>Tap the code to show it full screen. Turn your screen brightness up.' : ''}</figcaption></figure>`;
  const missing = T.travellers.map((t) => t.name).filter((n) => !codes[n]);
  const own = who && codes[who] ? `<div class="section"><p class="section-title">Your QR code, ${esc(who)}</p>${card(who, true)}</div>` : '';
  return `${own}<div class="section"><p class="section-title">Everyone's QR codes</p><div class="qr-grid">${names.filter((n) => n !== who || !own).map((n) => card(n, false)).join('')}</div>
    ${missing.length ? `<p class="sub" style="margin-top:8px">Still to come: ${esc(missing.join(', '))}.</p>` : ''}</div>`;
}

// Visit Japan Web: what to type in each box (trip.json `arrivalForm`). Tap a row to copy it.
function arrivalFormGuide() {
  const f = T.arrivalForm;
  if (!f) return '';
  const rows = (list) => `<div class="card phrase-list">${list.map((r) => `<button type="button" class="phrase" data-copy="${esc(r.value)}"><span class="grow"><span class="en">${esc(r.label)}</span>${r.hint ? `<span class="ro">${esc(r.hint)}</span>` : ''}</span><span class="mono">${esc(r.value)}</span></button>`).join('')}</div>`;
  return `<div class="section"><p class="section-title">${esc(f.title)}</p>
      <div class="card pad"><p>${esc(f.intro)}</p><ol class="bullets" style="margin-top:8px">${f.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>
    </div>
    <div class="section"><p class="section-title">Address in Japan (Accommodation)</p>${rows(f.address)}</div>
    ${(f.arrival || []).length ? `<div class="section"><p class="section-title">Your flights</p>${rows(f.arrival)}</div>` : ''}
    ${f.family ? `<div class="section"><p class="section-title">${esc(f.family.title)}</p><div class="card pad" style="margin-bottom:10px"><p>${esc(f.family.intro)}</p></div>${rows(f.family.rows)}</div>` : ''}
    ${f.after ? `<div class="section"><div class="note note-yellow">${I.qr(36)}<div><p class="title">Then send your QR code</p><p>${esc(f.after)}</p></div></div></div>` : ''}
    <div class="section"><a class="btn ink" href="https://www.vjw.digital.go.jp/" target="_blank" rel="noopener">Open Visit Japan Web ${I.external()}</a></div>`;
}

// Travel insurance for the whole family (trip.json `insurance`): call and policy number first, then who is covered and the certificate.
function insuranceCard() {
  const n = T.insurance;
  if (!n) return '';
  const day = (x) => fmt(x);
  const covered = new Set(n.covered || []);
  return `<div class="section"><div class="stack tight">
      <a class="card ref-card" href="tel:${esc(n.phone.replace(/[^+0-9]/g, ''))}"><span class="eyebrow">Emergency help, 24 hours (${esc(n.insurer)})</span><span class="ref-big">${esc(n.phone)}</span><span class="copy-hint">Tap to call. From Japan it is an overseas call to Australia.</span></a>
      <button type="button" class="card ref-card" data-copy="${esc(n.policy)}"><span class="eyebrow">Policy number</span><span class="ref-big">${esc(n.policy)}</span><span class="copy-hint">Tap to copy</span></button>
    </div></div>
    <div class="section"><p class="section-title">Who is covered</p><div class="card phrase-list">
      ${T.travellers.map((t) => `<div class="phrase"><span class="grow en">${esc(t.name)}</span><span class="${covered.has(t.name) ? 'ins-yes' : 'ins-no'}">${covered.has(t.name) ? 'Covered' : 'Not on this policy'}</span></div>`).join('')}
    </div>${n.notCovered ? `<p class="sub" style="margin-top:8px">${esc(n.notCovered)}</p>` : ''}</div>
    <div class="section"><p class="section-title">The policy</p><div class="card phrase-list">
      ${[['Insurer', n.insurer], ['Plan', n.plan], ['Dates', `${day(n.start)} to ${day(n.end)}`], ['Travelling to', n.to], ['Excess', n.excess], ['Cancellation limit', n.cancelLimit], ['Add-ons', n.addOns], ['Email', n.email]].filter(([, v]) => v).map(([k, v]) => `<div class="phrase"><span class="grow en">${esc(k)}</span><span class="ins-v">${esc(v)}</span></div>`).join('')}
    </div></div>
    <div class="section"><div class="stack tight">
      ${n.pdf ? `<a class="btn ink" data-filelink="${esc(n.pdf)}" target="_blank" rel="noopener">Open the policy (PDF)</a>` : ''}
      ${n.claimsUrl ? `<a class="btn" href="${esc(n.claimsUrl)}" target="_blank" rel="noopener">Make a claim online ${I.external()}</a>` : ''}
    </div>
      <p class="sub" style="margin-top:8px">Keep receipts, police or medical reports and photos if something goes wrong. Claims are done online after the event.</p>
    </div>
    ${n.picture ? `<div class="section"><p class="section-title">Certificate of insurance</p><figure class="card ticket-pic"><img data-file="${esc(n.picture)}" data-zoom alt="1Cover certificate of insurance"><figcaption>Tap to make it bigger. Works with no internet.</figcaption></figure></div>` : ''}`;
}

function docPage(id) {
  const d = DOCS.find((x) => x.id === id);
  if (!d) return notFound();
  const info = docInfo(id);
  const facts = d.fields.filter(([k]) => info[k]);
  return `<div class="screen">
    ${header(esc(d.title), esc(d.lead), 'var(--ink)')}
    ${id === 'vjw' ? vjwCodes() + arrivalFormGuide() : ''}
    ${id === 'insurance' ? insuranceCard() : ''}
    ${facts.length && !(id === 'insurance' && T.insurance) ? `<div class="section"><div class="stack tight">${facts.map(([k, label]) => k === 'phone'
      ? `<a class="card ref-card" href="tel:${esc(info[k].replace(/[^+0-9]/g, ''))}"><span class="eyebrow">${esc(label)}</span><span class="ref-big">${esc(info[k])}</span><span class="copy-hint">Tap to call</span></a>`
      : `<button type="button" class="card ref-card" data-copy="${esc(info[k])}"><span class="eyebrow">${esc(label)}</span><span class="ref-big">${esc(info[k])}</span><span class="copy-hint">Tap to copy</span></button>`).join('')}</div></div>` : ''}
    <div class="section"><p class="section-title">On this phone</p>
      <div class="local-photos" data-photos="doc-${id}"></div>
      <label class="btn ink add-photo">${esc(d.add)}<input type="file" accept="image/*,application/pdf" data-add="doc-${id}" multiple hidden></label>
      <p class="sub" style="margin-top:8px">Saved on this phone only, so it opens with no internet. When someone emails it to you, save the attachment to Files, then add it here.</p>
    </div>
    ${d.fields.length && !(id === 'insurance' && T.insurance) ? `<div class="section"><p class="section-title">Details</p><form class="card pad stack tight" id="docform" data-doc="${id}">
      ${d.fields.map(([k, label]) => `<label class="field"><span>${esc(label)}</span><input name="${k}" value="${esc(info[k] || '')}" autocomplete="off"${k === 'phone' ? ' inputmode="tel"' : ''}></label>`).join('')}
      <button class="btn ink" type="submit">Save</button>
    </form></div>` : ''}
    <div class="end-space"></div>
  </div>`;
}

// "3 added" on a booked ticket that has extra tickets added in the app.
function addedCount(k) {
  const n = S.addedTickets().filter((x) => x.link === k.id).reduce((a, x) => a + Object.values(x.pics || {}).filter((p) => !p.deleted && (isGrownUp() || !p.who || p.who === S.me())).length, 0);
  return n ? `<span class="added-flag">${n} added in the app</span>` : '';
}

function ticketPage(id) {
  const k = T.tickets.find((x) => x.id === id);
  if (!k) return addedPage(id) || notFound();
  const qrs = (k.files || []).filter((f) => f.qr);
  const files = (k.files || []).filter((f) => !f.qr);
  return `<div class="screen">
    ${header(esc(k.title), `${fmt(k.date)} · ${esc(k.detail)}`, '#FFC93C', true)}
    ${k.paidEmails ? `<div class="section"><p class="section-title">${esc(k.paidEmails.title)}</p><div class="stack">${k.paidEmails.items.map((f) => `<figure class="card ticket-pic"><img data-file="${f.src}" data-zoom data-caption="${esc(f.label)}" alt="${esc(f.label)}"><figcaption><b>${esc(f.label)}</b><br>Tap to open it full screen.</figcaption></figure>`).join('')}</div></div>` : ''}
    ${k.print ? `<div class="note note-yellow">${I.printer(36)}<div><p class="title">Print these before we go</p><p>The gates only take paper tickets.</p></div></div>` : ''}
    ${k.collect ? `<div class="note note-yellow">${I.printer(36)}<div><p class="title">${esc(k.collect.title)}</p><p>${esc(k.collect.text)}</p></div></div>` : ''}
    ${k.staff ? `<div class="section"><p class="section-title">${esc(k.staff.title || 'Show this to staff')}</p><div class="card pad staff-note"><p class="staff-jp" lang="ja">${esc(k.staff.ja).replace(/\n/g, '<br>')}</p><p class="sub">${esc(k.staff.en)}</p></div></div>` : ''}
    ${qrs.length ? `<div class="section"><p class="section-title">${esc(k.qrTitle || 'Scan at the gate')}</p><div class="stack">${qrs.map((f) => `<figure class="card qr-card"><img data-file="${f.src}" data-zoom data-qr alt="${esc(f.label)}"><figcaption><b>${esc(f.label)}</b><br>Tap the code to show it full screen. Turn your screen brightness up.</figcaption></figure>`).join('')}</div></div>` : ''}
    ${k.seats ? seatTickets(k) : ''}
    ${onBookedTicket(k)}
    ${(k.refs || []).length ? `<div class="section"><div class="stack tight">${k.refs.map((r) => `<button type="button" class="card ref-card" data-copy="${esc(r.value)}"><span class="eyebrow">${esc(r.label)}</span><span class="ref-big">${esc(r.value)}</span><span class="copy-hint">Tap to copy</span></button>`).join('')}</div></div>` : ''}
    ${(k.people || []).length ? `<div class="section"><p class="section-title">${esc(k.people[0].label)} for each person</p><div class="card phrase-list">${k.people.map((p) => `<button type="button" class="phrase" data-copy="${esc(p.value)}"><span class="grow en">${esc(p.name)}</span><span class="mono">${esc(p.value)}</span></button>`).join('')}</div></div>` : ''}
    ${files.length ? `<div class="section"><p class="section-title">Tickets and QR codes</p><div class="stack">${files.map((f) => `<figure class="card ticket-pic"><img data-file="${f.src}" alt="${esc(f.label)}"><figcaption>${esc(f.label)}</figcaption></figure>`).join('')}</div></div>` : ''}
    <div class="section"><div class="stack tight">
      ${k.klook ? `<a class="btn klook" href="${KLOOK_BOOKINGS}" target="_blank" rel="noopener">Open in Klook ${I.external()}</a>` : ''}
      ${(k.links || []).map((l) => `<a class="btn ink" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ${I.external()}</a>`).join('')}
      <a class="btn ink" href="${mailto(k.email, `${k.title}${k.refs && k.refs[0] ? ` (${k.refs[0].value})` : ''}`, `Hello,\n\nAbout our booking: ${k.title}, ${fmt(k.date)}.\n${(k.refs || []).map((r) => `${r.label}: ${r.value}`).join('\n')}\n\n\n\nThank you,\n${S.me() || ''}`)}">Email about this booking</a>
    </div></div>
    ${(k.notes || []).length ? `<div class="section"><div class="card pad"><ul class="bullets">${k.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div></div>` : ''}
    <div class="section"><p class="section-title">On this phone</p>
      <div class="local-photos" data-photos="${k.id}"></div>
      <label class="btn ink add-photo">Add a photo or screenshot<input type="file" accept="image/*" data-add="${k.id}" hidden></label>
      <p class="sub" style="margin-top:8px">Only you see these. Handy for your own ticket screenshot. They work with no internet.</p>
    </div>
    <div class="end-space"></div>
  </div>`;
}

// Tickets with one QR code per person (bullet trains): you see your own, parents see everyone's.
function seatTickets(k) {
  const who = S.me();
  const mine = k.seats.find((x) => x.name === who);
  const label = (x) => `${x.name}: Car ${x.car}, seat ${x.seat}`;
  const card = (x, big) => `<figure class="card qr-card${big ? '' : ' small'}"><img data-file="${x.file}" data-zoom data-qr data-caption="${esc(label(x))}" alt="QR ticket for ${esc(x.name)}"><figcaption><b>${esc(big ? `Car ${x.car}, seat ${x.seat}` : x.name)}</b>${big ? `<br>${esc(k.seatHint || 'Tap the code to show it full screen at the ticket gate.')}` : `<br>Car ${x.car}, seat ${esc(x.seat)}`}</figcaption></figure>`;
  const own = mine
    ? `<div class="section"><p class="section-title">Your ticket, ${esc(who)}</p>${card(mine, true)}</div>`
    : `<div class="section"><a class="card card-link pad" href="#/me"><span class="grow"><span class="title" style="display:block">Who are you?</span><span class="sub" style="display:block">Pick your name to see your own ticket.</span></span>${I.chevron()}</a></div>`;
  const all = S.parent()
    ? `<div class="section"><p class="section-title">Everyone's tickets (parent view)</p><div class="qr-grid">${k.seats.map((x) => card(x, false)).join('')}</div></div>`
    : '';
  return own + all;
}

async function hydrate() {
  for (const img of app.querySelectorAll('img[data-file]')) {
    try { img.src = await openFile(T, img.dataset.file); } catch { img.alt = 'Could not open this picture. Connect to the internet once and try again.'; }
  }
  for (const a of app.querySelectorAll('a[data-filelink]')) {
    try { a.href = await openFile(T, a.dataset.filelink); } catch { a.textContent = 'Connect to the internet once to open this'; }
  }
  for (const box of app.querySelectorAll('[data-photos]')) {
    const list = await photosFor(box.dataset.photos).catch(() => []);
    box.innerHTML = list.map((p) => p.blob.type === 'application/pdf'
      ? `<figure class="local-photo local-pdf"><a href="${URL.createObjectURL(p.blob)}" target="_blank" rel="noopener">${I.external(18)} Open ${esc(p.blob.name || 'the PDF')}</a><button type="button" data-remove="${p.id}" aria-label="Remove file">Remove</button></figure>`
      : `<figure class="local-photo"><img src="${URL.createObjectURL(p.blob)}" alt="Saved photo" data-zoom><button type="button" data-remove="${p.id}" aria-label="Remove photo">Remove</button></figure>`).join('');
  }
  if (location.hash === '#/tickets') {
    let changed = false;
    for (const d of DOCS) { const n = (await photosFor(`doc-${d.id}`).catch(() => [])).length; if (docCount[d.id] !== n) { docCount[d.id] = n; changed = true; } }
    if (changed) app.querySelectorAll('.lrow[href^="#/doc/"]').forEach((a) => { const d = DOCS.find((x) => a.getAttribute('href').endsWith(x.id)); a.querySelector('small').textContent = docSub(d); });
  }
}

function zoom(src, qr, caption) {
  const el = document.createElement('div');
  el.className = `big-show photo-zoom${qr ? ' qr-zoom' : ''}`;
  el.innerHTML = `${caption ? `<p class="zoom-cap">${esc(caption)}</p>` : ''}<img src="${src}" alt=""><div class="big-actions"><button type="button" data-act="close">Close</button></div>`;
  el.addEventListener('click', () => el.remove());
  document.body.appendChild(el);
}

/* ---------- morning plans ---------- */
const NAMES = () => T.travellers.map((p) => p.name);
let editing = null; // date of the morning plan a parent is changing

const to24 = (t) => { const m = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(t || ''); if (!m) return ''; let h = +m[1] % 12; if (m[3].toLowerCase() === 'pm') h += 12; return `${String(h).padStart(2, '0')}:${m[2]}`; };
const to12 = (v) => { const [h, m] = v.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`; };
const morningFor = (date) => T.mornings.find((m) => m.date === date);
const TIME_ICON = { bags: () => I.backpack(36), food: () => I.food(), lobby: () => I.lobby() };

function morningCard(m, label) {
  const first = S.timesFor(m)[0];
  return `<a class="card card-link morning-card" href="#/morning/${m.date}">${I.clock(40)}
    <span class="grow"><span class="eyebrow" style="display:block">${label} · ${fmt(m.date)}</span>
    <span class="title" style="display:block;margin-top:2px">Morning plan</span>
    <span class="sub" style="display:block">${esc(S.timesFor(m).filter((t) => t.kind).map((t) => `${t.title.split(' ')[0]} ${t.time}`).slice(0, 3).join(' · ') || first.time)}</span></span>${I.chevron()}</a>`;
}

function morning(date) {
  const m = morningFor(date);
  if (!m) return notFound();
  const isParent = !!S.parent();
  const times = S.timesFor(m);
  const rows = editing === date
    ? `<form class="stack tight" id="timeform" data-date="${date}">
        ${times.map((t, i) => `<div class="card pad edit-row"><label>Time<input type="time" name="time${i}" value="${to24(t.time)}" required></label><label class="grow">What<input name="title${i}" value="${esc(t.title)}" required></label></div>`).join('')}
        <button class="btn" type="submit">Save times</button>
        <button class="btn ink" type="button" data-act="cancel-edit">Cancel</button>
        ${S.changedTimes(date) ? '<button class="btn ink" type="button" data-act="reset-times">Go back to the suggested times</button>' : ''}
      </form>`
    : times.map((t) => `<div class="card time-row"><div class="t">${esc(t.time.replace(/(am|pm)$/, ''))}<small>${esc((t.time.match(/(am|pm)$/) || [''])[0])}</small></div><div class="grow"><p class="title" style="font-size:17px">${esc(t.title)}</p>${t.detail ? `<p class="sub">${esc(t.detail)}</p>` : ''}</div>${TIME_ICON[t.kind] ? `<span class="time-ico">${TIME_ICON[t.kind]()}</span>` : ''}</div>`).join('');
  return `<div class="screen" style="background:#FFF6E5">
    <header class="bar dark-text" style="background:#FFC93C">
      <div class="back-space"></div>
      <p class="eyebrow">${fmt(date)} · ${esc(m.where)}</p>
      <h1>Morning plan</h1>
      <p class="lead">${esc(m.headline)}</p>
    </header>
    <div class="section stack tight">${rows}</div>
    ${editing === date ? '' : `
    ${isParent ? `<div class="section"><button type="button" class="btn ink" data-act="edit-times">${I.lock(20)} Change the times</button></div>` : ''}
    <div class="note note-blue">${I.clock(36)}<div><p class="title">${S.changedTimes(date) ? 'Times changed by a parent' : 'Suggested times'}</p><p>Parents can change these with the parent PIN. Changes show on everyone's phone.</p></div></div>${syncLine()}`}
    <div class="end-space"></div>
  </div>`;
}

function mornings() {
  return `<div class="screen" style="background:#FFF6E5">
    ${header('Morning plans', 'Wake-up, bags, breakfast and lobby times for each big morning.', '#FFC93C', true)}
    ${remindCard()}
    <div class="section stack tight">${T.mornings.map((m) => morningCard(m, m.headline.split(/[.!]/)[0])).join('')}</div>
    <div class="end-space"></div>
  </div>`;
}

/* ---------- parent mode ---------- */
function parentScreen() {
  const who = S.parent();
  return `<div class="screen">
    ${header('Parent mode', who ? `Unlocked for ${esc(who)} on this phone.` : 'For Steve, Katrina and Kim.', 'var(--ink)')}
    ${who ? `<div class="section stack">
        <div class="card pad"><p class="title">You can now</p><ul class="bullets" style="margin-top:8px"><li>Change the times on any morning plan</li><li>See everyone's train tickets</li><li>See everyone's passports</li><li>See the trip money</li></ul></div>
        <a class="card card-link" href="#/budget">${I.coins(36)}<span class="grow"><span class="title" style="display:block">Trip money</span><span class="sub" style="display:block">Spent, still to pay, and who owes who</span></span>${I.chevron()}</a>
        <a class="btn" href="#/mornings">Go to morning plans</a>
        <button type="button" class="btn ink" data-act="leave-parent">Leave parent mode</button>
      </div>`
    : `<form class="section stack" id="pinform">
        <div class="card pad"><p class="title">Who are you?</p><div class="chips" style="padding:10px 0 0">${T.parents.map((n, i) => `<label class="chip-radio"><input type="radio" name="who" value="${esc(n)}"${i === 0 ? ' checked' : ''}><span>${esc(n)}</span></label>`).join('')}</div></div>
        <div class="card pad"><label class="title" for="pin">Parent PIN</label><input id="pin" class="pin-input" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" required></div>
        <p class="err-inline" id="pinerr" role="alert"></p>
        <button class="btn" type="submit">${I.lock(20)} Unlock</button>
      </form>`}
    <div class="end-space"></div>
  </div>`;
}

/* ---------- weather ---------- */
function weatherScreen() {
  return `<div class="screen">
    ${header('Weather and what to wear', 'Forecasts start about 2 weeks ahead. Before that, the usual December weather.', 'var(--teal)')}
    <div class="section stack tight" data-weather="all"><p class="empty">Loading the weather…</p></div>
    <p class="small-print">Forecasts from Open-Meteo. Temperatures in °C.</p>
    <div class="end-space"></div>
  </div>`;
}

function wxCard(w, big = false) {
  const d = Wx.describe(w.code);
  return `<div class="card wx-card${big ? ' big' : ''}">
    <div class="row">
      <span class="wx-ico">${I.weatherIcon(d.icon, big ? 56 : 44)}</span>
      <div class="grow"><p class="eyebrow">${fmt(w.date)} · ${esc(w.placeName)}</p>
      <p class="title" style="margin-top:2px">${w.max}° <span class="lo">/ ${w.min}°</span> <span class="wx-label">${esc(w.forecast ? d.label : 'Usual for December')}</span></p>
      ${w.forecast && w.rain !== null ? `<p class="sub">${w.rain}% chance of rain</p>` : ''}</div>
    </div>
    <ul class="wear">${Wx.whatToWear(w).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
  </div>`;
}

async function hydrateWeather() {
  const boxes = app.querySelectorAll('[data-weather]');
  if (!boxes.length) return;
  const t = today();
  const all = await Wx.tripWeather(T, t < T.start ? T.start : t).catch(() => null);
  if (!all) return;
  boxes.forEach((box) => {
    const mode = box.dataset.weather;
    let list = all.filter((w) => w.date >= t);
    if (mode === 'temp') { if (list.length) box.textContent = `${list[0].max}°`; return; }
    if (mode === 'next') list = list.slice(0, 2);
    box.innerHTML = list.length ? list.map((w, i) => wxCard(w, mode === 'next' && i === 0)).join('') : '<p class="empty">The trip is over. Welcome home!</p>';
  });
}

function notFound() {
  return `<div class="screen">${header('Not found', 'That page is not in the trip.', 'var(--ink)')}</div>`;
}

/* ---------- family sharing: who am I, messages, Shout, photo diary ---------- */
const timeStr = (ms) => { const d = new Date(ms); return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}${d.getHours() < 12 ? 'am' : 'pm'}`; };
const dayStr = (ms) => fmt(iso(new Date(ms)));
const familyOf = (n) => (T.travellers.find((p) => p.name === n) || {}).family;
// Each traveller gets their own name colour in Messages (by their place in the traveller list).
const NAME_COLOURS = ['#1E6FD9', '#D6336C', '#7B4FD6', '#157A52', '#C25700', '#C0392B', '#0E7F9E', '#8A6D00'];
const nameColour = (n) => { const i = T.travellers.findIndex((p) => p.name === n); return i < 0 ? 'var(--green)' : NAME_COLOURS[i % NAME_COLOURS.length]; };
const FAMILIES = () => [...new Set(T.travellers.map((p) => p.family))];
const plural = (f) => `${f}s`;

function syncLine(key) {
  const s = S.status();
  const w = S.waiting();
  let txt = key ? `Private: only ${andList(chatPeople(key))}.` : 'Shared with the whole family.';
  if (s === 'off') txt = 'Family sharing is not switched on yet.';
  else if (s === 'error') txt = 'Could not reach the family database. Let Steve know.';
  else if (s === 'offline') txt = w ? `No internet right now. ${w} change${w > 1 ? 's' : ''} will send when you're back online.` : 'No internet right now. Showing what this phone saved last.';
  else if (s === 'connecting') txt = w ? 'Sending…' : 'Connecting to the family…';
  else if (w) txt = 'Sending…';
  return `<p class="sync-line sync-${s}">${esc(txt)}</p>`;
}

function whoGate(title, color) {
  const cur = S.me();
  return `<div class="screen">
    ${header(title, cur ? `This phone is set to ${esc(cur)}.` : 'First, who is using this phone?', color)}
    <div class="section"><div class="ready-grid">${NAMES().map((n) => `<button type="button" class="ready-btn" data-me="${esc(n)}" aria-pressed="${n === cur}"><span class="tick" aria-hidden="true">${n === cur ? '✓' : ''}</span>${esc(n)}</button>`).join('')}</div>
    <p class="sub" style="margin-top:12px;text-align:center">You only need to do this once. You can change it at the bottom of Home.</p></div>
    <div class="end-space"></div>
  </div>`;
}
const meScreen = () => whoGate('Who are you?', 'var(--ink)');

/* messages: the whole family, or a private chat between some of us */
// A private chat is named by who is in it: "p" + their places in the traveller list, like "p0-5".
const chatKey = (names) => `p${[...new Set(names)].map((n) => NAMES().indexOf(n)).filter((i) => i >= 0).sort((a, b) => a - b).join('-')}`;
const chatPeople = (key) => (/^p\d+(-\d+)*$/.test(key || '') ? key.slice(1).split('-').map((i) => NAMES()[Number(i)]).filter(Boolean) : []);
const andList = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const chatNames = new Map(); // names given to new groups that have no messages yet (this phone only)
function chatName(key) {
  const named = [...S.messages(key)].reverse().find((m) => m.group);
  if (named) return named.group;
  if (chatNames.get(key)) return chatNames.get(key);
  return andList(chatPeople(key).filter((n) => n !== S.me())) || 'Claude (park alerts)';
}
const textOf = (m) => (m.chat ? (m.body ?? '') : m.text);
const seenStore = (key) => (key ? `seen@${key}` : 'seen');
const seen = (key) => { try { return Number(localStorage.getItem(seenStore(key))) || 0; } catch { return 0; } };
const unreadIn = (key) => { const me = S.me(); const s = seen(key); return S.messages(key).filter((m) => m.from !== me && m.at > s).length; };
const myChats = () => (S.me() ? S.myChats(S.me()) : []);
const unread = () => unreadIn(null) + myChats().reduce((n, c) => n + unreadIn(c.key), 0);
let pickedMsg = null; // the message tapped to show delete and who has seen it
let reactMsg = null; // the message double-tapped to show the emoji choices
let lastTap = { id: null, at: 0 };
let picking = null; // names ticked on the New chat screen
const seenBy = (m) => { const at = S.seenAt(); const who = m.chat ? chatPeople(m.chat) : NAMES(); return who.filter((n) => n !== m.from && (at[S.seenField(n, m.chat)] || 0) >= m.at); };
function seenLine(m) {
  const who = seenBy(m);
  const others = (m.chat ? chatPeople(m.chat) : NAMES()).filter((n) => n !== m.from).length;
  const txt = !who.length ? 'Not seen yet' : who.length >= others ? (others === 1 ? 'Seen' : 'Seen by everyone') : `Seen by ${who.join(', ')}`;
  return `<span class="seen">${who.length ? '✓✓ ' : '✓ '}${esc(txt)}</span>`;
}
// Messages looks and works like iPhone Messages: a list of conversations (#/chat), then each
// conversation on its own screen: the family (#/chat/family) or a private chat (#/chat/p0-5).
const initialsOf = (n) => { const p = T.travellers.find((x) => x.name === n); const full = (p && p.fullName) || n; const w = full.split(/\s+/).filter(Boolean); return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : full.slice(0, 2)).toUpperCase(); };
function avatar(key, size = 52) {
  if (!key || key === 'family') return `<span class="im-av fam" style="--s:${size}px" aria-hidden="true">👨‍👩‍👧‍👦</span>`;
  const others = chatPeople(key).filter((n) => n !== S.me());
 if (!others.length) return `<span class="im-av fam" style="--s:${size}px" aria-hidden="true">🤖</span>`;
  if (others.length === 1) return `<span class="im-av" style="--s:${size}px;background:${nameColour(others[0])}" aria-hidden="true">${esc(initialsOf(others[0]))}</span>`;
  return `<span class="im-av grp" style="--s:${size}px" aria-hidden="true">${others.slice(0, 2).map((n) => `<i style="background:${nameColour(n)}">${esc(initialsOf(n))}</i>`).join('')}</span>`;
}
function whenStr(ms) {
  const d = iso(new Date(ms));
  const now = new Date();
  if (d === iso(now)) return timeStr(ms);
  if (d === iso(new Date(now.getTime() - 86400000))) return 'Yesterday';
  return fmt(d).replace(/^\w+ /, '');
}
const convoName = (key) => (key === 'family' ? 'Everyone' : chatName(key));
const convoKey = (key) => (key === 'family' ? null : key);
const previewOf = (m, key) => { const me = S.me(); const words = m.pic && textOf(m) === S.PIC_TEXT ? '📷 Picture' : textOf(m); const many = key === 'family' || chatPeople(key).length > 2; return many ? `${m.from === me ? 'You' : m.from}: ${words}` : (m.from === me ? `You: ${words}` : words); };
function inbox() {
  const convos = [{ key: 'family', last: S.messages(null).slice(-1)[0] }, ...myChats()];
  convos.sort((a, b) => (b.last ? b.last.at : 0) - (a.last ? a.last.at : 0));
  const rows = convos.map(({ key, last }) => {
    const n = unreadIn(convoKey(key));
    return `<a class="im-row${n ? ' unread' : ''}" href="#/chat/${key}"><span class="im-dot" aria-label="${n ? `${n} new` : ''}"></span>${avatar(key)}<span class="im-txt"><span class="im-top"><b>${esc(convoName(key))}</b><time>${last ? whenStr(last.at) : ''}</time>${I.chevron(14)}</span><span class="im-prev">${last ? esc(previewOf(last, key)) : key === 'family' ? 'The whole family sees these.' : ''}</span></span></a>`;
  }).join('');
  return `<div class="screen im-inbox">
    <header class="im-head"><h1>Messages</h1><a class="im-compose" href="#/chat/new" aria-label="New message">${I.compose(26)}</a></header>
    ${familyStrip('chat')}
    <div class="im-list">${rows}</div>
    ${convos.length < 2 ? '<p class="sub" style="text-align:center;margin:16px 24px">Tap the pencil at the top to message one person or a small group privately.</p>' : ''}
    ${S.status() !== 'ok' ? syncLine() : ''}
    <div class="end-space"></div>
  </div>`;
}
function chat(arg) {
  const me = S.me();
  if (!me) return whoGate('Messages', 'var(--green)');
  if (!arg) return inbox();
  if (arg === 'new') return newChat();
  const key = arg === 'family' ? null : arg;
  const people = key ? chatPeople(key) : NAMES();
  // A one-person chat only holds alerts Claude sends to that person (like "Frozen is running again").
  if (key && (!people.includes(me) || (people.length < 2 && !S.messages(key).length))) return inbox();
  const list = S.messages(key).slice(-200);
  if (list.length) { try { localStorage.setItem(seenStore(key), String(Math.max(seen(key), list[list.length - 1].at))); } catch { /* ignore */ } S.markSeen(me, list[list.length - 1].at, key); }
  const lastMine = [...list].reverse().find((m) => m.from === me);
  const canDelete = (m) => m.from === me || !!S.parent();
  const others = people.filter((n) => n !== me);
  const group = !key || others.length > 1;
  const elsewhere = unread() - unreadIn(key);
  let prev = null;
  const rows = list.map((m, i) => {
    const next = list[i + 1];
    const gap = !prev || m.at - prev.at > 45 * 60000 || dayStr(m.at) !== dayStr(prev.at);
    const sep = gap ? `<p class="im-when"><b>${whenStr(m.at) === timeStr(m.at) ? 'Today' : esc(whenStr(m.at))}</b> ${timeStr(m.at)}</p>` : '';
    const mine = m.from === me;
    const firstOfRun = gap || prev.from !== m.from;
    const lastOfRun = !next || next.from !== m.from || next.at - m.at > 45 * 60000;
    prev = m;
    const picked = pickedMsg === m.id;
    const words = textOf(m);
    const name = group && !mine && firstOfRun ? `<p class="im-name" style="color:${nameColour(m.from)}">${esc(m.from)}</p>` : '';
    const re = Object.entries(m.re || {}).filter(([, e]) => e);
    const reWho = re.length ? `<span class="im-rewho">${re.map(([n, e]) => `${e} ${esc(n === me ? 'You' : n)}`).join(' · ')}</span>` : '';
    const tools = picked ? `<div class="im-tools${mine ? ' mine' : ''}"><span>${timeStr(m.at)}${mine ? ` · ${seenLine(m)}` : ''}</span>${reWho}<button type="button" class="chip soft" data-reactopen="${esc(m.id)}">😀 React</button>${words && words !== S.PIC_TEXT ? `<button type="button" class="chip soft" data-copy="${esc(words)}">Copy</button>` : ''}${canDelete(m) ? `<button type="button" class="chip" data-unmsg="${esc(m.id)}">🗑 Delete</button>` : ''}</div>` : '';
    const counts = {};
    re.forEach(([, e]) => { counts[e] = (counts[e] || 0) + 1; });
    const badge = re.length ? `<span class="im-re" aria-label="Reactions">${Object.entries(counts).map(([e, n]) => `${e}${n > 1 ? `<small>${n}</small>` : ''}`).join('')}</span>` : '';
    const pickRow = reactMsg === m.id ? `<div class="im-react${mine ? ' mine' : ''}" role="group" aria-label="React with an emoji">${S.REACTIONS.map((e) => `<button type="button" data-react="${esc(m.id)}|${e}"${(m.re || {})[me] === e ? ' class="on"' : ''}>${e}</button>`).join('')}</div>` : '';
    const status = mine && m === lastMine && !picked ? `<p class="im-status">${seenBy(m).length ? (group ? seenLine(m).replace(/<[^>]+>|✓/g, '').trim() : 'Read') : 'Delivered'}</p>` : '';
    return `${sep}${name}${pickRow}<div class="im-b${mine ? ' mine' : ''}${lastOfRun ? ' tail' : ''}${picked ? ' picked' : ''}${m.pic ? ' has-pic' : ''}${re.length ? ' has-re' : ''}" data-msg="${esc(m.id)}">${badge}${m.pic ? `<button type="button" class="msg-pic" data-mpic="${esc(m.id)}" aria-label="Show the picture full screen"><img data-thumb="${esc(m.id)}"${thumbCache.has(m.id) ? ` src="${thumbCache.get(m.id)}"` : ''} alt="Picture from ${esc(m.from)}"></button>` : ''}${m.pic && words === S.PIC_TEXT ? '' : `<p>${esc(words)}</p>`}</div>${tools}${status}`;
  }).join('');
  const sub = key ? `🔒 Only ${esc(andList([...others, 'you']))}` : `${NAMES().length} people`;
  return `<div class="screen chat-screen im-chat">
    <header class="im-bar"><a class="im-back" href="#/chat" aria-label="All messages">${I.back(24)}${elsewhere ? `<b>${elsewhere}</b>` : ''}</a><div class="im-who">${avatar(key || 'family', 40)}<b>${esc(key ? chatName(key) : 'Everyone')}</b><small>${sub}</small></div><span class="im-back-space"></span></header>
    <div class="im-msgs">${rows || `<p class="empty">${key ? `Only ${esc(andList(others))} will see what you send here.` : 'No messages yet. Say hello!'}</p>`}</div>
    <div class="im-sync">${S.status() !== 'ok' || S.waiting() ? syncLine(key) : ''}</div>
    <form class="chat-form im-form" id="chatform" data-chat="${key || ''}"><label class="pic-btn" aria-label="Send a picture">${I.camera(24)}<input type="file" accept="image/*" multiple data-msgpic hidden></label><textarea name="text" rows="1" placeholder="Message" maxlength="1000" required></textarea><button type="submit" class="im-send" aria-label="Send">${I.sendUp(20)}</button></form>
  </div>`;
}
// Who a private message goes to, and the group's name if it has one.
const chatInfo = (key) => (key ? { key, to: chatPeople(key), name: (() => { const n = chatName(key); return n === andList(chatPeople(key).filter((x) => x !== S.me())) ? '' : n; })() } : null);
// A conversation stays at its newest message (like iPhone Messages) unless you scroll up to read.
let chatPinned = true;
const inConvo = () => { const [, n, a] = (location.hash || '').split('/'); return n === 'chat' && !!a && a !== 'new'; };
const toBottom = () => window.scrollTo(0, document.documentElement.scrollHeight);
function keepAtBottom() { if (chatPinned && inConvo()) toBottom(); }
window.addEventListener('scroll', () => { if (inConvo()) chatPinned = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 120; }, { passive: true });
if ('ResizeObserver' in window) new ResizeObserver(keepAtBottom).observe(app);
// Update just the messages, leaving the typing box alone, so the keyboard stays up and nothing flickers.
function patchChat() {
  if (!inConvo() || !app.querySelector('#chatform')) return false;
  const tmp = document.createElement('div');
  tmp.innerHTML = chat(location.hash.split('/')[2]);
  const parts = ['.im-bar', '.im-msgs', '.im-sync'].map((sel) => [app.querySelector(sel), tmp.querySelector(sel)]);
  if (parts.some(([a, b]) => !a || !b)) return false;
  parts.forEach(([a, b]) => a.replaceWith(b));
  hydrateThumbs();
  keepAtBottom();
  return true;
}
const redrawChat = () => { if (!patchChat()) render(); };
// Start a private chat: tick one person, or a few for a small group.
function newChat() {
  const me = S.me();
  if (!picking) picking = new Set();
  const others = T.travellers.filter((p) => p.name !== me);
  const quick = [
    ['Parents', others.filter((p) => p.parent)], ['Kids', others.filter((p) => !p.parent)],
    ...FAMILIES().map((f) => [plural(f), others.filter((p) => p.family === f)])
  ].filter(([, list]) => list.length > 1);
  const n = picking.size;
  return `<div class="screen">
    <header class="im-head"><a class="im-cancel" href="#/chat">Cancel</a><h1 style="font-size:20px;text-align:center;flex:1">New Message</h1><span class="im-cancel" style="visibility:hidden">Cancel</span></header>
    <p class="sub" style="margin:0 20px 4px">Pick one person, or a few for a small group. Only the people you pick will see it.</p>
    <form class="section" id="newchatform">
      <p class="h2">Quick groups</p>
      <div class="chips">${quick.map(([label, list]) => `<button type="button" class="chip" data-pickset="${esc(list.map((p) => p.name).join('|'))}">${esc(label)}</button>`).join('')}</div>
      <p class="h2" style="margin-top:16px">Who is it with?</p>
      <div class="ready-grid">${others.map((p) => `<button type="button" class="ready-btn" data-pick="${esc(p.name)}" aria-pressed="${picking.has(p.name)}" style="--who:${nameColour(p.name)}"><span class="tick" aria-hidden="true">${picking.has(p.name) ? '✓' : ''}</span>${esc(p.name)}</button>`).join('')}</div>
      ${n > 1 ? `<label class="h2" for="gname" style="display:block;margin-top:16px">Group name (optional)</label><input id="gname" name="gname" class="text-input" maxlength="40" placeholder="${esc(andList([...picking]))}">` : ''}
      <button class="btn" type="submit" style="margin-top:16px"${n ? '' : ' disabled'}>${n ? `Chat with ${esc(andList([...picking]))}` : 'Pick someone first'}</button>
      <p class="sub" style="margin-top:10px;text-align:center">You and them, nobody else. It shows up in your chats after the first message.</p>
    </form>
    <div class="end-space"></div>
  </div>`;
}

// Pictures in Messages (for example Visit Japan Web QR screenshots). They are locked with the family
// file key on this phone before they go online, and kept sharp enough for a QR code to scan.
const thumbCache = new Map();
async function msgPicBlob(file) {
  for (const [max, q] of [[2000, 0.88], [1600, 0.8], [1200, 0.72]]) {
    const b = await shrink(file, max, q);
    if (b.size < 690000) return b;
  }
  return shrink(file, 1000, 0.65);
}
function picturePrompt(files, key) {
  const to = key ? chatName(key) : 'the family';
  const urls = files.map((f) => URL.createObjectURL(f));
  const el = document.createElement('div');
  el.className = 'big-show sheet';
  el.innerHTML = `<form class="sheet-card" id="msgpicform"><div class="pic-previews">${urls.map((u) => `<img src="${u}" alt="">`).join('')}</div>
    <label class="title" for="mcap">${files.length > 1 ? `Send ${files.length} pictures` : 'Send this picture'} to ${esc(to)}${key ? ' (private)' : ''}. Add a note (optional)</label>
    <input id="mcap" class="text-input" maxlength="300" placeholder="Our arrival QR codes">
    <button class="btn" type="submit">Send</button><button class="btn ink" type="button" data-act="cancel">Cancel</button></form>`;
  document.body.appendChild(el);
  const close = () => { el.remove(); urls.forEach((u) => URL.revokeObjectURL(u)); };
  el.querySelector('[data-act=cancel]').addEventListener('click', close);
  el.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = el.querySelector('button[type=submit]');
    btn.disabled = true;
    const note = el.querySelector('#mcap').value.trim();
    try {
      for (let i = 0; i < files.length; i++) {
        btn.textContent = files.length > 1 ? `Sending ${i + 1} of ${files.length}…` : 'Sending…';
        const thumb = await sealBlob(T, await shrink(files[i], 420, 0.7));
        const full = await sealBlob(T, await msgPicBlob(files[i]));
        await S.sendPicture({ thumb, full, text: i === 0 ? note : '', chat: chatInfo(key) });
      }
    } catch (err) {
      console.warn('Could not send picture', err);
      btn.disabled = false; btn.textContent = 'Could not send. Try again';
      return;
    }
    close();
    render();
  });
}
// A Save button on a full-size picture. On iPhone it opens the share sheet, where "Save Image" puts
// it in Photos; elsewhere it downloads the file.
function addSaveButton(box, blob, name) {
  if (!box) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Save picture';
  btn.className = 'save-pic';
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const file = new File([blob], name, { type: blob.type || 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch { /* closed the share sheet */ }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  });
  box.querySelector('.big-actions').prepend(btn);
}
async function hydrateThumbs() {
  for (const img of app.querySelectorAll('img[data-thumb]')) {
    const id = img.dataset.thumb;
    const m = S.myMessage(id);
    if (!m || !m.pic) continue;
    try {
      if (img.getAttribute('src')) continue;
      if (!thumbCache.has(id)) thumbCache.set(id, URL.createObjectURL(await openSealed(T, m.pic)));
      img.addEventListener('load', keepAtBottom, { once: true });
      img.src = thumbCache.get(id);
    } catch { img.alt = 'Could not open this picture.'; }
  }
}

/* Shout: who paid and who owes who */
const UNIT = { JPY: 1, AUD: 0.01 };
const money = (units, cur) => cur === 'AUD' ? `A$${(units / 100).toFixed(2)}` : `¥${Math.round(units).toLocaleString('en-AU')}`;
function netFor(list, cur) {
  const net = Object.fromEntries(NAMES().map((n) => [n, 0]));
  list.filter((s) => s.cur === cur).forEach((s) => {
    const among = s.among && s.among.length ? s.among : NAMES();
    const total = Math.round(s.amount / UNIT[cur]);
    const share = Math.floor(total / among.length);
    const rem = total - share * among.length;
    among.forEach((n, i) => { net[n] = (net[n] || 0) - share - (i < rem ? 1 : 0); });
    net[s.by] = (net[s.by] || 0) + total;
  });
  return net;
}
function settle(net) {
  const owe = Object.entries(net).filter(([, v]) => v < 0).map(([n, v]) => [n, -v]).sort((a, b) => b[1] - a[1]);
  const get = Object.entries(net).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const out = [];
  let i = 0; let j = 0;
  while (i < owe.length && j < get.length) {
    const amt = Math.min(owe[i][1], get[j][1]);
    if (amt > 0) out.push({ from: owe[i][0], to: get[j][0], amt });
    owe[i][1] -= amt; get[j][1] -= amt;
    if (!owe[i][1]) i++;
    if (!get[j][1]) j++;
  }
  return out;
}
function shout() {
  if (!S.me()) return whoGate('Shout', 'var(--yellow)');
  const list = S.shouts();
  const curs = ['JPY', 'AUD'].filter((c) => list.some((s) => s.cur === c));
  const summary = curs.map((cur) => {
    const net = netFor(list, cur);
    const fam = {};
    Object.entries(net).forEach(([n, v]) => { const f = familyOf(n); fam[f] = (fam[f] || 0) + v; });
    const famMoves = settle(fam);
    const people = settle(net);
    return `<div class="card pad">
      <p class="eyebrow">${cur === 'JPY' ? 'Japanese yen' : 'Australian dollars'}</p>
      <p class="title" style="margin-top:4px">${famMoves.length ? famMoves.map((m) => `The ${esc(plural(m.from))} owe the ${esc(plural(m.to))} <span class="amt">${money(m.amt, cur)}</span>`).join('<br>') : 'The families are all square.'}</p>
      ${people.length ? `<details class="owe-more"><summary>Person by person</summary><ul class="owe-list">${people.map((m) => `<li><b>${esc(m.from)}</b> pays <b>${esc(m.to)}</b><span class="amt">${money(m.amt, cur)}</span></li>`).join('')}</ul></details>` : ''}
    </div>`;
  }).join('');
  const rows = list.slice().reverse().map((s) => {
    const among = s.among && s.among.length ? s.among : NAMES();
    const who = among.length === NAMES().length ? 'everyone' : FAMILIES().find((f) => { const fm = NAMES().filter((n) => familyOf(n) === f); return fm.length === among.length && fm.every((n) => among.includes(n)); });
    const split = who === 'everyone' ? 'Split between everyone' : who ? `Split between the ${plural(who)}` : `Split between ${among.join(', ')}`;
    return `<div class="card shout-row"><div class="grow"><p class="title" style="font-size:17px">${esc(s.what)}</p><p class="sub">${esc(s.by)} paid · ${dayStr(s.at)}</p><p class="sub">${esc(split)}</p></div>
      <div class="shout-side"><span class="amt">${money(Math.round(s.amount / UNIT[s.cur]), s.cur)}</span><button type="button" class="link-btn" data-unshout="${s.id}">Remove</button></div></div>`;
  }).join('');
  return `<div class="screen">
    ${header('Shout', 'Who paid, and who owes who.', '#FFC93C', true)}
    ${familyStrip('shout')}
    <div class="section"><a class="btn" href="#/shoutadd" style="margin-top:0">${I.coins(28)} Add who paid</a></div>
    <div class="section stack">${summary || '<p class="empty">Nothing added yet. When someone pays for the group, add it here and the app works out who owes who.</p>'}</div>
    ${rows ? `<div class="section"><p class="section-title">Everything paid</p><div class="stack tight">${rows}</div></div>` : ''}
    ${syncLine()}
    <div class="end-space"></div>
  </div>`;
}
function shoutAdd() {
  const me = S.me();
  if (!me) return whoGate('Shout', 'var(--yellow)');
  return `<div class="screen">
    ${header('Add a shout', 'Who paid, how much, and who it was for.', '#FFC93C', true)}
    <form class="section stack" id="shoutform">
      <div class="card pad"><label class="title" for="what">What was it?</label><input id="what" name="what" class="text-input" placeholder="Dinner at the ramen place" maxlength="80" required></div>
      <div class="card pad"><label class="title" for="amount">How much?</label>
        <div class="row" style="margin-top:10px"><input id="amount" name="amount" class="text-input" inputmode="decimal" placeholder="0" required style="margin:0">
        <div class="chips" style="padding:0;flex:none"><label class="chip-radio"><input type="radio" name="cur" value="JPY" checked><span>¥ Yen</span></label><label class="chip-radio"><input type="radio" name="cur" value="AUD"><span>A$</span></label></div></div></div>
      <div class="card pad"><p class="title">Who paid?</p><div class="chips" style="padding:10px 0 0">${NAMES().map((n) => `<label class="chip-radio"><input type="radio" name="by" value="${esc(n)}"${n === me ? ' checked' : ''}><span>${esc(n)}</span></label>`).join('')}</div></div>
      <div class="card pad"><p class="title">Who was it for?</p>
        <div class="chips" style="padding:10px 0 0"><button type="button" class="chip" data-preset="all">Everyone</button>${FAMILIES().map((f) => `<button type="button" class="chip" data-preset="${esc(f)}">The ${esc(plural(f))}</button>`).join('')}</div>
        <div class="chips" style="padding:10px 0 0">${NAMES().map((n) => `<label class="chip-radio"><input type="checkbox" name="among" value="${esc(n)}" checked><span>${esc(n)}</span></label>`).join('')}</div>
        <p class="sub" style="margin-top:8px">It is split evenly between the people ticked.</p></div>
      <p class="err-inline" id="shouterr" role="alert"></p>
      <button class="btn" type="submit">Save</button>
    </form>
    <div class="end-space"></div>
  </div>`;
}

/* photo diary */
function diary() {
  if (!S.me()) return whoGate('Photo diary', 'var(--pink)');
  const list = S.photos().slice().reverse();
  const days = [];
  list.forEach((p) => { const d = p.date || iso(new Date(p.at)); let g = days.find((x) => x.d === d); if (!g) days.push(g = { d, items: [] }); g.items.push(p); });
  return `<div class="screen">
    ${header('Photo diary', 'Our best photos, day by day. Everyone sees them.', 'var(--pink)')}
    ${familyStrip('diary')}
    <div class="section"><label class="btn" style="margin-top:0">${I.camera(28)} Add a photo<input type="file" accept="image/*" data-diary hidden></label></div>
    ${days.map((g) => `<div class="section"><p class="section-title">${fmt(g.d)}</p><div class="diary-grid">${g.items.map((p) => `<figure class="diary-item"><button type="button" class="diary-pic" data-full="${p.id}"><img src="${esc(p.thumb)}" alt="${esc(p.caption || 'Photo')}"></button><figcaption>${p.caption ? `${esc(p.caption)} ` : ''}<span>${esc(p.by)}</span>${p.by === S.me() ? ` <button type="button" class="link-btn" data-undiary="${p.id}">Remove</button>` : ''}</figcaption></figure>`).join('')}</div></div>`).join('') || '<p class="empty">No photos yet. Add the first one!</p>'}
    ${syncLine()}
    <div class="end-space"></div>
  </div>`;
}
const toDataURL = (blob) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
async function diaryPrompt(file) {
  const preview = URL.createObjectURL(file);
  const el = document.createElement('div');
  el.className = 'big-show sheet';
  el.innerHTML = `<form class="sheet-card" id="diaryform"><img src="${preview}" alt=""><label class="title" for="cap">Add a caption (optional)</label><input id="cap" class="text-input" maxlength="120" placeholder="Snow monkeys!"><button class="btn" type="submit">Add to the diary</button><button class="btn ink" type="button" data-act="cancel">Cancel</button></form>`;
  document.body.appendChild(el);
  const close = () => { el.remove(); URL.revokeObjectURL(preview); };
  el.querySelector('[data-act=cancel]').addEventListener('click', close);
  el.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = el.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Adding…';
    const thumb = await toDataURL(await shrink(file, 360, 0.6));
    let full = await toDataURL(await shrink(file, 1280, 0.72));
    if (full.length > 900000) full = await toDataURL(await shrink(file, 900, 0.6));
    const t = today();
    await S.addDiaryPhoto({ thumb, full, caption: el.querySelector('#cap').value.trim(), date: t });
    close();
    render();
  });
}

/* dinner: what do we feel like, and where shall we go? */
const FOODS = [['ramen', 'Ramen', '🍜'], ['sushi', 'Sushi', '🍣'], ['okonomiyaki', 'Okonomiyaki', '🥞'], ['bbq', 'Barbecue', '🥩'], ['fried', 'Tempura or crumbed', '🍤'], ['hotpot', 'Hotpot', '🍲'], ['noodles', 'Udon or noodles', '🥢'], ['western', 'Pizza or burgers', '🍕'], ['konbini', '7-Eleven picnic', '🍙']];
const nights = () => { const out = []; for (let d = T.start; d < T.end; d = iso(new Date(parse(d).getTime() + 86400000))) out.push(d); return out; };
function dinner(arg) {
  const me = S.me();
  if (!me) return whoGate('Dinner', 'var(--red)');
  const all = nights();
  const t = today();
  const date = all.includes(arg) ? arg : all.includes(t) ? t : all[0];
  const hotel = hotelFor(date);
  const picks = ((T.dinners || {})[hotel && hotel.id] || []);
  const v = S.votes(date);
  const who = (kind, val) => Object.entries(v).filter(([, x]) => x && x[kind] === val).map(([n]) => n);
  const mine = v[me] || {};
  const foodCounts = FOODS.map(([id]) => who('food', id).length);
  const topFood = Math.max(0, ...foodCounts);
  const favs = FOODS.filter((f, i) => topFood && foodCounts[i] === topFood).map((f) => f[0]);
  const placeCounts = picks.map((p) => who('place', p.id).length);
  const topPlace = Math.max(0, ...placeCounts);
  const leader = topPlace ? picks[placeCounts.indexOf(topPlace)] : null;
  const isTonight = date === t;
  return `<div class="screen">
    <header class="bar" style="background:var(--red)">
      <div class="back-space"></div>
      <p class="eyebrow" style="color:#FFE3E0">${fmt(date)}${hotel ? ` · near ${esc(hotel.short)}` : ''}</p>
      <h1>${isTonight ? 'Dinner tonight' : 'Dinner'}</h1>
      <p class="lead">Vote for what you feel like and where to go. Everyone sees the votes.</p>
    </header>
    ${familyStrip('dinner')}
    <div class="night-row">${all.map((d) => `<a href="#/dinner/${d}" class="night${d === date ? ' on' : ''}">${DAYS[parse(d).getDay()]}<b>${dayNum(d)}</b></a>`).join('')}</div>
    ${leader ? `<div class="note note-green"><span class="big-emoji">🏆</span><div><p class="title">${esc(leader.name)} is winning</p><p>${topPlace} vote${topPlace > 1 ? 's' : ''}: ${esc(who('place', leader.id).join(', '))}</p></div></div>` : ''}
    <div class="section"><h2 class="section-title">What do we feel like?</h2>
      <div class="food-grid">${FOODS.map(([id, label, em], i) => `<button type="button" class="food-btn${favs.includes(id) ? ' top' : ''}" data-vote="${date}|food|${id}" aria-pressed="${mine.food === id}"><span class="em">${em}</span><span class="lbl">${label}</span>${foodCounts[i] ? `<span class="cnt">${foodCounts[i]}</span>` : ''}</button>`).join('')}</div>
      ${topFood ? `<p class="sub" style="margin-top:8px">${FOODS.filter((f) => favs.includes(f[0])).map((f) => `${f[1]}: ${esc(who('food', f[0]).join(', '))}`).join('<br>')}</p>` : ''}
    </div>
    <div class="section"><h2 class="section-title">Where shall we go?</h2>
      ${picks.length ? `<div class="stack">${picks.map((p, i) => `<div class="card pad dine${favs.includes(p.food) ? ' match' : ''}">
        ${favs.includes(p.food) ? '<p class="match-tag">Matches what we feel like</p>' : ''}
        <div class="row" style="align-items:flex-start"><span class="big-emoji">${(FOODS.find((f) => f[0] === p.food) || [0, 0, '🍽️'])[2]}</span>
        <div class="grow"><p class="title">${esc(p.name)}</p><p class="jp" lang="ja">${esc(p.jp)}</p><p class="sub">${esc(p.area)} · ${esc(p.price)}</p></div></div>
        <p style="margin-top:8px;font-size:15px;line-height:1.4">${esc(p.note)}</p>
        ${p.book ? '<p class="sub" style="font-weight:700;color:var(--orange)">Best to book ahead for 8 (ask the hotel front desk).</p>' : ''}
        <div class="row" style="margin-top:10px;gap:10px">
          <button type="button" class="vote-btn" data-vote="${date}|place|${p.id}" aria-pressed="${mine.place === p.id}">${mine.place === p.id ? '✓ My vote' : 'Vote'}${placeCounts[i] ? ` · ${placeCounts[i]}` : ''}</button>
          <a class="map-btn" href="https://maps.apple.com/?q=${encodeURIComponent(`${p.jp} ${hotel.city.split(' ')[0]}`)}" target="_blank" rel="noopener">Map</a>
        </div>
        ${placeCounts[i] ? `<p class="sub">${esc(who('place', p.id).join(', '))}</p>` : ''}
      </div>`).join('')}</div>` : '<p class="empty">No picks for this night. We will be travelling or at the park.</p>'}
      <p class="sub" style="margin-top:12px">Open hours change, so check the map before walking over. Tap your vote again to take it back.</p>
    </div>
    ${syncLine()}
    <div class="end-space"></div>
  </div>`;
}

/* ---------- settings ---------- */
// Parents see whether the alert sender on Google's servers has the latest update (private chats
// only alert the people in them, and messages open instantly from an alert).
const SENDER_NOW = '2026-12-11';
async function checkSender() {
  const el = document.getElementById('sender-check');
  if (!el) return;
  const v = await S.senderVersion();
  if (v === undefined) return;
  el.textContent = v && v >= SENDER_NOW ? '✓ Alert sender is up to date.' : '⚠️ Alert sender needs updating (Steve: run the Cloud Shell update). Until then everyone gets an alert for private messages.';
}
function settings() {
  const me = S.me();
  const p = S.pushPrefs();
  const sw = (key, label, sub) => `<label class="switch-row"><span class="grow"><b>${label}</b><small>${sub}</small></span><input type="checkbox" class="switch" data-pref="${key}"${p[key] ? ' checked' : ''}></label>`;
  return `<div class="screen">
    ${header('Settings', 'For this phone, plus the family checklists.', 'var(--ink)')}
    <div class="section"><p class="section-title">Notifications</p>
      ${pushOn() ? `<div class="card">${sw('remind', 'Morning reminders', '10 minutes before each morning plan time')}${sw('chat', 'Message alerts', 'Family messages, and private chats you are in')}</div>` : remindCard().replace('class="note', 'class="note flush')}
      ${S.parent() ? '<p class="sub" id="sender-check" style="margin:8px 4px 0"></p>' : ''}
    </div>
    <div class="section"><p class="section-title">Family</p><div class="stack tight">
      <a class="card card-link" href="#/mornings">${I.clock(36)}<span class="grow"><span class="title" style="display:block">Morning plans</span><span class="sub" style="display:block">Wake-up, bags and lobby times for each big morning</span></span>${I.chevron()}</a>
      ${(() => { const g = readyGaps(); const gaps = [...g.mine, ...g.others]; return `<a class="card card-link" href="#/apps">${I.phone(36)}<span class="grow"><span class="title" style="display:block">Get ready${g.mine.length ? ' <b class="dot-inline" aria-label="Not set up yet"></b>' : ''}</span><span class="sub" style="display:block">${gaps.length ? esc(gaps.join(' · ')) : 'Apps and reminders are all set'}</span></span>${I.chevron()}</a>`; })()}
      <a class="card card-link" href="#/passports">${I.passport(36)}<span class="grow"><span class="title" style="display:block">Passports</span><span class="sub" style="display:block">Locked. Only parents can see everyone's.</span></span>${I.chevron()}</a>
      ${isGrownUp() ? `<a class="card card-link" href="#/budget">${I.coins(36)}<span class="grow"><span class="title" style="display:block">Trip money</span><span class="sub" style="display:block">Parents only: spent, to pay, who owes who</span></span>${I.chevron()}</a>` : ''}
    </div></div>
    <div class="section"><p class="section-title">This phone</p><div class="stack tight">
      <a class="card card-link" href="#/me">${I.chat(36)}<span class="grow"><span class="title" style="display:block">Who are you?</span><span class="sub" style="display:block">${me ? `Set to ${esc(me)}` : 'Not set yet'}</span></span>${I.chevron()}</a>
      <a class="card card-link" href="#/parent">${I.lock(36)}<span class="grow"><span class="title" style="display:block">Parent mode</span><span class="sub" style="display:block">${S.parent() ? `On (${esc(S.parent())})` : 'Off'}</span></span>${I.chevron()}</a>
    </div></div>
    <div class="section"><p class="section-title">The classic app</p>
      <a class="card card-link" href="classic/#/home"><span class="grow"><span class="title" style="display:block">Open the classic app</span><span class="sub" style="display:block">The layout from before 29 Nov, with the old Home screen. Same messages, photos and tickets.</span></span>${I.chevron()}</a>
    </div>
    ${syncLine()}
    <div class="end-space"></div>
  </div>`;
}

/* ---------- Suica guide ---------- */
// Adding Suica to Apple Wallet, step by step with Steve's screenshots (img/suica/). Nothing private in them.
const SUICA_STEPS = [
  ['1-transit-card', 'Open the Wallet app and tap + at the top right. Then tap Transit Card.'],
  ['2-suica', 'Type Suica in the search box at the bottom, then tap Suica.'],
  ['3-add-new-card', 'Tap Add New Card. (Not Transfer Existing Card.)'],
  ['4-amount', 'Tap JPY 5,000, then tap Add at the top right.'],
  ['5-agree', 'Tap Agree at the bottom.'],
  ['6-adding', 'Pay with your bank card: double-click the side button and look at your phone. Wait while it says Adding Card.'],
  ['7-done', 'Tap Done. It is now your Express Transit Card, so it works just by holding your phone to the reader. No Face ID needed.'],
  ['8-in-wallet', 'All done. Suica sits at the top of your Wallet. Go back to Get ready and tap Got it.']
];
function suicaGuide() {
  return `<div class="screen">
    ${header('Suica on your iPhone', 'Your card for trains, buses and 7-Eleven. Set it up at home before we fly: it takes 2 minutes.', '#1A9E6B')}
    <div class="note note-yellow"><img src="img/suica/card.jpg" alt="" class="suica-mini"><div><p class="title">Load ¥5,000 (about A$47)</p><p>You have to add money to make the card. ¥1,000 is the smallest. Top up any time in Wallet, even in Japan.</p></div></div>
    <div class="section"><p class="section-title">8 steps</p><div class="stack">
      ${SUICA_STEPS.map(([img, text], i) => `<figure class="card pad guide-step"><figcaption><b class="step-no">${i + 1}</b><span>${esc(text)}</span></figcaption><img src="img/suica/${img}.jpg" alt="Step ${i + 1}" loading="lazy"${img === '8-in-wallet' ? ' class="wide"' : ''}></figure>`).join('')}
    </div></div>
    <div class="section"><p class="section-title">Good to know</p><div class="card pad"><ul class="bullets">
      <li><b>Card declined?</b> Try a Mastercard or Amex. Some Australian Visa credit cards are turned down for Suica. Visa debit cards usually work.</li>
      <li><b>No bank card on your phone?</b> Ask a parent to help you set it up. In Japan you can also top up with cash at 7-Eleven or FamilyMart (say "Suica charge, please"), at station ticket machines, or at 7-Bank ATMs.</li>
      <li><b>Top up:</b> in Wallet tap Suica, then Add Money. A card can hold up to ¥20,000.</li>
      <li><b>Using it:</b> hold the top of your iPhone on the round IC reader at the gate, on the way in and out. It also pays at 7-Eleven, vending machines and lots of shops.</li>
      <li><b>Not for our booked trains:</b> the bullet trains and the Fuji Excursion use the QR tickets in this app.</li>
      <li><b>Do not load too much.</b> Leftover yen is hard to get back once we are home, so spend it before we fly out.</li>
    </ul></div></div>
    <div class="section"><a class="btn ink" href="#/apps">Back to Get ready</a></div>
    <div class="end-space"></div>
  </div>`;
}

/* ---------- travel apps checklist ---------- */
const APPS = [
  { id: 'suica', name: 'Suica in Apple Wallet', who: 'all', why: 'Tap on trains and buses, and pay at 7-Eleven. It lives in Apple Wallet, not the App Store. Load ¥5,000. iPhone 8 or newer.', link: '#/suica', linkText: 'How to add it, step by step' },
  { id: 'vjw', name: 'Visit Japan Web', who: 'parents', why: 'Immigration and customs QR codes for arriving in Japan. A parent can add the whole family.', link: 'https://www.vjw.digital.go.jp/' },
  { id: 'cathay', name: 'Cathay Pacific', who: 'all', why: 'Check in and boarding passes for our flights.', search: 'Cathay Pacific' },
  { id: 'gmaps', name: 'Google Maps', who: 'all', why: 'Best for train times and walking directions in Japan.', search: 'Google Maps' },
  { id: 'translate', name: 'Google Translate', who: 'all', why: 'Point the camera at a sign or menu to read it in English.', search: 'Google Translate' },
  { id: 'disney', name: 'Tokyo Disney Resort', who: 'all', why: 'Park tickets, wait times and fast passes at Disneyland and DisneySea.', link: 'https://apps.apple.com/au/app/id1313147771', linkText: 'Get it from the App Store' },
  { id: 'usj', name: 'Universal Studios Japan', who: 'parents', why: 'Book Super Nintendo World entry as soon as we are inside the park.', search: 'Universal Studios Japan' },
  { id: 'klook', name: 'Klook', who: 'parents', why: 'Where our Universal and Disney tickets were bought.', search: 'Klook' },
  { id: 'smartex', name: 'SmartEX', who: 'parents', why: 'Our bullet train bookings and seats.', search: 'SmartEX' }
];
// Notifications, as the first thing on the Get ready list.
function notifyRow() {
  const on = pushOn();
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let why = 'A buzz 10 minutes before each morning plan time, and when someone sends a message.';
  let btn = `<button type="button" class="vote-btn" data-act="push-on">Turn on</button>`;
  if (on) btn = '<span class="vote-btn" aria-pressed="true">✓ On</span>';
  else if (!pushSupported()) { why = apple && !standalone() ? 'Open the app from its Home Screen icon first, then come back here to turn them on.' : 'This phone or browser can not get notifications from the app.'; btn = ''; }
  else if (Notification.permission === 'denied') { why = 'They are blocked. On iPhone open Settings, then Notifications, then Japan 2026, and switch on Allow Notifications.'; btn = ''; }
  return `<div class="card pad app-row"><div class="row" style="align-items:flex-start"><div class="grow"><p class="title">Notifications</p><p class="sub">${why}</p></div>${btn}</div></div>`;
}
const appLink = (a) => a.link || (a.search ? `https://apps.apple.com/au/search?term=${encodeURIComponent(a.search)}` : '');
function appsScreen() {
  const me = S.me();
  if (!me) return whoGate('Travel apps', 'var(--ink)');
  const got = S.apps();
  const has = (a, n) => !!((got[a.id] || {})[n]);
  const isParent = !!S.parent();
  const needs = (a, n) => a.who === 'all' || T.parents.includes(n);
  const mine = APPS.filter((a) => needs(a, me));
  const grid = isParent ? `<div class="section"><p class="section-title">Who has what</p>
    <div class="card app-grid-wrap"><table class="app-grid"><thead><tr><th></th>${NAMES().map((n) => `<th><span>${esc(n)}</span></th>`).join('')}</tr></thead>
    <tbody>${APPS.map((a) => `<tr><th>${esc(a.name)}</th>${NAMES().map((n) => needs(a, n) ? `<td><button type="button" class="cell${has(a, n) ? ' yes' : ''}" data-app="${a.id}|${esc(n)}" aria-label="${esc(n)} ${esc(a.name)}">${has(a, n) ? '✓' : ''}</button></td>` : '<td class="na">·</td>').join('')}</tr>`).join('')}</tbody></table></div>
    <p class="sub" style="margin-top:8px">Tap a box to tick it for someone. A dot means they don't need it.</p></div>` : '';
  return `<div class="screen">
    ${header('Get ready', 'Install these before we fly, then tick them off.', 'var(--ink)')}
    <div class="section"><div class="stack tight">${notifyRow()}${mine.map((a) => `<div class="card pad app-row">
      <div class="row" style="align-items:flex-start"><div class="grow"><p class="title">${esc(a.name)}</p><p class="sub">${esc(a.why)}</p></div>
      <button type="button" class="vote-btn" data-app="${a.id}|${esc(me)}" aria-pressed="${has(a, me)}">${has(a, me) ? '✓ Got it' : 'Got it?'}</button></div>
      ${appLink(a) ? `<a class="map-btn" style="margin-top:10px" href="${appLink(a)}"${appLink(a).startsWith('#') ? '' : ' target="_blank" rel="noopener"'}>${a.linkText || (a.link ? 'Open the website' : 'Find it in the App Store')}</a>` : ''}
    </div>`).join('')}</div></div>
    ${grid}
    ${syncLine()}
    <div class="end-space"></div>
  </div>`;
}

/* ---------- passports ----------
   Each passport is scrambled on the phone with the family's passport lock before it is saved.
   Anyone can lock their own passport in; only the parent password can open them all. */
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
let vaultKey = null; // the opened private key, while the app is open
async function passKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function lockFor(pub, obj) {
  const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const d = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(obj)));
  const pk = await crypto.subtle.importKey('spki', unb64(pub), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const wrapped = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, pk, await crypto.subtle.exportKey('raw', k));
  return JSON.stringify({ k: b64(wrapped), iv: b64(iv), d: b64(d) });
}
async function unlockBox(box) {
  const b = JSON.parse(box);
  const raw = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, vaultKey, unb64(b.k));
  const k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(b.iv) }, k, unb64(b.d))));
}
async function openVault(password, lock) {
  const k = await passKey(password, unb64(lock.salt));
  const pkcs8 = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(lock.iv) }, k, unb64(lock.priv));
  vaultKey = await crypto.subtle.importKey('pkcs8', pkcs8, { name: 'RSA-OAEP', hash: 'SHA-256' }, true, ['decrypt']);
}
async function makeVault(password) {
  const pair = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await passKey(password, salt);
  const priv = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const lock = { pub: b64(await crypto.subtle.exportKey('spki', pair.publicKey)), priv: b64(priv), salt: b64(salt), iv: b64(iv) };
  await S.vaultPut('lock', lock);
  vaultKey = pair.privateKey;
  return lock;
}

const PP_FIELDS = [['given', 'Given names'], ['surname', 'Surname'], ['number', 'Passport number'], ['nationality', 'Nationality'], ['dob', 'Date of birth'], ['issued', 'Date of issue'], ['expires', 'Date of expiry']];
const myPassport = () => { try { return JSON.parse(localStorage.getItem('myPassport')) || null; } catch { return null; } };
let ppState = { lock: undefined, people: {}, editing: null, error: '' };

function passports() {
  const me = S.me();
  if (!me) return whoGate('Passports', 'var(--ink)');
  const isParent = !!S.parent();
  const lock = ppState.lock;
  let body;
  if (lock === undefined) body = '<p class="empty">Opening…</p>';
  else if (!lock) {
    body = isParent
      ? `<form class="section stack" id="ppsetup"><div class="card pad"><p class="title">Choose the passport password</p>
          <p class="sub" style="margin-top:6px">Steve, Katrina and Kim will all use it. At least 8 letters or numbers. Don't write it in the app or in messages: tell the other parents in person.</p>
          <input class="text-input" type="password" name="p1" minlength="8" autocomplete="new-password" placeholder="Password" required>
          <input class="text-input" type="password" name="p2" minlength="8" autocomplete="new-password" placeholder="Type it again" required></div>
          <p class="err-inline">${esc(ppState.error)}</p>
          <button class="btn" type="submit">${I.lock(20)} Lock passports with this password</button></form>`
      : '<div class="note note-yellow"><div><p class="title">Not ready yet</p><p>A parent needs to set up the passport lock first.</p></div></div>';
  } else if (ppState.editing) {
    const who = ppState.editing;
    const cur = (who === me && myPassport()) || ppState.people[who] || {};
    body = `<form class="section stack" id="ppform" data-who="${esc(who)}"><div class="card pad">
        <p class="title">${esc(who)}'s passport</p><p class="sub" style="margin-top:4px">Type it exactly as it's printed on the photo page.</p>
        ${PP_FIELDS.map(([k, l]) => `<label class="field"><span>${l}</span><input class="text-input" name="${k}" value="${esc(cur[k] || '')}" ${k === 'dob' || k === 'issued' || k === 'expires' ? 'placeholder="e.g. 14 MAR 2031"' : ''} autocomplete="off" autocapitalize="characters" required></label>`).join('')}
      </div>
      <button class="btn" type="submit">${I.lock(20)} Lock it in</button>
      <button class="btn ink" type="button" data-act="pp-cancel">Cancel</button></form>`;
  } else {
    const mine = myPassport();
    const saved = new Set(Object.keys(ppState.people).concat(ppState.savedNames || []));
    const card = (n, p) => `<div class="card pad pp-card"><div class="row"><p class="title grow">${esc(n)}</p>${isParent || n === me ? `<button type="button" class="link-btn" data-pp-edit="${esc(n)}" style="color:var(--blue)">${p || (ppState.savedNames || []).includes(n) ? 'Change' : 'Add'}</button>` : ''}</div>
      ${p ? `<dl class="pp">${PP_FIELDS.map(([k, l]) => `<div><dt>${l}</dt><dd${k === 'number' ? ` data-copy="${esc(p[k])}"` : ''}>${esc(p[k])}</dd></div>`).join('')}</dl>` : `<p class="sub">${saved.has(n) ? 'Saved and locked.' : 'Not added yet.'}</p>`}
    </div>`;
    body = isParent && !vaultKey
      ? `<form class="section stack" id="ppopen"><div class="card pad"><p class="title">Open everyone's passports</p>
          <input class="text-input" type="password" name="p" autocomplete="current-password" placeholder="Passport password" required></div>
          <p class="err-inline">${esc(ppState.error)}</p>
          <button class="btn" type="submit">${I.lock(20)} Open</button></form>
          <div class="section">${card(me, mine)}</div>`
      : isParent
        ? `<div class="section stack tight">${NAMES().map((n) => card(n, ppState.people[n])).join('')}</div>`
        : `<div class="section">${card(me, mine)}${mine ? '' : `<button class="btn" type="button" data-pp-edit="${esc(me)}">Add my passport</button>`}</div>`;
  }
  const copies = T.passportCopies || {};
  const haveCopy = NAMES().filter((n) => copies[n]);
  const missing = NAMES().filter((n) => !copies[n]);
  const copiesHtml = haveCopy.length ? `<div class="section"><p class="section-title">Passport copies</p><div class="stack">
      ${haveCopy.map((n) => `<figure class="card pp-copy"><img data-file="${esc(copies[n])}" data-zoom data-caption="${esc(n)}'s passport" alt="${esc(n)}'s passport photo page"><figcaption><b>${esc(n)}</b> · tap to show full screen</figcaption></figure>`).join('')}
    </div>${missing.length ? `<p class="small-print">Still to add: ${esc(missing.join(', '))}.</p>` : ''}</div>` : '';
  return `<div class="screen">
    ${header('Passports', 'Scrambled before they leave the phone. Only the parent password opens them all.', 'var(--ink)')}
    ${copiesHtml}
    ${body}
    <p class="small-print">Your own passport also stays on your phone, so it works with no internet. Tap a passport number to copy it.</p>
    <div class="end-space"></div>
  </div>`;
}
async function loadPassports() {
  if (!location.hash.startsWith('#/passports')) return;
  const lock = await S.vaultGet('lock');
  const people = {};
  const savedNames = [];
  for (const n of NAMES()) {
    const d = await S.vaultGet(`pp-${n}`);
    if (d && d.box) { savedNames.push(n); if (vaultKey) { try { people[n] = await unlockBox(d.box); } catch { /* wrong key */ } } }
  }
  const changed = JSON.stringify([lock, people, savedNames]) !== JSON.stringify([ppState.lock, ppState.people, ppState.savedNames]);
  ppState = { ...ppState, lock: lock || null, people, savedNames };
  if (changed && location.hash.startsWith('#/passports')) render();
}

/* ---------- coming up: everything in the next 24 hours ---------- */
const clockOf = (s, fallback) => {
  const m = /(\d{1,2}):(\d{2})\s*(am|pm)/i.exec(s || '');
  if (m) { let h = Number(m[1]) % 12; if (m[3].toLowerCase() === 'pm') h += 12; return h * 60 + Number(m[2]); }
  if (/morning/i.test(s || '')) return 9 * 60;
  if (/afternoon/i.test(s || '')) return 14 * 60;
  return fallback;
};
const showClock = (mins) => `${Math.floor(mins / 60) % 12 || 12}:${String(mins % 60).padStart(2, '0')}${mins < 720 ? 'am' : 'pm'}`;
function itemsFor(date) {
  const out = [];
  const add = (mins, icon, title, sub, href) => out.push({ date, mins, icon, title, sub, href });
  const m = morningFor(date);
  if (m) S.timesFor(m).forEach((t) => add(clockOf(t.time, 360), TIME_ICON[t.kind] ? TIME_ICON[t.kind]() : I.clock(36), t.title, t.detail, `#/morning/${date}`));
  T.journeys.filter((j) => j.date === date).forEach((j) => {
    const first = j.steps.map((s) => clockOf(s.time, null)).find((x) => x !== null);
    add(first ?? 9 * 60, I.kindTile(j.kind, 40, true), j.title, j.sub, `#/journey/${j.id}`);
  });
  // When we actually leave: checkOutPlan, or the morning's lobby time if that is earlier than the hotel's check-out time.
  const lobbyT = m ? (S.timesFor(m).find((t) => t.kind === 'lobby') || {}).time : null;
  const leaveT = (h) => h.checkOutPlan || (lobbyT && clockOf(lobbyT, 9999) < clockOf(h.checkOutTime, 660) ? lobbyT : null);
  // Leaving at the lobby time: the lobby row already says check out, so no second row.
  T.hotels.filter((h) => h.checkOut === date && !(!h.checkOutPlan && leaveT(h))).map((h) => ({ ...h, checkOutPlan: leaveT(h) })).forEach((h) => add(clockOf(h.checkOutPlan || h.checkOutTime, 660), I.hotel(36), `Check out of ${h.short}`, h.checkOutPlan ? `We leave at ${h.checkOutPlan} (the hotel's latest is ${h.checkOutTime}). Check under the beds!` : `By ${h.checkOutTime}. Check under the beds!`, `#/hotel/${h.id}`));
  // A journey step can carry the check-in (checkIn: true) or the dinner (dinner: true): then those rows are left out, so a time is never shown twice.
  const jsteps = T.journeys.filter((j) => j.date === date).flatMap((j) => j.steps);
  const stepHas = (k) => jsteps.some((x) => x[k]);
  const stepTix = jsteps.map((x) => x.booking).filter(Boolean);
  T.hotels.filter((h) => h.checkIn === date && !stepHas('checkIn')).forEach((h) => add(clockOf(h.checkInTime, 900), I.hotel(36), `Check in at ${h.short}`, `Check-in ${h.checkInTime}`, `#/hotel/${h.id}`));
  ((T.bags || {}).sends || []).filter((s) => s.date === date && (s.status === 'planned' || s.status === 'booked') && !stepTix.includes(s.ticket)).forEach((s) => add(clockOf(s.readyBy, 540), I.truck(36), 'Big suitcases go to the front desk', s.readyWhere, `#/send/${s.id}`));
  T.places.filter((p) => p.date === date).forEach((p) => add(-1, `<img class="ci-img" src="${p.img}" alt="">`, p.name, p.note, `#/place/${p.id}`));
  if (hotelFor(date) && (T.dinners || {})[hotelFor(date).id] && !stepHas('dinner')) {
    const v = S.votes(date);
    const picks = T.dinners[hotelFor(date).id];
    const count = (id) => Object.values(v).filter((x) => x && x.place === id).length;
    const best = picks.slice().sort((a, b) => count(b.id) - count(a.id))[0];
    add(18 * 60 + 30, '<span class="big-emoji">🍜</span>', 'Dinner', best && count(best.id) ? `${best.name} is winning the vote` : 'Vote for where to eat', `#/dinner/${date}`);
  }
  return out;
}
function comingUp() {
  const now = new Date();
  const t = today();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const tom = iso(new Date(parse(t).getTime() + 86400000));
  const list = [...itemsFor(t).filter((x) => x.mins < 0 || x.mins >= nowMins - 30), ...itemsFor(tom).filter((x) => x.mins < 0 || x.mins <= nowMins)];
  const group = (d, label) => {
    const its = list.filter((x) => x.date === d).sort((a, b) => a.mins - b.mins);
    if (!its.length) return '';
    return `<div class="section"><p class="day-label up-day">${label} · ${fmt(d)}</p>
      <div class="up-list">${its.map((x) => `<a class="up-item" href="${x.href}"><span class="up-time">${x.mins < 0 ? 'All day' : showClock(x.mins)}</span><span class="up-ico">${x.icon}</span><span class="grow"><b>${esc(x.title)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></a>`).join('')}</div></div>`;
  };
  const body = group(t, 'Today') + group(tom, 'Tomorrow');
  return `<div class="screen">
    ${header('Coming up', 'Everything in the next 24 hours. Check it the night before!', 'var(--red)')}
    <div class="section"><div class="stack tight" data-weather="next"><p class="sub">Loading the weather…</p></div></div>
    ${body || '<p class="empty">Nothing planned in the next 24 hours. Enjoy!</p>'}
    <div class="end-space"></div>
  </div>`;
}

/* phone notifications: morning reminders and new messages */
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const standalone = () => window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const pushOn = () => pushSupported() && Notification.permission === 'granted' && S.pushSaved();
function remindCard() {
  if (pushOn()) return `<div class="note note-green">${I.bell(36)}<div><p class="title">Reminders are on</p><p>This phone buzzes 10 minutes before each morning plan time, and when someone sends a message.</p></div></div>`;
  if (!pushSupported()) {
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return `<div class="note note-yellow">${I.bell(36)}<div><p class="title">Reminders</p><p>${apple && !standalone() ? 'To get reminders, open the app from its Home Screen icon, then turn them on here.' : 'This phone or browser can not get reminders from the app.'}</p></div></div>`;
  }
  if (Notification.permission === 'denied') return `<div class="note note-yellow">${I.bell(36)}<div><p class="title">Reminders are blocked</p><p>On iPhone: open Settings, then Notifications, then Japan 2026, and switch on Allow Notifications.</p></div></div>`;
  return `<div class="note note-blue">${I.bell(36)}<div class="grow"><p class="title">Turn on reminders</p><p>Get a buzz 10 minutes before each morning plan time, and when someone sends a message.</p><button type="button" class="btn" data-act="push-on" style="margin-top:10px;min-height:48px;font-size:17px">Turn on reminders</button></div></div>`;
}
const b64u = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4); return Uint8Array.from(atob((s + p).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)); };
async function turnOnPush(btn) {
  btn.disabled = true;
  btn.textContent = 'Turning on…';
  try {
    // Ask first: iPhones only show the question straight after a tap.
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('denied');
    const key = await S.pushKey();
    if (!key) throw new Error('nokey');
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(key) });
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sub.endpoint)))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
    S.savePush(hash, JSON.stringify(sub));
    flash(btn, 'Reminders are on');
  } catch (e) {
    flash(btn, e.message === 'denied' ? 'Notifications were not allowed.' : e.message === 'nokey' ? 'Not ready yet. Steve is still switching reminders on.' : 'Could not turn them on. Try again with internet.');
  }
  render();
}

// Under the Messages tab: the other things the family shares, one tap away.
function familyStrip(on) {
  const items = [['chat', 'Chat', I.chat(26), '#D7F2E6'], ['days', 'Day plans', I.tripMap(26), '#D6F1F8'], ['shout', 'Shout', I.coins(26), '#FFF3C4'], ['diary', 'Photos', I.photoBook(26), '#FFD6E4'], ['dinner', 'Dinner', '<span class="big-emoji" style="font-size:22px">🍜</span>', '#FFE0DB']];
  return `<nav class="seg" aria-label="Family">${items.map(([id, label]) => `<a href="#/${id === 'days' ? 'plans' : id}"${(id === 'days' ? 'plans' : id) === on ? ' aria-current="page"' : ''}>${id === 'days' ? 'Plans' : label}</a>`).join('')}</nav>`;
}

/* ---------- lock screen ---------- */
function lockScreen(error) {
  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  app.innerHTML = `<form class="lock" id="lockform">
    <div class="sun"></div>
    <h1>Japan 2026</h1>
    <p>Our family trip app. Type the family code to open it. You only need to do this once on each phone.</p>
    ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ''}
    <div><label for="code">Family code</label>
    <input id="code" name="code" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" required></div>
    <button class="btn" type="submit">Open the trip</button>
    ${standalone ? '' : `<div class="install"><b>Put it on your Home Screen:</b> in Safari, tap the Share button (the square with an arrow), then <b>Add to Home Screen</b>. Then open it from the new icon and type the code once more.</div>`}
  </form>`;
  document.getElementById('lockform').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button');
    btn.textContent = 'Opening…';
    btn.disabled = true;
    try {
      T = await unlock(document.getElementById('code').value, true);
      start();
    } catch (err) {
      lockScreen(err.message === 'offline' ? 'No internet yet. Connect to wifi the first time you open the app.' : 'That code did not work. Check it and try again.');
    }
  });
}

/* ---------- router ---------- */
const TABS = [
  { id: 'home', label: 'Today', icon: I.tab.today, match: ['home', 'phrases', 'weather', 'parent', 'me', 'settings', 'apps', 'suica', 'passports', 'next', 'money', 'budget'] },
  { id: 'days', label: 'Days', icon: I.tab.days, match: ['days', 'trip', 'taxis', 'journey', 'map', 'bags', 'bagday', 'send', 'hotels', 'hotel', 'places', 'place', 'mornings', 'morning', 'park', 'story'] },
  { id: 'chat', label: 'Messages', icon: I.tab.chat, match: ['chat', 'plans', 'shout', 'shoutadd', 'diary', 'dinner'] },
  { id: 'ideas', label: 'Ideas', icon: I.tab.ideas, match: ['ideas'] },
  { id: 'tickets', label: 'Tickets', icon: I.tab.tickets, match: ['tickets', 'ticket', 'addticket'] }
];
// Where the floating back button goes from each screen.
const BACK = {
  journey: ['#/trip', 'Getting around'], morning: ['#/mornings', 'Mornings'], hotel: ['#/hotels', 'Hotels'], bagday: ['#/bags', 'Bags'], send: ['#/bags', 'Bags'], ticket: ['#/tickets', 'Tickets'], addticket: ['#/tickets', 'Tickets'], shoutadd: ['#/shout', 'Shout'], apps: ['#/settings', 'Settings'], suica: ['#/tickets', 'Tickets'], passports: ['#/settings', 'Settings'], parent: ['#/settings', 'Settings'], me: ['#/settings', 'Settings'], budget: ['#/parent', 'Parent mode'],
  taxis: ['#/trip', 'Getting around'], map: ['#/days', 'Days'], trip: ['#/days', 'Days'], hotels: ['#/days', 'Days'], places: ['#/days', 'Days'], place: ['#/days', 'Days'], bags: ['#/days', 'Days'], shout: ['#/chat', 'Messages'], diary: ['#/chat', 'Messages'], dinner: ['#/chat', 'Messages'], park: ['#/days', 'Days']
};

const mapCtx = () => ({ T, I, esc, fmt, header, hotelFor });
// Disney days already have the Disney Day card, which opens the day plan inside it, so the
// separate "Park day planner" card only shows on other park days (Universal).
const parkEntry = (d) => (disneyDays(T).includes(d) ? '' : parkCard({ T, I, esc }, d));
const daysCtx = () => ({ T, I, esc, fmt, header, hotelFor, journeyCard, placeCard, today, dayStory, disneyTile: (d) => disneyTile({ T, esc, today, date: d }), ideasBlock: (d) => dayIdeas(ideasCtx(), d), parkCard: parkEntry });
const disneyCtx = () => ({ get T() { return T; }, esc, fmt, today, render, isGrownUp, unread });
const parkCtx = () => ({ get T() { return T; }, esc, fmt, today, render });
const tixCtx = () => ({ get T() { return T; }, S, esc, fmt, parse, iso, today, header, render, isGrownUp, shrink, sealBlob, openSealed, zoom, addSaveButton, flash, andList });
const ideasCtx = () => ({ T, I, esc, fmt, header, hotelFor, today, render, zoom });
const budgetCtx = () => ({ T, I, esc, fmt, parse, header, render });

// Screens visited in this session, so Back returns to where you actually came from.
const trail = [];
const LABELS = { home: 'Today', days: 'Days', trip: 'Getting around', chat: 'Messages', plans: 'Plans', shout: 'Shout', diary: 'Photos', dinner: 'Dinner', tickets: 'Tickets', settings: 'Settings', mornings: 'Mornings', morning: 'Morning plan', hotels: 'Hotels', hotel: 'Hotel', bags: 'Bags', places: 'Places', place: 'Place', ideas: 'Ideas', park: 'Park day', disney: 'Disney Day', journey: 'Journey', apps: 'Get ready', suica: 'Suica', parent: 'Parent mode', budget: 'Trip money', map: 'Map', taxis: 'Vans', ticket: 'Ticket', addticket: 'Add tickets', doc: 'Document', passports: 'Passports', weather: 'Weather', money: 'Money', phrases: 'Phrases', story: 'Story' };
function track() {
  const h = location.hash || '#/home';
  if (['#/home', '#/days', '#/chat', '#/ideas', '#/tickets'].includes(h)) trail.length = 0; // a tab starts a fresh trail
  if (trail[trail.length - 2] === h) trail.pop();
  else if (trail[trail.length - 1] !== h) trail.push(h);
  if (trail.length > 30) trail.shift();
}
// Back goes to the last screen of a different kind, so stepping through days or journeys doesn't trap you.
const LABELS_BUDGET = { '': 'Trip money', all: 'Everything', due: 'Still to pay', owes: 'Who owes who', receipts: 'Receipts' };
function backFor(name, arg) {
  if (name === 'budget' && arg) { // inside Trip money, Back goes to the Trip money page you came from, not out to Settings
    const here = `#/budget/${arg}`;
    const up = [...trail.slice(0, -1)].reverse().find((h) => h.startsWith('#/budget') && h !== here && h !== '#/budget/add');
    return up ? [up, LABELS_BUDGET[up.split('/')[2] || ''] || 'Back'] : ['#/budget', 'Trip money'];
  }
  const prev = [...trail.slice(0, -1)].reverse().find((h) => h.split('/')[1] !== name && h.split('/')[1] !== 'addticket'); // a finished add form is never somewhere to go back to
  if (prev) return [prev, LABELS[prev.split('/')[1]] || 'Back'];
  if (name === 'days') return [null];
  return name === 'budget' && arg ? ['#/budget', 'Trip money'] : BACK[name] || ['#/home', 'Today'];
}

/* ---------- background reading: #/story/<id> (trip.json `stories`) ---------- */
const storyOf = (id) => (T.stories || []).find((x) => x.id === id);
function storyPage(id) {
  const st = storyOf(id);
  if (!st) return notFound();
  return `<div class="screen">
    ${st.img ? `<div class="place-hero"><img src="${st.img}" alt=""></div>` : ''}
    <div class="card lift${st.img ? ' overlap' : ''}" style="${st.img ? '' : 'margin-top:16px'}"><p class="eyebrow">Background reading</p><h1>${esc(st.title)}</h1><p class="sub" style="font-size:15px;margin-top:6px">${esc(st.intro)}</p></div>
    ${(st.sections || []).map(([h, ...ps]) => `<div class="section"><div class="card pad story"><p class="section-title" style="margin-top:0">${esc(h)}</p>${ps.map((x) => `<p>${esc(x)}</p>`).join('')}</div></div>`).join('')}
    ${st.note ? `<p class="small-print">${esc(st.note)}</p>` : ''}
    <div class="end-space"></div>
  </div>`;
}

function render() {
  const [, name = 'home', arg] = (location.hash || '#/home').split('/');
  const screens = {
    home, trip, bags, hotels, places, tickets, phrases, weather: weatherScreen, mornings, parent: parentScreen, chat: () => chat(arg), shout, shoutadd: shoutAdd, diary, me: meScreen, dinner: () => dinner(arg), settings, apps: appsScreen, suica: suicaGuide, passports, next: comingUp, money: () => moneyScreen(header), map: () => mapScreen(mapCtx()), days: () => daysScreen(daysCtx(), arg), budget: () => budgetScreen(budgetCtx(), arg),
    plans: () => plansScreen({ ...daysCtx(), familyStrip }, arg), doc: () => docPage(arg),
    disney: () => disneyScreen(disneyCtx(), arg), place: () => placeScreen(ideasCtx(), arg), ideas: () => ideasScreen(ideasCtx(), arg), park: () => parkScreen(parkCtx(), arg),
    taxis: taxisScreen, journey: () => journey(arg), hotel: () => hotelPage(arg), send: () => sendPage(arg), bagday: () => bagDay(arg), ticket: () => ticketPage(arg), addticket: () => addScreen(arg), morning: () => morning(arg), step: () => stepPage(arg), story: () => storyPage(arg)
  };
  if (name === 'park' || name === 'disney') { liveFor(T, (arg || '').split('.')[0] || today(), today()); liveRedraw(redraw); }
  const view = (screens[name] || notFound)();
  const current = TABS.find((t) => t.match.includes(name));
  const [backTo, backLabel] = backFor(name, arg);
  const fab = ['home', 'chat', 'shout', 'diary', 'dinner', 'plans', 'tickets', 'ideas'].includes(name) || !backTo ? '' : `<a class="back-fab" href="${backTo}">${I.back()} ${backLabel}</a>`;
  const full = name === 'disney'; // Disney Day is a little app of its own: no tabs, its own back button
  // On a Disney day, Messages has a button straight back to where we were in Disney Day.
  if (full) { try { sessionStorage.setItem('dd-last', location.hash); } catch { /* private mode */ } }
  let ddBack = '';
  try { const h = sessionStorage.getItem('dd-last') || ''; if (name === 'chat' && h.startsWith(`#/disney/${today()}`)) ddBack = `<a class="back-fab dd-ret" href="${esc(h)}">🏰 Disney Day</a>`; } catch { /* private mode */ }
  document.documentElement.classList.toggle('dd-mode', full);
  app.innerHTML = full ? view : fab + ddBack + view + `<div class="tabbar"><nav aria-label="Main">${TABS.map((t) => `<a href="#/${t.id}"${current === t ? ' aria-current="page"' : ''}>${t.icon}${t.label}${t.id === 'chat' && unread() && name !== 'chat' ? `<b class="tab-dot">${unread()}</b>` : ''}</a>`).join('')}</nav></div>`;
  document.title = name === 'home' ? 'Japan 2026' : `${(app.querySelector('h1') || {}).textContent || 'Japan 2026'} · Japan 2026`;
  hydrate();
  hydrateTix();
  hydrateWeather();
  if (name === 'chat') hydrateThumbs();
  if (name === 'passports') loadPassports();
  if (name === 'settings') checkSender();
  if (name === 'money') wireMoney(app);
  if (name === 'map') wireMap(app, mapCtx());
  if (name === 'days') wireDays(app, daysCtx());
  if (name === 'step') wireStep(app);
  if (name === 'park') { autoUse(T, today()); wirePark(app, parkCtx()); }
  if (name === 'disney') { autoUse(T, today()); wireDisney(app, disneyCtx()); }
  if (name === 'budget') wireBudget(app, budgetCtx());
  if (['ideas', 'place', 'days'].includes(name)) hydrateIdeas(app, ideasCtx());
  if (inConvo() && chatPinned) { toBottom(); requestAnimationFrame(toBottom); }
}

// Keep "Used tickets" open or closed when the screen redraws.
app.addEventListener('toggle', (e) => { if (e.target.classList?.contains('used-tix')) usedOpen = e.target.open; }, true);

// One listener for every button on every screen.
app.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-react],[data-reactopen],[data-filter],[data-big],[data-copy],[data-remove],[data-zoom],[data-act],[data-me],[data-preset],[data-unshout],[data-undiary],[data-full],[data-vote],[data-day],[data-app],[data-pp-edit],[data-planin],[data-unplan],[data-msg],[data-unmsg],[data-mpic],[data-pick],[data-pickset]');
  if (!t) { if (reactMsg) { reactMsg = null; redrawChat(); } return; }
  const act = t.dataset.act;
  if (t.dataset.react) { const [id, emoji] = t.dataset.react.split('|'); reactMsg = null; S.react(id, emoji); redrawChat(); return; }
  if (t.dataset.reactopen) { reactMsg = t.dataset.reactopen; pickedMsg = null; redrawChat(); return; }
  if (t.dataset.me) { S.setMe(t.dataset.me); if (location.hash === '#/me') location.hash = '#/home'; else render(); return; }
  if (t.dataset.pick) { const n = t.dataset.pick; if (picking.has(n)) picking.delete(n); else picking.add(n); render(); return; }
  if (t.dataset.pickset) { picking = new Set(t.dataset.pickset.split('|')); render(); return; }
  if (t.dataset.planin) { S.togglePlanIn(t.dataset.planin); render(); return; }
  if (t.dataset.unmsg) {
    if (!t.dataset.armed) { t.dataset.armed = '1'; t.textContent = 'Tap again to delete'; return; }
    S.removeMessage(t.dataset.unmsg); pickedMsg = null; redrawChat(); return;
  }
  if (t.dataset.mpic) {
    const id = t.dataset.mpic;
    const small = t.querySelector('img');
    const m = S.myMessage(id);
    zoom(small.src || '', false, m ? `${m.from}, ${dayStr(m.at)} ${timeStr(m.at)}` : '');
    const data = await S.fullPicture(id);
    const shown = document.querySelector('.photo-zoom img');
    if (data && shown) {
      try {
        const blob = await openSealed(T, data);
        shown.src = URL.createObjectURL(blob);
        addSaveButton(shown.closest('.photo-zoom'), blob, `${m ? m.from : 'picture'}-${id}.jpg`);
      } catch { /* keep the small one */ }
    }
    return;
  }
  if (t.dataset.msg) {
    // Double-tap: emoji choices. One tap (after a moment, in case a second tap comes): time, seen and delete.
    const id = t.dataset.msg;
    clearTimeout(lastTap.timer);
    if (lastTap.id === id && Date.now() - lastTap.at < 350) {
      lastTap = { id: null, at: 0 };
      reactMsg = id; pickedMsg = null; redrawChat();
      return;
    }
    lastTap = { id, at: Date.now(), timer: setTimeout(() => { reactMsg = null; pickedMsg = pickedMsg === id ? null : id; redrawChat(); }, 300) };
    return;
  }
  if (t.dataset.unplan) {
    if (!t.dataset.armed) { t.dataset.armed = '1'; t.textContent = 'Tap again to remove'; return; }
    S.removePlan(t.dataset.unplan); render(); return;
  }
  if (t.dataset.app) { const [a, n] = t.dataset.app.split('|'); S.toggleApp(a, n); render(); return; }
  if (t.dataset.ppEdit) { ppState.editing = t.dataset.ppEdit; render(); window.scrollTo(0, 0); return; }
  if (act === 'pp-cancel') { ppState.editing = null; render(); return; }
  if (t.dataset.day) { const d = t.dataset.day; if (closedDays.has(d)) closedDays.delete(d); else closedDays.add(d); render(); return; }
  if (act === 'show-past') { past.show = !past.show; render(); return; }
  if (act === 'open-all') { closedDays = new Set(); render(); return; }
  if (act === 'close-all') { closedDays = new Set(T.journeys.map((j) => j.date)); render(); return; }
  if (t.dataset.vote) { const [d, kind, val] = t.dataset.vote.split('|'); S.vote(d, S.me(), kind, val); render(); return; }
  if (t.dataset.preset) {
    const p = t.dataset.preset;
    t.closest('form').querySelectorAll('input[name=among]').forEach((c) => { c.checked = p === 'all' || familyOf(c.value) === p; });
    return;
  }
  if (t.dataset.unshout || t.dataset.undiary) {
    if (!t.dataset.armed) { t.dataset.armed = '1'; t.textContent = 'Tap again to remove'; return; }
    if (t.dataset.unshout) S.removeShout(t.dataset.unshout); else S.removeDiaryPhoto(t.dataset.undiary);
    render();
    return;
  }
  if (t.dataset.full) {
    const img = t.querySelector('img');
    zoom(img.src);
    const big = await S.fullPhoto(t.dataset.full);
    const shown = document.querySelector('.photo-zoom img');
    if (big && shown) shown.src = big;
    return;
  }
  if (act === 'edit-times') { editing = location.hash.split('/')[2]; render(); return; }
  if (act === 'cancel-edit') { editing = null; render(); return; }
  if (act === 'reset-times') { S.resetTimes(editing); editing = null; render(); return; }
  if (act === 'push-on') { turnOnPush(t); return; }
  if (act === 'leave-parent') { S.leaveParent(); render(); return; }
  if (act) return;
  if (t.dataset.filter) { tripFilter = t.dataset.filter; render(); }
  else if (t.dataset.big) showBig(t.dataset.big);
  else if (t.dataset.copy) {
    try { await navigator.clipboard.writeText(t.dataset.copy); flash(t, 'Copied'); } catch { flash(t, 'Press and hold to copy'); }
  } else if (t.dataset.remove) {
    await removePhoto(Number(t.dataset.remove));
    hydrate();
  } else if ('zoom' in t.dataset) zoom(t.src, 'qr' in t.dataset, t.dataset.caption);
});
app.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'pinform') {
    const ok = await S.checkPin(T, f.querySelector('#pin').value);
    if (!ok) { f.querySelector('#pinerr').textContent = 'That PIN did not work. Try again.'; return; }
    S.setParent(f.querySelector('input[name=who]:checked').value);
    render();
  } else if (f.id === 'ppsetup') {
    if (f.p1.value !== f.p2.value) { ppState.error = 'The two passwords are different. Try again.'; render(); return; }
    f.querySelector('button').disabled = true;
    ppState.lock = await makeVault(f.p1.value);
    ppState.error = '';
    render();
  } else if (f.id === 'ppopen') {
    f.querySelector('button').textContent = 'Opening…';
    try { await openVault(f.p.value, ppState.lock); ppState.error = ''; } catch { ppState.error = 'That password did not work.'; }
    render();
    loadPassports();
  } else if (f.id === 'ppform') {
    const who = f.dataset.who;
    const data = Object.fromEntries(PP_FIELDS.map(([k]) => [k, String(new FormData(f).get(k) || '').trim().toUpperCase()]));
    f.querySelector('button[type=submit]').disabled = true;
    await S.vaultPut(`pp-${who}`, { box: await lockFor(ppState.lock.pub, data) });
    if (who === S.me()) { try { localStorage.setItem('myPassport', JSON.stringify(data)); } catch { /* ignore */ } }
    if (vaultKey) ppState.people[who] = data;
    ppState.savedNames = [...new Set([...(ppState.savedNames || []), who])];
    ppState.editing = null;
    render();
  } else if (f.id === 'planform') {
    const fd = new FormData(f);
    const what = String(fd.get('what') || '').trim();
    if (!what) return;
    S.addPlan({ date: f.dataset.date, what, time: String(fd.get('time') || '').trim(), note: String(fd.get('note') || '').trim() });
    render();
  } else if (f.id === 'docform') {
    const d = DOCS.find((x) => x.id === f.dataset.doc);
    const data = Object.fromEntries(d.fields.map(([k]) => [k, String(new FormData(f).get(k) || '').trim()]));
    try { localStorage.setItem(`doc-${d.id}`, JSON.stringify(data)); } catch { /* ignore */ }
    render();
    flash(null, 'Saved');
  } else if (f.id === 'chatform') {
    const text = f.text.value.trim();
    if (!text) return;
    f.text.value = '';
    chatPinned = true;
    reactMsg = null; pickedMsg = null;
    S.sendMessage(text, chatInfo(f.dataset.chat || null));
    redrawChat();
    toBottom();
  } else if (f.id === 'newchatform') {
    if (!picking || !picking.size) return;
    const key = chatKey([S.me(), ...picking]);
    const name = String(new FormData(f).get('gname') || '').trim();
    if (name) chatNames.set(key, name);
    picking = null;
    location.hash = `#/chat/${key}`;
  } else if (f.id === 'shoutform') {
    const fd = new FormData(f);
    const cur = fd.get('cur');
    const amount = Number(String(fd.get('amount')).replace(/[^0-9.]/g, ''));
    const among = fd.getAll('among');
    const err = f.querySelector('#shouterr');
    if (!(amount > 0)) { err.textContent = 'Type how much it cost.'; return; }
    if (!among.length) { err.textContent = 'Tick at least one person it was for.'; return; }
    S.addShout({ what: String(fd.get('what')).trim(), amount: cur === 'JPY' ? Math.round(amount) : Math.round(amount * 100) / 100, cur, by: fd.get('by'), among: among.length === NAMES().length ? [] : among });
    location.hash = '#/shout';
  } else if (f.id === 'timeform') {
    const m = morningFor(f.dataset.date);
    const fd = new FormData(f);
    const times = S.timesFor(m).map((t, i) => ({ ...t, time: to12(fd.get(`time${i}`)), title: String(fd.get(`title${i}`)).trim() || t.title }));
    S.saveTimes(m.date, times);
    editing = null;
    render();
  }
});
app.addEventListener('change', async (e) => {
  if (e.target.dataset.pref) { S.setPushPref(e.target.dataset.pref, e.target.checked); return; }
  const pick = e.target.closest('[data-diary]');
  if (pick && pick.files.length) { const file = pick.files[0]; pick.value = ''; diaryPrompt(file); return; }
  const mp = e.target.closest('[data-msgpic]');
  if (mp && mp.files.length) { const files = [...mp.files].slice(0, 6); mp.value = ''; const f = mp.closest('form'); picturePrompt(files, (f && f.dataset.chat) || null); return; }
  const input = e.target.closest('[data-add]');
  if (!input || !input.files.length) return;
  for (const f of input.files) await addPhoto(input.dataset.add, f.type === 'application/pdf' ? f : await shrink(f));
  input.value = '';
  hydrate();
});
function flash(el, text) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 1600);
}

// Re-draw the screen when the family changes something, unless someone is typing.
const QUIET = ['shoutadd', 'parent', 'passports', 'money', 'map', 'addticket'];
let redrawLater = false;
const typing = () => { const a = document.activeElement; return !!(a && app.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'radio'); };
function redraw() {
  const name = (location.hash || '#/home').split('/')[1] || 'home';
  // In a conversation, new messages show straight away, even while you're typing.
  if (!editing && patchChat()) { redrawLater = false; return; }
  if (editing || QUIET.includes(name) || document.querySelector('.sheet') || typing() || parkBusy()) { redrawLater = true; return; }
  redrawLater = false;
  render();
}
app.addEventListener('focusout', () => { if (redrawLater) setTimeout(redraw, 400); });
// Tapping Send keeps the keyboard up, like iPhone Messages.
['pointerdown', 'mousedown'].forEach((ev) => app.addEventListener(ev, (e) => { if (e.target.closest('.im-send')) e.preventDefault(); }));

async function start() {
  if (!started) {
    S.onChange(redraw);
    initIdeas(ideasCtx);
    initTix(tixCtx());
    await S.start(T);
    track();
    window.addEventListener('hashchange', () => {
      editing = null; track();
      if (inConvo()) { chatPinned = true; pickedMsg = null; reactMsg = null; }
      render();
      if (!inConvo()) window.scrollTo(0, 0);
      S.sync();
    });
    // Tapping a message alert while the app is open: go straight to that chat, no reload.
    if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && typeof e.data.go === 'string' && e.data.go.startsWith('#/')) location.hash = e.data.go; });
    started = true;
  }
  render();
}
let started = false;

/* ---------- iPhone home-screen app: bottom bar stuck mid-screen ----------
   An iPhone bug: after the keyboard closes, or after coming back from another app (like Settings),
   iOS can keep thinking the screen is shorter than it is. Everything pinned to the bottom (the tab bar)
   then floats halfway up the screen until the app is closed. Hiding and showing the page for one frame
   makes iOS measure the screen again; nobody sees it because no frame is drawn in between. */
(function keepBarAtBottom() {
  const vv = window.visualViewport;
  const standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  const tallest = {}; // tallest screen height seen, per screen width (portrait / landscape)
  const note = () => { if (!typing() && (!tallest[innerWidth] || innerHeight > tallest[innerWidth])) tallest[innerWidth] = innerHeight; };
  const zoomed = () => vv && vv.scale > 1.01;
  const wrong = () => {
    if (typing() || zoomed() || document.visibilityState !== 'visible') return false;
    const t = tallest[innerWidth];
    if (standalone && t && innerHeight < t - 4) return true; // page squashed after the keyboard
    return !!(vv && (vv.height < innerHeight - 4 || vv.offsetTop > 2)); // iOS 26: view left shifted
  };
  let last = 0;
  function remeasure() {
    if (!wrong() || Date.now() - last < 1200) return;
    last = Date.now();
    const x = scrollX, y = scrollY, root = document.documentElement;
    root.style.display = 'none';
    void root.offsetHeight; // force iOS to lay the page out with nothing on it
    root.style.display = '';
    void root.offsetHeight;
    window.scrollTo(x, y);
    note();
  }
  const soon = (...waits) => waits.forEach((ms) => setTimeout(remeasure, ms));
  note();
  window.addEventListener('resize', () => { note(); soon(300); });
  if (vv) vv.addEventListener('resize', () => soon(300));
  document.addEventListener('focusout', () => soon(150, 700));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(250, 1000); });
  window.addEventListener('pageshow', () => soon(250));
  window.addEventListener('orientationchange', () => soon(500));
})();

/* ---------- boot ---------- */
(async function boot() {
  const code = savedCode();
  if (!code) return lockScreen();
  try {
    T = await unlock(code, false);
    start();
  } catch (err) {
    if (err.message !== 'offline') forgetCode();
    lockScreen(err.message === 'offline' ? 'No internet yet. Connect to wifi the first time you open the app.' : 'The family code has changed. Type the new one.');
  }
})();

/* ---------- offline + updates ---------- */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw && nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) { updateReady = true; showUpdate(); }
      });
    });
    // An iPhone keeps the app open in the background for days, so check for a new version each
    // time it comes back to the front, not only when it is first opened.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
      // A new version is waiting and the app has just gone to the background: load it now,
      // so it's already up to date next time someone opens it (nobody sees the reload).
      else if (updateReady && !typing()) location.reload();
    });
  }).catch(() => {});
}
let updateReady = false;
let updateNote = '';
function showUpdate() {
  if (document.querySelector('.update-toast')) return;
  // A one-line note of what changed, written with each release (data/whatsnew.txt).
  if (!updateNote) {
    fetch(`data/whatsnew.txt?${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).then((t) => {
      updateNote = t.trim().split('\n')[0].slice(0, 160);
      const old = document.querySelector('.update-toast');
      if (updateNote && old) { old.remove(); showUpdate(); }
    }).catch(() => {});
  }
  const el = document.createElement('div');
  el.className = 'update-toast';
  el.innerHTML = `<span><b>New version of the app</b>${updateNote ? `<small>${esc(updateNote)}</small>` : ''}</span><button type="button">Update now</button>`;
  el.querySelector('button').addEventListener('click', () => location.reload());
  document.body.appendChild(el);
}

// Swipe left or right on a journey to go to the next or previous one.
let swipeStart = null;
app.addEventListener('touchstart', (e) => {
  swipeStart = location.hash.startsWith('#/journey/') && e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null;
}, { passive: true });
app.addEventListener('touchend', (e) => {
  if (!swipeStart) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - swipeStart[0];
  const dy = t.clientY - swipeStart[1];
  swipeStart = null;
  if (Math.abs(dx) < 80 || Math.abs(dx) < Math.abs(dy) * 2) return;
  const link = app.querySelector(`.jnav[data-swipe="${dx < 0 ? 'next' : 'prev'}"]`);
  if (link) { location.hash = link.getAttribute('href'); window.scrollTo(0, 0); }
}, { passive: true });
app.addEventListener('click', (e) => {
  const a = e.target.closest('.back-fab');
  if (a && trail.length > 1 && trail[trail.length - 2] === a.getAttribute('href')) { e.preventDefault(); history.back(); }
});
