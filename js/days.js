// Day by day: a tile for every day of the trip. Tap one to see where we are (a wide map with a red
// pulsing circle), a close-up of that day's travel, what is on, and the family's own plans for the day.
// Maps are drawn by the app itself so they work with no internet.
// Outlines: Japan from Global Map Japan (GSI); Asia and Australia from Natural Earth (public domain).
import * as S from './shared.js';

const rad = (d) => (d * Math.PI) / 180;
const PJ = {
  jp: ([lon, lat]) => [(lon - 136) * Math.cos(rad(35)) * 100, -(lat - 35) * 100],
  asia: ([lon, lat]) => [(lon - 135) * Math.cos(rad(20)) * 100, -lat * 100],
  nsw: ([lon, lat]) => [(lon - 151.4) * Math.cos(rad(33.4)) * 100, -(lat + 33.4) * 100]
};
const FILES = { jp: 'img/japan-map.json', asia: 'img/map-asia.json', nsw: 'img/map-nsw.json' };
const rings = {};
async function loadWorld(w) {
  if (rings[w]) return rings[w];
  const j = await (await fetch(FILES[w])).json();
  rings[w] = j.rings.map((r) => r.split(' ').map((p) => PJ[w](p.split(',').map(Number))));
  return rings[w];
}

const MOTION = !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dnum = (iso) => Number(iso.slice(8));
const wday = (iso) => WD[new Date(`${iso}T12:00:00`).getDay()];
const CITY = { osaka: 'Osaka', kyoto: 'Kyoto', hiroshima: 'Hiroshima', fuji: 'Mt Fuji', shinjuku: 'Shinjuku', tokyobay: 'Tokyo Bay', sydney: 'Home' };

// Everything we know about one day, worked out from the trip details.
function dayInfo(T, date, hotelFor) {
  const M = T.map || { places: {}, routes: [], hotels: [] };
  const W = M.world || { places: {}, routes: [] };
  const js = T.journeys.filter((j) => j.date === date);
  const ids = new Set(js.map((j) => j.id));
  const worldIds = new Set(W.routes.filter((r) => ids.has(r[0])).map((r) => r[0]));
  const bagsOf = (id) => (T.journeys.find((j) => j.id === id) || {}).bags;
  const legs = [
    ...W.routes.filter((r) => ids.has(r[0])).map(([id, kind, world, via]) => ({ id, kind, world, via, big: bagsOf(id) === 'big' })),
    ...M.routes.filter((r) => ids.has(r[0]) && !(worldIds.has(r[0]) && r[1] === 'plane')).map(([id, kind, via]) => ({ id, kind, world: 'jp', via, big: bagsOf(id) === 'big' }))
  ];
  const order = js.map((j) => j.id);
  legs.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const d = (T.days || []).find((x) => x.date === date) || {};
  const hotel = hotelFor(date);
  const last = legs[legs.length - 1];
  let here;
  if (hotel && M.places[hotel.id]) here = { world: 'jp', key: hotel.id };
  else if (last) here = { world: last.world, key: last.via[last.via.length - 1] };
  else here = { world: 'nsw', key: 'home' };
  const city = CITY[d.place] || (hotel ? hotel.city : '');
  const places = T.places.filter((p) => p.date === date);
  const title = js.length ? js[0].title : places.length ? places[0].name : `Free day in ${city}`;
  return { date, js, legs, hotel, here, city, places, title };
}

const placeXY = (T, world, key) => {
  const p = world === 'jp' ? (T.map.places[key]) : (T.map.world.places[key] || T.map.places[key]);
  return p ? PJ[world](p) : null;
};
const placeLabel = (T, world, key) => {
  if (world === 'jp') {
    const h = (T.map.hotels || []).find((x) => x[0] === key);
    if (h) return h[2];
    return (T.map.places[key] || [])[2] || '';
  }
  return (T.map.world.places[key] || T.map.places[key] || [])[2] || '';
};

export function daysScreen(ctx, arg) {
  const { T, I, esc, fmt, header, hotelFor, journeyCard, placeCard, today, daySteps } = ctx;
  const all = (T.days || []).map((x) => x.date);
  const t = today();
  const date = all.includes(arg) ? arg : all.includes(t) ? t : all[0];
  const info = dayInfo(T, date, hotelFor);
  const n = all.indexOf(date) + 1;
  const kindOf = (d) => { const j = T.journeys.find((x) => x.date === d); return j ? j.kind : 'walk'; };
  const tiles = all.map((d) => {
    const i = dayInfo(T, d, hotelFor);
    const cnt = S.plans(d).length;
    return `<a class="day-tile${d === date ? ' on' : ''}${d === t ? ' today' : ''}" href="#/days/${d}" aria-current="${d === date ? 'date' : 'false'}">
      <span class="wd">${wday(d)}</span><b>${dnum(d)}</b>${I.kindTile(kindOf(d), 34, true)}<span class="pl">${esc(i.hotel ? i.city : (i.js.some((j) => j.kind === 'plane') ? 'Flying' : 'Home'))}</span>${cnt ? `<i class="plan-dot">${cnt}</i>` : ''}
    </a>`;
  }).join('');

  const tonight = info.hotel
    ? `<a class="card card-link tonight" href="#/hotel/${info.hotel.id}">${I.hotel(40)}<span class="grow"><span class="eyebrow">Tonight</span><span class="title" style="display:block">${esc(info.hotel.short)}</span><span class="sub" style="display:block">${esc(info.hotel.city)}</span></span>${I.chevron()}</a>`
    : `<div class="card pad row">${info.js.some((j) => j.kind === 'plane') ? I.plane(48) : I.hotel(40)}<span class="grow"><span class="eyebrow">Tonight</span><span class="title" style="display:block">${info.js.some((j) => j.kind === 'plane') ? 'On the plane home' : 'Home in our own beds'}</span></span></div>`;

  const bagDays = (T.bags && T.bags.days) || [];
  const bd = [...bagDays].reverse().find((b) => b.date <= date);
  const bagLabel = bd && ({ us: 'Suitcases and backpacks are with us', truck: 'Suitcases go on the truck today', pack: 'Backpacks only today' }[bd.where]);
  const bagIcon = bd && bd.where === 'us' ? `${I.suitcase(26)}${I.backpack(26)}` : bd && bd.where === 'truck' ? I.truck(30) : I.backpack(26);
  const morning = (T.mornings || []).find((m) => m.date === date);

  const worlds = [...new Set(info.legs.map((l) => l.world))];
  const closeTitle = { jp: 'Close up', asia: 'The flights', nsw: 'The drive' };
  const closeUps = (worlds.length ? worlds : ['jp']).map((w) => `<div class="dmap close" data-close="${w}"><p class="dmap-label">${closeTitle[w]}</p></div>`).join('');

  return `<div class="screen days-screen">
    ${header('Days', 'Tap a day to see where we are and what is on', 'var(--teal)')}
    <div class="day-tiles" role="list">${tiles}</div>
    <div class="section" style="padding-top:4px">
      <p class="eyebrow">Day ${n} of ${all.length} · ${esc(fmt(date))}</p>
      <h2 class="day-title">${esc(info.title)}</h2>
    </div>
    ${info.js.length ? '' : `<div class="section"><div class="note note-blue" style="margin:0"><div><p class="title">Nothing booked today</p><p>A free day in ${esc(info.city)}. Add your ideas below.</p></div></div></div>`}
    ${ctx.disneyTile ? ctx.disneyTile(date) : ''}
    ${ctx.parkCard ? ctx.parkCard(date) : ''}
    ${daySteps(date)}
    <div class="section"><div class="stack tight">
      ${morning ? `<a class="card card-link pad row" href="#/morning/${date}">${I.clock(34)}<span class="grow"><span class="title" style="display:block;font-size:16px">Morning plan</span><span class="sub" style="display:block">${esc(morning.headline || 'Times for bags, breakfast and downstairs')}</span></span>${I.chevron()}</a>` : ''}
      ${bd ? `<a class="card card-link pad row" href="#/bagday/${bd.id}"><span class="bag-ic">${bagIcon}</span><span class="grow"><span class="title" style="display:block;font-size:16px">${esc(bagLabel || 'Bags')}</span><span class="sub" style="display:block">${esc(bd.text)}</span></span>${I.chevron()}</a>` : ''}
    </div></div>
    ${info.places.length ? `<div class="section"><p class="section-title">Big things today</p><div class="stack">${info.places.map(placeCard).join('')}</div></div>` : ''}
    <div class="section">${tonight}</div>
    ${ctx.ideasBlock ? ctx.ideasBlock(date) : ''}
    ${plansBlock(ctx, date)}
    <div class="section"><p class="section-title">Maps</p>
      <div class="dmap wide${info.here.world === 'jp' && info.legs.every((l) => l.world === 'jp') ? '' : ' tall'}" data-wide><p class="dmap-label">${info.here.world === 'jp' && info.legs.every((l) => l.world === 'jp') ? 'Where in Japan' : 'Where in the world'}</p></div>
      ${closeUps}
      <div class="dmap-key"><span><i class="here-dot"></i>Where we are</span><span><i class="k-thick"></i>With suitcases</span><span><i class="k-dash"></i>Backpacks only</span></div>
      <a class="small-link" href="#/map">Open the zoomable trip map ${I.chevron(14)}</a>
    </div>
    <div class="section"><p class="section-title">The whole trip</p><div class="list">
      <a class="lrow" href="#/trip"><span class="lthumb doc-ic">${I.bulletTrain(30)}</span><span class="grow"><b>Getting around</b><small>Every train, van, bus and flight</small></span>${I.chevron(16)}</a>
      <a class="lrow" href="#/hotels"><span class="lthumb doc-ic">${I.hotel(28)}</span><span class="grow"><b>Hotels</b><small>Where we sleep each night</small></span>${I.chevron(16)}</a>
      <a class="lrow" href="#/places"><span class="lthumb doc-ic">${I.tripMap(28)}</span><span class="grow"><b>Places</b><small>The big things we're seeing</small></span>${I.chevron(16)}</a>
      <a class="lrow" href="#/bags"><span class="lthumb doc-ic">${I.suitcase(24)}</span><span class="grow"><b>Our bags</b><small>Where the suitcases are each day</small></span>${I.chevron(16)}</a>
    </div></div>
    <p class="small-print">Map outlines: Global Map Japan (GSI) and Natural Earth.</p>
    <div class="end-space"></div>
  </div>`;
}

function plansBlock({ esc, I }, date) {
  const me = S.me();
  const list = S.plans(date);
  const rows = list.map((p) => {
    const ins = Object.entries(p.in || {}).filter(([, v]) => v).map(([k]) => k);
    const mine = me && ins.includes(me);
    const link = /^https?:\/\//.test(p.note || '') ? `<a href="${esc(p.note)}" target="_blank" rel="noopener">Open link ${I.external(14)}</a>` : (p.note ? esc(p.note) : '');
    return `<div class="card plan">
      <div class="plan-top">${p.time ? `<span class="plan-time">${esc(p.time)}</span>` : ''}<p class="title grow">${esc(p.what)}</p></div>
      ${link ? `<p class="sub">${link}</p>` : ''}
      <p class="plan-by">Added by ${esc(p.by)}${ins.length ? ` · In: ${ins.map(esc).join(', ')}` : ''}</p>
      <div class="plan-btns">
        ${me ? `<button type="button" class="chip${mine ? ' on' : ''}" data-planin="${p.id}" aria-pressed="${!!mine}">${mine ? '✓ I\'m in' : 'I\'m in'}</button>` : ''}
        ${me && (p.by === me || S.parent()) ? `<button type="button" class="chip quiet" data-unplan="${p.id}">Remove</button>` : ''}
      </div>
    </div>`;
  }).join('');
  const form = me
    ? `<form id="planform" class="card pad plan-form" data-date="${date}">
        <label>What's the idea?<input class="text-input" name="what" required maxlength="120" placeholder="e.g. Ramen at Ichiran, Dotonbori" autocomplete="off"></label>
        <div class="plan-row">
          <label>When (if known)<input class="text-input" name="time" maxlength="20" placeholder="e.g. 6:30pm" autocomplete="off"></label>
        </div>
        <label>Note or link (optional)<input class="text-input" name="note" maxlength="300" placeholder="Paste a website or add a note" autocomplete="off"></label>
        <button class="btn ink" type="submit">Add to this day</button>
      </form>`
    : `<a class="card card-link pad" href="#/me"><span class="grow"><span class="title" style="display:block">Who are you?</span><span class="sub" style="display:block">Pick your name to add plans.</span></span>${I.chevron()}</a>`;
  return `<div class="section">
    <p class="section-title">Our plans for this day</p>
    <p class="sub" style="margin:-4px 0 10px">Anyone can add an idea. It shows on everyone's phone. Tap "I'm in" to join.</p>
    <div class="stack">${rows || '<p class="empty">No plans yet. Add the first one.</p>'}${form}</div>
  </div>`;
}

// Messages > Plans: the family's ideas for each day, without leaving Messages.
export function plansScreen(ctx, arg) {
  const { T, esc, header, today, familyStrip } = ctx;
  const all = (T.days || []).map((x) => x.date);
  const t = today();
  const date = all.includes(arg) ? arg : all.includes(t) ? t : all[0];
  return `<div class="screen">
    ${header('Plans', 'Ideas for each day. Everyone sees them.', 'var(--ink)')}
    ${familyStrip('plans')}
    <div class="night-row">${all.map((d) => `<a href="#/plans/${d}" class="night${d === date ? ' on' : ''}">${wday(d)}<b>${dnum(d)}</b>${S.plans(d).length ? `<i class="plan-dot">${S.plans(d).length}</i>` : ''}</a>`).join('')}</div>
    ${plansBlock(ctx, date).replace('Our plans for this day', esc(`Plans for ${wday(date)} ${dnum(date)} Dec`))}
    <div class="end-space"></div>
  </div>`;
}

/* ---------- drawing ---------- */
function fitter(pts, W, H, pad, minSpan) {
  const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const cx = (x0 + x1) / 2; const cy = (y0 + y1) / 2;
  const sw = Math.max(x1 - x0, minSpan); const sh = Math.max(y1 - y0, minSpan * 0.6);
  const s = Math.min((W - pad * 2) / sw, (H - pad * 2) / sh);
  return { tf: ([x, y]) => [(x - cx) * s + W / 2, (y - cy) * s + H / 2], box: [cx - W / 2 / s, cy - H / 2 / s, cx + W / 2 / s, cy + H / 2 / s] };
}
const f1 = (n) => n.toFixed(1);
function landPath(w, tf, box) {
  return (rings[w] || []).filter((r) => r.some(([x, y]) => x > box[0] && x < box[2] && y > box[1] && y < box[3]))
    .map((r) => `M${r.map((p) => { const q = tf(p); return `${f1(q[0])},${f1(q[1])}`; }).join('L')}Z`).join('');
}
function routeSvg(color, kind, pts, big, wd) {
  if (kind === 'plane') {
    return pts.slice(1).map((b, i) => {
      const a = pts[i]; const dx = b[0] - a[0]; const dy = b[1] - a[1];
      const c = [(a[0] + b[0]) / 2 - dy * 0.18, (a[1] + b[1]) / 2 + dx * 0.18];
      return `<path d="M${f1(a[0])},${f1(a[1])} Q${f1(c[0])},${f1(c[1])} ${f1(b[0])},${f1(b[1])}" fill="none" stroke="${color}" stroke-width="${wd * 1.3}" stroke-linecap="round" stroke-dasharray="${wd * 2.4} ${wd * 1.6}"/>`;
    }).join('');
  }
  const p = pts.map((q) => `${f1(q[0])},${f1(q[1])}`).join(' ');
  return big
    ? `<polyline points="${p}" fill="none" stroke="#FFFFFF" stroke-width="${wd * 1.9 + 3}" stroke-linejoin="round" stroke-linecap="round"/><polyline points="${p}" fill="none" stroke="${color}" stroke-width="${wd * 1.9}" stroke-linejoin="round" stroke-linecap="round"/>`
    : `<polyline points="${p}" fill="none" stroke="${color}" stroke-width="${wd}" stroke-dasharray="${wd * 2} ${wd * 1.4}" stroke-linejoin="round" stroke-linecap="round"/>`;
}
const hereSvg = ([x, y]) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="16" fill="none" stroke="#E8473C" stroke-width="4">${MOTION ? '<animate attributeName="r" values="12;26;12" dur="1.8s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;.25;1" dur="1.8s" repeatCount="indefinite"/>' : ''}</circle><circle cx="${f1(x)}" cy="${f1(y)}" r="8" fill="#E8473C" stroke="#FFFFFF" stroke-width="2.5"/>`;
const dotSvg = ([x, y], label, W, esc) => {
  const right = x < W / 2;
  return `<circle cx="${f1(x)}" cy="${f1(y)}" r="5.5" fill="#FFFFFF" stroke="#14213D" stroke-width="2.5"/>${label ? `<text x="${f1(x + (right ? 10 : -10))}" y="${f1(y + 4)}" text-anchor="${right ? 'start' : 'end'}" class="map-lab">${esc(label)}</text>` : ''}`;
};

export async function wireDays(root, ctx) {
  const { T, I, esc, hotelFor } = ctx;
  const box = root.querySelector('[data-wide]');
  if (!box) return;
  const date = (location.hash.split('/')[2]) || '';
  const all = (T.days || []).map((x) => x.date);
  const t = ctx.today();
  const info = dayInfo(T, all.includes(date) ? date : all.includes(t) ? t : all[0], hotelFor);
  root.querySelector('.day-tile.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  const need = new Set(['jp', ...info.legs.map((l) => l.world), info.here.world === 'jp' ? 'jp' : 'asia']);
  await Promise.all([...need].map((w) => loadWorld(w).catch(() => null)));
  const color = (k) => (I.KIND[k] || I.KIND.walk).color;
  const sea = (W, H) => `<rect width="${W}" height="${H}" class="map-sea"/>`;

  // Wide map: all of Japan with a red box around today, or Sydney to Japan on flying and driving days.
  {
    const W = box.clientWidth; const H = box.clientHeight;
    const abroad = info.legs.some((l) => l.world !== 'jp') || info.here.world !== 'jp';
    const w = abroad ? 'asia' : 'jp';
    const ext = abroad ? [[108, -39], [150, 44]] : [[130.7, 31.3], [141.2, 37.8]];
    const { tf, box: bb } = fitter(ext.map(PJ[w]), W, H, 8, 0);
    let body = '';
    if (abroad) {
      body += info.legs.filter((l) => l.world === 'asia').map((l) => routeSvg(color(l.kind), 'plane', l.via.map((k) => tf(placeXY(T, 'asia', k))), true, 2.2)).join('');
      body += [['syd', 'Sydney'], ['hkg', 'Hong Kong']].map(([k, lab]) => dotSvg(tf(placeXY(T, 'asia', k)), lab, W, esc)).join('');
      const hk = info.here.world === 'jp' ? PJ.asia(T.map.places[info.here.key]) : info.here.world === 'nsw' ? PJ.asia(T.map.world.places.syd) : placeXY(T, 'asia', info.here.key);
      body += hk ? hereSvg(tf(hk)) : '';
    } else {
      // all hotels faint, today's travel strong
      body += (T.map.hotels || []).map(([k]) => { const [x, y] = tf(placeXY(T, 'jp', k)); return `<circle cx="${f1(x)}" cy="${f1(y)}" r="4" fill="#14213D" opacity=".35"/>`; }).join('');
      body += info.legs.map((l) => routeSvg(color(l.kind), l.kind, l.via.map((k) => tf(placeXY(T, 'jp', k))), true, 1.6)).join('');
      const pts = [...info.legs.flatMap((l) => l.via), info.here.key].map((k) => T.map.places[k]).filter(Boolean);
      const lons = pts.map((p) => p[0]); const lats = pts.map((p) => p[1]);
      const px = Math.max((Math.max(...lons) - Math.min(...lons)) * 0.15, 0.25); const py = Math.max((Math.max(...lats) - Math.min(...lats)) * 0.15, 0.2);
      const a = tf(PJ.jp([Math.min(...lons) - px, Math.max(...lats) + py])); const c = tf(PJ.jp([Math.max(...lons) + px, Math.min(...lats) - py]));
      body += `<rect x="${f1(a[0])}" y="${f1(a[1])}" width="${f1(c[0] - a[0])}" height="${f1(c[1] - a[1])}" rx="4" fill="rgba(232,71,60,.12)" stroke="#E8473C" stroke-width="2.5"/>`;
      body += hereSvg(tf(placeXY(T, 'jp', info.here.key)));
      const hx = tf(placeXY(T, 'jp', info.here.key));
      [[[139.69, 35.69], 'Tokyo'], [[135.5, 34.69], 'Osaka']].forEach(([ll, lab]) => {
        const q = tf(PJ.jp(ll));
        if (Math.hypot(q[0] - hx[0], q[1] - hx[1]) > 60) body += `<text x="${f1(q[0])}" y="${f1(q[1] + 4)}" text-anchor="middle" class="map-lab">${lab}</text>`;
      });
    }
    box.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Where we are">${sea(W, H)}<path d="${landPath(w, tf, bb)}" class="map-land"/>${body}</svg>`);
  }

  // Close-up maps: one for each part of the world we travel in today.
  root.querySelectorAll('[data-close]').forEach((el) => {
    const w = el.dataset.close;
    const W = el.clientWidth; const H = el.clientHeight;
    const legs = info.legs.filter((l) => l.world === w);
    let keys = legs.flatMap((l) => l.via);
    if (!keys.length) keys = [info.here.key];
    const pts = keys.map((k) => placeXY(T, w, k)).filter(Boolean);
    const short = legs.length && legs.every((l) => l.kind !== 'bullet' && l.kind !== 'plane') && w === 'jp';
    const { tf, box: bb } = fitter(pts, W, H, w === 'jp' ? 34 : 44, legs.length ? (short ? 18 : 0) : 30);
    let body = legs.map((l) => routeSvg(color(l.kind), l.kind, l.via.map((k) => tf(placeXY(T, w, k))), l.big, 4)).join('');
    const marks = new Map();
    legs.forEach((l) => { marks.set(l.via[0], 1); marks.set(l.via[l.via.length - 1], 1); });
    if (!legs.length) marks.set(info.here.key, 1);
    if (w === 'jp') (T.map.hotels || []).forEach(([k]) => { const [x, y] = tf(placeXY(T, 'jp', k)); if (x > 0 && x < W && y > 0 && y < H && !marks.has(k)) body += `<circle cx="${f1(x)}" cy="${f1(y)}" r="4" fill="#14213D" opacity=".35"/>`; });
    const placed = [];
    const hit = (x, y, right, len) => { const x0 = right ? x + 10 : x - 10 - len * 7; return x0 < 4 || x0 + len * 7 > W - 4 || placed.some((b) => x0 < b[2] && x0 + len * 7 > b[0] && Math.abs(y - b[1]) < 16); };
    const endKey = legs.length ? legs[legs.length - 1].via[legs[legs.length - 1].via.length - 1] : info.here.key;
    const order = [endKey, ...(legs.length ? [legs[0].via[0]] : []), ...marks.keys()].filter((k, i, a) => marks.has(k) && a.indexOf(k) === i);
    order.forEach((k) => {
      const [x, y] = tf(placeXY(T, w, k));
      const lab = placeLabel(T, w, k);
      let right = x < W / 2;
      if (lab && hit(x, y, right, lab.length)) right = !right;
      const show = lab && !hit(x, y, right, lab.length);
      if (show) { const x0 = right ? x + 10 : x - 10 - lab.length * 7; placed.push([x0, y, x0 + lab.length * 7]); }
      body += `<circle cx="${f1(x)}" cy="${f1(y)}" r="5.5" fill="#FFFFFF" stroke="#14213D" stroke-width="2.5"/>${show ? `<text x="${f1(x + (right ? 10 : -10))}" y="${f1(y + 4)}" text-anchor="${right ? 'start' : 'end'}" class="map-lab">${esc(lab)}</text>` : ''}`;
    });
    if (w === info.here.world) body += hereSvg(tf(placeXY(T, info.here.world, info.here.key)));
    el.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(el.textContent.trim())}">${sea(W, H)}<path d="${landPath(w, tf, bb)}" class="map-land"/>${body}</svg>`);
  });
}
