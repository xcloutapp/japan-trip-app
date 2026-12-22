import { dayPlan, markItem, mapWaits, toMin, clock, bookItem, readOrder, setNext, setHand } from './park.js';
import { fastPlan, readFp, yen, whenText, TDR_APP } from './disney-fastpass.js';
import * as S from './shared.js';
import { catalog } from './disney-catalog.js';
import { paths, recommend } from './disney-paths.js';
import { paint } from './disney-art.js';
import { toilets } from './disney-toilets.js';

const priority = { must: 'Must Do', want: 'Really Like', maybe: 'If Time' };
const hm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
const realNow = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
let state = {},
  cached;
async function load(park) {
  if (cached?.park === park) return cached;
  const res = await fetch('data/' + park + '.json');
  if (!res.ok) throw Error('Map unavailable');
  const data = await res.json();
  const art = new Image();
  art.src = 'img/park-landmarks.png';
  const forest = new Image();
  forest.src = 'img/park-forest.jpg';
  const surfaces = new Image();
  surfaces.src = 'img/park-surfaces.jpg';
  await Promise.allSettled([art.decode(), forest.decode(), surfaces.decode()]);
  data.surfaces = surfaces;
  data.forest = forest;
  data.art = art;
  data.park = park;
  return (cached = { park, data, net: paths(park, data) });
}
export async function mountExplorer(root, ctx, assets) {
  const { T, esc } = ctx,
    date = root.dataset.date,
    park = T.parks[date].park;
  const plan = dayPlan(T, date, ctx.today());
  const source = await load(park).catch(() => null);
  if (!root.isConnected) return;
  if (!source) {
    root.querySelector('a').textContent = 'Map unavailable · Open classic map';
    return;
  }
  const { net } = source;
  if (state.date !== date)
    state = { date, scale: 1, tilt: false, tab: plan.items.length ? 'Our list' : 'All rides', level: root.dataset.level === 'plan' ? 2 : 0, nope: {} };
  const s = state;
  // Opened from a ride on the Disney Day list: show that ride (its pin, panel and path). Order unchanged.
  const focus = root.dataset.focus;
  if (focus && s.focused !== focus) {
    s.focused = focus;
    s.id = focus;
    s.center = null;
    s.level = 0;
  }
  const waitFor = mapWaits(date, plan.now, plan.preview);
  const list = [...plan.items];
  for (const [id, [t, z]] of Object.entries(catalog[park])) {
    if (list.some((x) => (x.cat || x.id) === id)) continue;
    const c = plan.P.things[id];
    list.push({ id, t, z, k: c?.[2] || 'ride', d: c?.[4] || 10, usual: c?.[3] });
  }
  const rows = list.map((x, i) => {
    const key = x.cat || x.id,
      info = assets.things.find((a) => a.id === key);
    const ll = catalog[park][key]?.[2] || assets.spot(park, x);
    const pos = net.nearest(net.project(ll));
    const slot = plan.rows.find((r) => r.x.id === x.id);
    const queue = waitFor(x);
    const pin =
      x.st === 'done'
        ? '✓'
        : x.st
          ? '–'
          : queue.current
            ? queue.current.m >= 900
              ? '×'
              : String(queue.current.m)
            : x.k === 'show'
              ? '♫'
              : queue.usual != null
                ? '~' + queue.usual
                : '?';
    return {
      x,
      key,
      i,
      info,
      pos,
      planned: i < plan.items.length,
      late: slot?.late,
      blocked: x.after && !plan.items.some((y) => y.id === x.after && y.st === 'done'),
      ...queue,
      label: pin,
    };
  });
  const meta = S.park(date).m || {};
  const ordered = plan.rows.map((slot) => rows.find((r) => r.x.id === slot.x.id));
  const gate = net.nearest(net.project(assets.spot(park, { id: 'gate' })));
  const loos = (toilets[park] || []).map(([area, where, ll], k) => ({ k, area, where, pos: net.nearest(net.project(ll)) }));
  let nearLoos = [];
  const fallback =
    (!plan.preview &&
      meta.here &&
      (
        rows.find((r) => r.x.id === s.last && r.x.z === meta.here && r.x.st === 'done') ||
        rows.find((r) => r.x.z === meta.here && r.x.st === 'done')
      )?.pos) ||
    gate;
  const button = (action, text, cls = '') =>
    `<button type="button" class="${cls}" data-act="${action}">${text}</button>`;
  root.innerHTML = `<div class="dx-world"><canvas></canvas><div class="dx-pins"></div></div>
 <div class="dx-top"><div class="dx-bar"><a aria-label="Back" href="#/disney/${date}">‹</a><div><strong>${esc(plan.P.name)}</strong><small></small></div><a class="dx-chat" href="#/chat" aria-label="Messages">💬 Chat${ctx.unread && ctx.unread() ? `<b>${ctx.unread()}</b>` : ''}</a>${button('gps', '◎', 'dx-locate')}</div>
 <div class="dx-tabs"></div><div class="dx-alert"></div><div class="dx-tools"></div><div class="dx-loos" hidden></div></div>
 <div class="dx-foot"><div class="dx-meta"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a><a href="#/disney/${date}.classic">Classic map</a><a href="#/park/${date}">Day plan</a></div><section class="dx-sheet"></section></div>`;
  const $ = (q) => root.querySelector(q);
  const world = $('.dx-world'),
    sheet = $('.dx-sheet'),
    canvas = $('canvas'),
    c = canvas.getContext('2d');
  $('.dx-locate').ariaLabel = 'Find me';
  const opens = toMin(plan.day.open) || 540;
  const fast = fastPlan(park, plan.items, meta, opens);
  let seq = [],
    idea,
    trail = [],
    here,
    next,
    selected,
    shown,
    route,
    notice = '',
    watch,
    fix,
    accuracy,
    expiry;
  const width = () => root.clientWidth,
    height = () => root.clientHeight;
  const sy = () => s.scale * (s.tilt ? 0.71 : 1);
  const screen = ([x, y]) => [
    width() / 2 + (x - s.center[0]) * s.scale,
    height() * (s.level === 2 ? 0.28 : 0.45) + (y - s.center[1]) * sy(),
  ];
  const clamp = () => {
    s.center = [Math.max(0, Math.min(1200, s.center[0])), Math.max(-150, Math.min(1400, s.center[1]))];
  };
  function draw() {
    clamp();
    const ratio = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(width() * ratio) || canvas.height !== Math.round(height() * ratio)) {
      canvas.width = Math.round(width() * ratio);
      canvas.height = Math.round(height() * ratio);
    }
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.clearRect(0, 0, width(), height());
    if (source.tilt !== s.tilt) {
      source.image = paint(source.data, s.tilt);
      source.tilt = s.tilt;
    }
    c.drawImage(source.image, ...screen([0, -200]), 1200 * s.scale, 1600 * sy());
    for (const line of trail) {
      c.beginPath();
      line.forEach((p) => c.lineTo(...screen(p)));
      c.lineJoin = c.lineCap = 'round';
      c.lineWidth = 6;
      c.strokeStyle = '#ffffffcc';
      c.stroke();
      c.setLineDash([1, 8]);
      c.lineWidth = 3.5;
      c.strokeStyle = '#102140';
      c.stroke();
      c.setLineDash([]);
    }
    if (route) {
      c.beginPath();
      route.forEach((p) => c.lineTo(...screen(p)));
      c.lineJoin = c.lineCap = 'round';
      c.lineWidth = 8;
      c.strokeStyle = 'white';
      c.stroke();
      c.setLineDash([7, 9]);
      c.lineWidth = 4;
      c.strokeStyle = '#175bea';
      c.stroke();
      c.setLineDash([]);
    }
    const [x, y] = screen(fix || here.point);
    function dot(radius, color) {
      c.beginPath();
      c.arc(x, y, radius, 0, 7);
      c.fillStyle = color;
      c.fill();
    }
    if (fix) dot(Math.max(17, accuracy * s.scale), '#2d7ef644');
    dot(11, 'white');
    dot(8, fix ? '#156be6' : '#394867');
    const taken = [];
    const at = {};
    for (const el of $('.dx-pins').children) {
      if (el.dataset.lab) continue;
      if (el.dataset.loo) {
        const l = loos[+el.dataset.loo],
          [px, py] = screen(l.pos.point);
        el.style.transform = `translate(${px - 19}px,${py - 19}px)`;
        continue;
      }
      const r = rows[+el.dataset.row],
        [px, py] = screen(r.pos.point);
      let left = px,
        top = py - 23;
      for (
        let k = 1;
        k <= 60 && taken.some(([u, v]) => Math.abs(u - left) < 46 && Math.abs(v - top) < 45);
        k++
      ) {
        left = px + 48 * Math.ceil(k / 8) * Math.sin((k * Math.PI) / 4);
        top = py - 23 + 46 * Math.ceil(k / 8) * Math.cos((k * Math.PI) / 4);
      }
      if (left !== px || top !== py) {
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(left, top);
        c.lineWidth = 1.5;
        c.strokeStyle = '#243456';
        c.stroke();
      }
      taken.push([left, top]);
      el.style.transform = `translate(${left - 22}px,${top - 22}px)`;
      at[el.dataset.row] = [left, top];
    }
    // Name labels (one tap on a pin) sit just above their pin.
    for (const el of $('.dx-pins').querySelectorAll('[data-lab]')) {
      const p = at[el.dataset.lab];
      el.hidden = !p;
      if (p) el.style.transform = `translate(${p[0]}px,${p[1] - 30}px) translate(-50%,-100%)`;
    }
  }
  function update() {
    here = fix ? net.nearest(fix) : fallback;
    const start = net.from(here.index);
    for (const r of rows) {
      r.m = Math.round(start.dist[r.pos.index] + (fix ? here.distance : 0));
      r.walk = Math.ceil(r.m / 65);
    }
    const walk = (a, b) => (a ? Math.ceil(net.from(a.pos.index).dist[b.pos.index] / 65) : b.walk);
    const stop = toMin(plan.day.leave || plan.day.close) ?? 1320;
    // Next up is the day plan's next stop, so the map and the Day plan always agree.
    const usable = (r) => r && !r.x.st && !r.closed && !r.blocked && !(r.until != null && r.until < plan.now);
    const target = rows.find((r) => r.x.id === s.target && usable(r));
    next = target || ordered.find((r) => usable(r) && !r.late) || ordered.find(usable) || null;
    seq = next ? [next, ...ordered.filter((r) => r !== next && usable(r) && !r.late)] : [];
    // The smart pick (walk + wait + how much we want it) only ever shows as a suggestion.
    idea = null;
    const smart = next && recommend(ordered, plan.now, stop, walk, false);
    const cost = (r) => r.walk + (r.x.xp ? 10 : r.wait);
    if (smart && smart !== next && !smart.pin && !(s.nope[smart.x.id] > Date.now())) {
      if (next.pin && next.at - plan.now > cost(smart) + (smart.x.d || 10) + 15)
        idea = { r: smart, why: `fits in before ${next.x.t} at ${clock(next.at)}. ${smart.walk} min walk, ${smart.x.xp ? 'fast pass' : '~' + smart.wait + ' min wait'}.` };
      else if (smart.current && smart.usual != null && smart.wait <= smart.usual - 15)
        idea = { r: smart, why: `only ${smart.wait} min right now (usually ${smart.usual}). ${smart.walk} min walk from here.` };
      else if (cost(next) - cost(smart) >= 20)
        idea = { r: smart, why: `${cost(next) - cost(smart)} min quicker than ${next.x.t} right now (walk + queue).` };
    }
    selected = rows.find((r) => r.x.id === s.id);
    shown = selected || next;
    // Dotted line along the paths for the stops after next.
    trail = [];
    for (let k = 0; k < Math.min(2, seq.length - 1); k++) trail.push(net.from(seq[k].pos.index).line(seq[k + 1].pos.index));
    if (!s.center) s.center = (fix || shown?.pos.point || gate.point).slice();
    route = shown && !shown.x.st && !shown.closed ? start.line(shown.pos.index) : null;
    try {
      localStorage.setItem('dx-walks', JSON.stringify({ date, at: Date.now(), m: Object.fromEntries(rows.map((r) => [r.x.id, r.walk])) }));
    } catch {}
    // Toilets: the 3 nearest by walking; tapping one leads the path there.
    nearLoos = s.loo
      ? loos
          .map((l) => ({ ...l, walk: Math.max(1, Math.ceil((start.dist[l.pos.index] + (fix ? here.distance : 0)) / 65)) }))
          .sort((a, b) => a.walk - b.walk)
          .slice(0, 3)
      : [];
    const looGo = nearLoos.find((l) => l.k === s.looGo);
    if (looGo) route = start.line(looGo.pos.index);
    if (fix && route && here.distance < 15) route.unshift(fix);
    const active = rows.filter((r) => !r.x.st && !r.closed && r.current?.m !== 999);
    const visible =
      s.tab === 'Our list'
        ? rows.filter((r) => r.planned)
        : s.tab === 'Shortest waits'
          ? active.filter((r) => r.current?.m < 900)
          : [...rows];
    if (shown && !visible.includes(shown) && s.tab !== 'Shortest waits') visible.push(shown);
    visible.sort((a, b) => Number(b === shown) - Number(a === shown) || a.walk - b.walk);
    $('.dx-pins').innerHTML = visible
      .map(
        (r) =>
          `<button type="button" data-row="${r.i}" data-act="pin" aria-label="${esc(r.x.t)} · ${r.label}" class="${r.x.st ? 'complete' : priority[r.x.p] ? r.x.p : ''} ${shown === r ? 'focus' : ''}">${r.label}${r.x.booked ? ' ⚑' : ''}${seq.includes(r) ? `<i class="dx-n${r === next ? ' cur' : r.pin ? ' fp' : ''}">${seq.indexOf(r) + 1}</i>` : ''}</button>`,
      )
      .join('') +
      visible
        .filter((r) => s.labels?.includes(r.x.id))
        .map((r) => `<div class="dx-lab" data-lab="${r.i}"><span>${esc(r.x.t)}</span><button type="button" data-act="labx" data-row="${r.i}" aria-label="Close">×</button></div>`)
        .join('') +
      nearLoos.map((l) => `<button type="button" class="dx-loo${l.k === s.looGo ? ' on' : ''}" data-act="loo" data-loo="${l.k}" aria-label="Toilet, ${l.walk} min walk">🚻</button>`).join('');
    const looCard = $('.dx-loos');
    looCard.hidden = !s.loo;
    looCard.innerHTML = s.loo
      ? `<div class="dx-looh"><b>🚻 Nearest toilets</b>${button('loox', '×', 'dx-loox')}</div>` +
        (nearLoos.length
          ? nearLoos
              .filter((l) => s.looGo == null || l.k === s.looGo)
              .map((l) => `<button type="button" class="${l.k === s.looGo ? 'on' : ''}" data-act="loo" data-loo="${l.k}"><span>${esc(l.area)}: ${esc(l.where)}</span><b>🚶${l.walk}m</b></button>`)
              .join('') + (s.looGo == null ? '<small>Tap one for the path. Spots are approximate: look for the sign.</small>' : `<small>${button('loo', 'Show all 3 again', 'dx-looback').replace('data-act="loo"', `data-act="loo" data-loo="${s.looGo}"`)}</small>`)
          : '<small>No toilet list for this park yet.</small>')
      : '';
    const latest = Math.max(0, ...rows.filter((r) => r.current?.by === 'live feed').map((r) => r.current.at));
    $('.dx-bar small').textContent =
      notice ||
      [
        latest ? 'Live · ' + Math.floor((Date.now() - latest) / 60000) + ' min ago' : '~ estimates',
        fix ? 'GPS' : fallback === gate ? 'From gate' : 'Last area',
      ].join(' · ');
    $('.dx-tabs').innerHTML = ['Our list', 'All rides', 'Shortest waits']
      .map((t) => button(t, t, t === s.tab ? 'on' : ''))
      .join('');
    $('.dx-tools').innerHTML =
      button('looon', '🚻', s.loo ? 'on' : '') +
      button('2D', '2D', s.tilt ? '' : 'on') +
      button('3D', '3D', s.tilt ? 'on' : '') +
      button('minus', '−') +
      button('plus', '+');
    const nearby = (s.tab === 'Shortest waits' ? active.filter((r) => r.current?.m < 900) : active).sort(
      (a, b) =>
        s.tab === 'Shortest waits'
          ? (a.current?.m ?? Infinity) - (b.current?.m ?? Infinity) || a.walk - b.walk
          : a.walk - b.walk,
    );
    const rowList = nearby
      .filter((r) => s.tab !== 'Our list' || r.planned)
      .map(
        (r) =>
          `<button type="button" data-row="${r.i}" data-act="pin"><i class="${priority[r.x.p] ? r.x.p : ''}"></i><span>${esc(r.x.t)}${r === next ? ' · ★' : ''}</span><small>${r.walk} min walk</small><b>${r.label}</b></button>`,
      )
      .join('');
    const isList = !selected && s.tab === 'Shortest waits';
    sheet.dataset.level = s.level;
    const handle = button('level', `<i></i>${s.level === 2 ? 'Swipe down or tap for the map' : ''}`, 'dx-handle');
    const whole = !selected && !isList && s.level === 2;
    // Smallest: one line with the next stop, so most of the screen is map.
    if (s.level === -1 && shown) {
      const r = shown;
      sheet.innerHTML = handle + `<div class="dx-mini"><button type="button" data-act="level0"><b>${seq.includes(r) ? seq.indexOf(r) + 1 : '★'}</b><span>${esc(r.x.t)}<small>${r.walk} min walk · ${waitText(r)}</small></span></button>${!r.x.st && !r.closed ? button('go', 'Go', 'primary') : ''}</div>`;
      $('.dx-handle').ariaLabel = 'Show more';
      $('.dx-alert').innerHTML = alert();
      draw();
      return;
    }
    sheet.innerHTML =
      handle +
      (selected ? button('close', '×', 'dx-close') : '') +
      (whole ? wholeDay() : isList || !shown ? `<h2>${isList ? 'Shortest waits' : 'Nearby attractions'}</h2>` : selected ? card(shown) : upNext(shown)) +
      // Our list with a next stop: just Up next (Steve, 22 Dec); the list stays on All rides / Shortest waits.
      (whole || (s.tab === 'Our list' && shown && !isList) ? '' : s.level || !shown || isList
        ? `<div class="dx-list"><small>Walk · Wait in minutes · ~ estimate · ? unknown</small>${rowList || (isList ? 'No fresh waits. Try All rides.' : 'No more rides here. Try All rides.')}</div>`
        : '');
    $('.dx-handle').ariaLabel = 'Change panel size';
    $('.dx-alert').innerHTML = alert();
    draw();
  }
  // A booked time (fast pass or show) coming up: when to leave.
  function alert() {
    const r = seq.find((a) => a.pin && a.at != null);
    if (!r || selected) return '';
    const leave = r.at - r.walk - (r.x.k === 'show' ? 15 : 5);
    if (leave - plan.now > 45) return '';
    return `<button type="button" data-act="pin" data-row="${r.i}">⏰ <b>${esc(r.x.t)}</b> at ${clock(r.at)}<small>${leave <= plan.now ? 'Head there now' : 'Leave by ' + clock(leave)} · ${r.walk} min walk${r !== next && seq[0] && !seq[0].pin ? `. ${esc(seq[0].x.t)} fits before it.` : ''}</small></button>`;
  }
  const waitText = (r) =>
    r.x.xp ? 'fast pass queue ~10' : r.x.k === 'show' ? 'be there 15 min early' : r.current && r.current.m < 900 ? r.current.m + ' min wait' : r.usual != null ? '~' + r.usual + ' min wait' : 'wait unknown';
  // The fast pass that can be bought now (or first thing).
  function fpStrip() {
    const d = fast.due;
    if (!d || d.buyAt == null || d.buyAt > plan.now + 10) return '';
    return `<div class="dx-fp"><span>🎟 Buy <b>${esc(d.x.t.replace(/^(Anna and Elsa's |Enchanted Tale of )/, ''))}</b> fast pass ${d.buyAt <= opens ? 'at the gate' : 'now'}</span><a class="dx-tdr" href="${TDR_APP}" target="_blank" rel="noopener">📱 Open app</a>${button('fpbuy', 'I bought it', 'fpb')}</div>`.replace('data-act="fpbuy"', `data-act="fpbuy" data-id="${esc(d.x.id)}"`);
  }
  function upNext(r) {
    const { x } = r;
    const start = Math.max(plan.now + r.walk, r.at ?? 0);
    const end = start + (x.xp ? 10 : x.k === 'show' ? 15 : r.wait) + (x.d || 10);
    const just = s.justDone && Date.now() - s.justDone.at < 180000 ? s.justDone : null;
    return `${just ? `<div class="dx-just"><span>✓ ${esc(just.t)} done</span>${button('undojust', 'Undo')}</div>` : ''}${fpForm() || fpStrip()}
 <div class="dx-up"><b class="dx-big">${seq.indexOf(r) + 1}</b><div><div class="dx-kicker">★ Next up · ${seq.indexOf(r) + 1} of ${seq.length} · <span class="${priority[x.p] ? x.p : ''}">${priority[x.p] || 'Unrated'}</span></div><h2>${esc(x.t)}</h2></div></div>
 <div class="dx-facts"><span>🚶 ${r.walk} min</span><span>⏱ ${x.xp ? 'fast pass' : x.k === 'show' ? 'show' : '~' + r.wait + ' min'}</span>${x.at ? `<span class="tk">${x.booked ? '🎟 ' : '⏰ '}${esc(clock(toMin(x.at)))}</span>` : ''}<span>✓ ~${clock(end)}</span></div>
 <div class="dx-actions">${button('go', 'Show the way', 'primary')}${button('done', '✓ Done')}</div>
 ${ideaCard()}
 <div class="dx-then"><small>Then</small><div>${seq.slice(1, 4).map((a) => `<button type="button" data-act="pin" data-row="${a.i}"><b class="${a.pin ? 'fp' : ''}">${seq.indexOf(a) + 1}</b><span>${esc(a.x.t)}</span><small>${a.pin && a.at != null ? clock(a.at) : `🚶${a.walk}m · ${a.x.xp ? '🎟' : a.x.k === 'show' ? '♫' : '~' + a.wait + 'm'}`}</small></button>`).join('')}${button('whole', '📋 Whole day', 'dx-wholechip')}</div></div>`;
  }
  function ideaCard() {
    if (!idea) return '';
    return `<div class="dx-idea"><p>💡 <b>Better idea:</b> ${esc(idea.r.x.t)} is ${esc(idea.why)}</p><div>${button('swap', 'Swap it in', 'y')}${button('nope', 'Keep our plan')}</div></div>`.replace(/data-act="(swap|nope)"/g, `data-act="$1" data-row="${idea.r.i}"`);
  }
  function fpSection() {
    if (!fast.plan.length && !fast.others.length) return '';
    const waitOf = (a) => { const r = rows.find((o) => o.x.id === a.x.id); return r && r.current && r.current.m < 900 ? r.current.m : null; };
    const options = [...fast.others].sort((a, b) => (waitOf(b) ?? -1) - (waitOf(a) ?? -1));
    const people = (T.travellers || []).length || 1;
    const total = fast.plan.reduce((a, r) => a + r.price, 0) * people;
    return `<div class="dx-fps"><h3>🎟 Fast passes</h3><small><b>Our rule today:</b> a ride on our list with a wait over 30 min → think about a fast pass; under 30, we queue.</small><br><small>Buy in the Disney app (one phone can buy for everyone). Pick the earliest return time. The next one usually unlocks once we're at the last one's ride. When we buy one, tap it below and put in the time the app gave us; the day plans around it.</small> <a class="dx-tdr" href="${TDR_APP}" target="_blank" rel="noopener">📱 Open the Disney app</a>
 ${fast.plan.map((r, i) => `<div class="dx-fpc${r.got ? ' got' : ''}"><b class="dx-fpn">${r.got ? '✓' : i + 1}</b><div><p><b>${esc(r.x.t)}</b> <span>${yen(r.price)} each</span></p>${r.got ? `<small>Got it: ${esc(clock(toMin(r.got.a)))}${r.x.win ? ' – ' + esc(clock(toMin(r.x.win))) : ''}. Bought ${esc(clock(toMin(r.got.b)))}.</small>${button('fpundo', 'Change')}` : `<small>${esc(r.why)}</small><small class="when">Buy ${esc(whenText(r, opens))}</small><a class="dx-tdr" href="${TDR_APP}" target="_blank" rel="noopener">📱 Open the Disney app</a>${button('fpbuy', 'I bought it', 'fpb')}`}</div></div>`.replace(/data-act="(fpbuy|fpundo)"/, `data-act="$1" data-id="${esc(r.x.id)}"`)).join('')}
 ${fast.plan.length ? `<small>${fast.plan.length} bought × ${people} people ≈ <b>${yen(total)}</b>.</small>` : ''}
 ${options.length ? `<p class="dx-fpo"><b>We bought one for:</b> ${options.map((r) => button('fpbuy', `${esc(r.x.t.replace(/ \(.*\)/, ''))}${waitOf(r) != null ? ` · ${waitOf(r)} min now` : ''} · ${yen(r.price)}`).replace('data-act="fpbuy"', `data-act="fpbuy" data-id="${esc(r.x.id)}"`)).join('')}</p>` : ''}</div>`;
  }
  function fpForm() {
    const r = fast.plan.find((a) => a.x.id === s.fpForm) || fast.others.find((a) => a.x.id === s.fpForm);
    if (!r) return '';
    const at = r.got ? toMin(r.got.a) : Math.max(plan.now + 30, Math.ceil(realNow() / 5) * 5 + 30);
    return `<div class="dx-fpform"><p>🎟 <b>${esc(r.x.t)}</b>: what time did the app give us?</p><label>From <input type="time" name="fpa" value="${hm(at)}"></label><label>Until <input type="time" name="fpw" value="${hm(r.x.win && r.got ? toMin(r.x.win) : at + 60)}"></label><div>${button('fpsave', 'Save', 'y')}${button('fpcancel', 'Cancel')}${r.got ? button('fpdel', 'Not bought') : ''}</div></div>`;
  }
  function wholeDay() {
    const own = readOrder(meta);
    const handNext = own.next ? plan.items.find((x) => x.id === own.next && !x.st) : null;
    const doneRows = rows.filter((r) => r.planned && r.x.st === 'done');
    const dropped = rows.filter((r) => r.planned && r.x.st && r.x.st !== 'done');
    const total = doneRows.length + seq.length;
    const later = ordered.filter((r) => r && !r.x.st && !seq.includes(r));
    const slot = (r) => plan.rows.find((a) => a.x.id === r.x.id);
    const fpTag = (r) => {
      if (r.x.booked && r.at != null) return `<em>🎟 ${clock(r.at)}${r.x.win ? '–' + esc(clock(toMin(r.x.win))) : ''}</em>`;
      const f = fast.others.find((a) => a.x.id === r.x.id);
      return f && r.current && r.current.m > 30 && r.current.m < 900 ? `<em>🎟 over 30 min: fast pass?</em>` : '';
    };
    const row = (r, n, cls = '') =>
      `<button type="button" class="dx-day ${cls}" data-act="pin" data-row="${r.i}"><b class="${r === next ? 'cur' : r.pin ? 'fp' : r.x.st === 'skip' ? 'skip' : ''}">${r.x.st === 'skip' ? '–' : n}</b><span class="t">${cls === 'past' ? '' : r.pin && r.at != null ? clock(r.at) : `🚶${r.walk}m`}</span><span class="nm">${esc(r.x.t)}${fpTag(r)}<small>${cls === 'past' ? (r.x.st === 'done' ? 'Done' : 'Skipped') : esc(plan.P.zones[r.x.z]?.[0] || '')}</small></span><span class="w">${cls === 'past' ? '' : r.label}</span></button>`;
    return `${fpForm()}${own.hand ? `<p class="dx-own">You've set the order with ▲▼. Fast passes, skips and closed rides still sort themselves. ${button('replan', '🔄 Let the app plan the day')}</p>` : handNext ? `<p class="dx-own">${esc(handNext.t)} was picked by hand to go next. The rest of the day plans itself. ${button('replan', '🔄 Let the app choose next')}</p>` : ''}<h2>Our whole day · ${esc(plan.P.name.replace('Tokyo ', ''))}</h2><small>${doneRows.length} of ${total} done${idea ? '' : ''}</small><div class="dx-bar2"><i style="width:${total ? Math.round((100 * doneRows.length) / total) : 0}%"></i></div>
 ${fpSection()}
 ${doneRows.map((r) => row(r, '✓', 'past')).join('')}
 <div class="dx-nowline">${plan.preview ? 'Plan starts ' + clock(plan.now) : 'Now ' + clock(plan.now)}</div>
 ${(() => {
   const buys = fast.plan.filter((a) => !a.got && a.buyAt != null).map((a) => ({ at: Math.max(a.buyAt, opens, plan.now), a }));
   const items = [...buys, ...seq.map((r, i) => ({ at: slot(r) ? slot(r).start : Infinity, r, i }))].sort((p, q) => p.at - q.at || (p.a ? -1 : 1));
   return items.map(({ at, a, r, i }) => a
     ? `<div class="dx-buy"><b>🎟</b><span class="t">${clock(at)}</span><span class="nm">Buy ${esc(a.x.t)} fast pass<small>Reminder 5 min before</small></span></div>`
     : (r.pin ? row(r, i + 1, r === next ? 'next' : '') : `<div class="dx-dayw${s.moved === r.i ? ' moved' : ''}">${row(r, i + 1, r === next ? 'next' : '')}${button('goto', 'Go', 'dx-go').replace('data-act="goto"', `data-act="goto" data-row="${r.i}" aria-label="Go to ${esc(r.x.t)}"`)}<span class="dx-mv">${button('mvup', '▲', 'up').replace('data-act="mvup"', `data-act="mvup" data-row="${r.i}" aria-label="Move ${esc(r.x.t)} earlier"`)}${button('mvdn', '▼', 'dn').replace('data-act="mvdn"', `data-act="mvdn" data-row="${r.i}" aria-label="Move ${esc(r.x.t)} later"`)}</span></div>`) + (i === 0 ? ideaCard() : '')).join('') || '<p>Nothing left on our list. Try All rides.</p>';
 })()}
 ${later.length ? `<div class="dx-sec">Won't fit today (tap to look)</div>${later.map((r) => row(r, '–', 'late')).join('')}` : ''}
 ${dropped.length ? `<div class="dx-sec">Dropped from the plan</div>${dropped.map((r) => row(r, '–', 'past')).join('')}` : ''}
 ${button('level0', 'Back to the map', 'dx-wholebtn')}`;
  }
  function card(r) {
    const { x, key, info, current } = r;
    const votes = Object.entries(assets.picks)
      .filter(([, v]) => v[key])
      .map(([name, v]) => {
        const choice = assets.choices.find((a) => a[0] === v[key]);
        return choice
          ? `<b style="background:${choice[2]}" title="${esc(choice[1])}">${esc(name.slice(0, 2))}</b>`
          : '';
      })
      .join('');
    const photo = assets.pics[park + '.' + key];
    const standby = current
      ? current.m >= 900
        ? 'Unavailable'
        : current.m + ' min standby'
      : r.usual != null
        ? '~' + r.usual + ' min wait'
        : 'Wait unknown';
    const details =
      s.level === 2
        ? `${photo !== undefined ? `<img src="img/rides/${park}-${key}.jpg" alt=""><small>${esc(photo)}</small>` : ''}
 <p>${esc(info?.what || x.note || plan.P.zones[x.z]?.[0])}</p>
 ${votes ? `<div class="dx-votes">Family votes ${votes}</div>` : ''}`
        : '';
    const fixed = ordered
      .filter((a) => a.pin && !a.closed && a.until >= plan.now)
      .sort((a, b) => a.at - b.at)[0];
    const warning =
      fixed &&
      fixed !== r &&
      plan.now +
        r.walk +
        (x.xp ? 10 : r.wait) +
        (x.d || 10) +
        Math.ceil(net.from(r.pos.index).dist[fixed.pos.index] / 65) +
        (fixed.x.k === 'show' ? 15 : 5) >
        fixed.until;
    const reason = r.blocked
      ? 'Complete the earlier stop in your day plan first'
      : r.until != null && r.until < plan.now
        ? 'Return time has passed'
        : warning
          ? 'May miss ' + fixed.x.t + ' at ' + fixed.x.at
          : r === next && s.level && !x.at
            ? meta.order
              ? 'Following your day plan'
              : r.wait < r.usual
                ? 'Shorter queue than usual'
                : 'Fits your remaining plan'
            : '';
    return `<div class="dx-kicker">${r === next ? '★ Next up' : 'Selected'} · <span class="${priority[x.p] ? x.p : ''}">${priority[x.p] || 'Unrated'}</span></div>
 <h2>${esc(x.t)}</h2>
 <div>~${r.walk} min walk · ${r.m} m · ${standby}</div>
 ${x.at ? `<p class="dx-ticket">${x.booked ? 'Premier Access' : 'Scheduled'} · ${esc(x.at)}${x.win ? ' – ' + esc(x.win) : ''}</p>` : ''}
 ${details}${reason ? `<p>${esc(reason)}</p>` : ''}
 ${r.planned && r.closed && !x.st ? `<p class="dx-own">On our list. It's down right now, so it waits at the end and comes back into the plan when it reopens.</p>` : ''}${!r.planned && !x.st ? `<div class="dx-actions">${button('add', '＋ Add to our list', r.closed ? 'primary' : '')}</div>` : ''}<div class="dx-actions">${x.st ? button('undo', 'Undo ' + esc(x.st)) : (r.closed || r.blocked || (r.until != null && r.until < plan.now) ? '' : button('go', r === next || r.pin || s.target === x.id ? 'Show the way' : 'Go here next', 'primary')) + button('done', '✓ Done') + (s.level === 2 && r.planned ? button('skip', 'Skip') : '')}</div>`;
  }
  function zoom(factor) {
    s.scale = Math.max(0.4, Math.min(6, s.scale * factor));
  }
  let lastTap = {};
  root.onclick = (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const a = el.dataset.act;
    if (a === 'pin' && el.closest('.dx-pins') && !(lastTap.row === el.dataset.row && Date.now() - lastTap.t < 450)) {
      // One tap: just the name. A quick second tap opens the full panel.
      lastTap = { row: el.dataset.row, t: Date.now() };
      const id = rows[+el.dataset.row].x.id;
      s.labels = [...(s.labels || []).filter((x) => x !== id), id];
    } else if (a === 'looon' || a === 'loox') {
      s.loo = a === 'looon' ? !s.loo : false;
      s.looGo = null;
    } else if (a === 'loo') {
      const k = +el.dataset.loo;
      s.looGo = s.looGo === k ? null : k;
      if (s.looGo != null) {
        s.center = loos[k].pos.point.slice();
        s.level = -1;
      }
    } else if (a === 'labx') {
      const id = rows[+el.dataset.row].x.id;
      s.labels = (s.labels || []).filter((x) => x !== id);
    } else if (a === 'pin') {
      lastTap = {};
      const r = rows[+el.dataset.row];
      s.id = r.x.id;
      s.center = r.pos.point.slice();
      s.level = 2;
      sheet.scrollTop = 0;
    } else if (a === 'whole' || a === 'level0') {
      s.level = a === 'whole' ? 2 : 0;
      s.id = null;
      sheet.scrollTop = 0;
    } else if (a === 'replan') {
      S.setParkMeta(date, 'order', '');
      s.target = null;
      ctx.render();
      return;
    } else if (a === 'goto') {
      // Go to this ride now: it becomes next and the path leads there.
      const r = rows[+el.dataset.row];
      s.target = r.x.id;
      if (r.planned && !r.pin) setNext(date, r.x.id);
      s.id = null;
      s.level = -1;
      s.center = null;
      ctx.render();
      return;
    } else if (a === 'mvup' || a === 'mvdn') {
      // Move a ride up or down the day; the new order sticks (a hand order).
      const movable = ordered.filter((o) => o && !o.pin && !o.x.st);
      const i = movable.findIndex((o) => o.i === +el.dataset.row);
      const j = a === 'mvup' ? i - 1 : i + 1;
      if (i >= 0 && j >= 0 && j < movable.length) {
        [movable[i], movable[j]] = [movable[j], movable[i]];
        setHand(date, movable.map((o) => o.x.id));
      }
      s.moved = +el.dataset.row;
      ctx.render();
      return;
    } else if (a === 'nope') {
      s.nope[rows[+el.dataset.row].x.id] = Date.now() + 20 * 60000;
    } else if (a === 'swap') {
      const r = rows[+el.dataset.row];
      s.target = r.x.id;
      setNext(date, r.x.id);
      s.id = null;
      s.level = 0;
      ctx.render();
      return;
    } else if (a === 'undojust') {
      markItem(T, date, s.justDone.id, '');
      s.justDone = null;
      ctx.render();
      return;
    } else if (a === 'fpbuy' || a === 'fpundo') {
      s.fpForm = el.dataset.id;
      if (s.level === 2) sheet.scrollTop = 0; // the times form is at the top of the whole day
    } else if (a === 'fpdel') {
      const fp = readFp(S.park(date).m || {});
      delete fp[s.fpForm];
      bookItem(T, date, s.fpForm, '');
      S.setParkMeta(date, 'fp', JSON.stringify(fp));
      s.fpForm = null;
      ctx.render();
      return;
    } else if (a === 'fpcancel') {
      s.fpForm = null;
    } else if (a === 'fpsave') {
      const from = root.querySelector('[name=fpa]').value,
        until = root.querySelector('[name=fpw]').value;
      if (!/^\d\d:\d\d$/.test(from)) return;
      const fp = readFp(S.park(date).m || {});
      const id = s.fpForm;
      bookItem(T, date, id, from, /^\d\d:\d\d$/.test(until) ? until : '');
      fp[id] = { b: fp[id]?.b || hm(realNow()), a: from };
      S.setParkMeta(date, 'fp', JSON.stringify(fp));
      s.fpForm = null;
      ctx.render();
      return;
    } else if (a === 'close') {
      s.id = null;
      s.level = 0;
    } else if (a === 'level') {
      s.level = s.level === 2 ? -1 : s.level + 1;
      sheet.scrollTop = 0;
    } else if (a === '2D' || a === '3D') s.tilt = a === '3D';
    else if (a === 'plus' || a === 'minus') zoom(a === 'plus' ? 1.35 : 1 / 1.35);
    else if (a === 'gps') {
      s.center = (fix || here.point).slice();
      if (!fix) notice = 'No GPS · approximate start';
    } else if (a === 'add') {
      // Add a ride we didn't pick to today's list, even while it's down. The planner slots it in.
      const { x } = shown;
      S.setParkItem(date, x.id, { t: x.t, z: x.z, d: x.d, k: x.k, p: 'want', cat: x.id });
      notice = x.t + ' added to our list';
      ctx.render();
      return;
    } else if (['go', 'done', 'skip', 'undo'].includes(a)) {
      const { x, planned, pin } = shown;
      if (!planned) {
        S.setParkItem(date, x.id, {
          t: x.t,
          z: x.z,
          d: x.d,
          k: x.k,
          p: 'maybe',
          cat: x.id,
          ...(a === 'done' ? { st: 'done' } : {}),
        });
      }
      if (a === 'go') {
        s.target = x.id;
        if (!pin && shown !== next && !shown.blocked) {
          setNext(date, x.id);
        }
        const line = route || [here.point, shown.pos.point];
        const xs = line.map((p) => p[0]),
          ys = line.map((p) => p[1]);
        const u = Math.min(...xs),
          v = Math.min(...ys),
          l = Math.max(...xs),
          t = Math.max(...ys);
        s.center = [(u + l) / 2, (v + t) / 2];
        s.scale = Math.max(
          0.4,
          Math.min(3, (width() * 0.7) / (Math.abs(l - u) || 1), (height() * 0.4) / (Math.abs(t - v) || 1)),
        );
      } else {
        if (planned) markItem(T, date, x.id, a === 'undo' ? '' : a);
        if (a === 'done' && planned) s.justDone = { id: x.id, t: x.t, at: Date.now() };
        else if (a === 'done') S.setParkMeta(date, 'here', x.z);
        s.last = a === 'done' ? x.id : null;
        s.target = null;
        s.center = null;
      }
      s.id = a === 'go' && x.id !== next?.x.id ? x.id : null;
      s.level = a === 'go' ? -1 : 0; // following the route: keep the map big
      s.tab = 'Our list';
      ctx.render();
      return;
    } else {
      sheet.scrollTop = 0;
      s.tab = a;
      s.level = a === 'Shortest waits' ? 1 : 0;
      s.id = null;
    }
    update();
  };
  const touches = new Map();
  let moved = false;
  const span = () => {
    const [a, b] = touches.values();
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  };
  world.onpointerdown = (e) => {
    if (!touches.size) moved = false;
    touches.set(e.pointerId, e);
  };
  world.onpointermove = (e) => {
    const old = touches.get(e.pointerId);
    if (!old) return;
    const dx = e.clientX - old.clientX,
      dy = e.clientY - old.clientY;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true;
    world.setPointerCapture(e.pointerId);
    const before = touches.size === 2 ? span() : 0;
    touches.set(e.pointerId, e);
    if (before) zoom(span() / before);
    else {
      s.center[0] -= dx / s.scale;
      s.center[1] -= dy / sy();
    }
    draw();
  };
  world.onpointerup = world.onpointercancel = (e) => touches.delete(e.pointerId);
  world.onclick = (e) => {
    if (moved && e.detail) e.stopPropagation();
  };
  world.onwheel = (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.002));
    draw();
  };
  // Swipe the panel up or down. Touch events still arrive while the panel scrolls (iPhone cancels
  // pointer events then), so phones use those; a mouse uses pointer events.
  const swipe = (dy, startTop, onHandle) => {
    if (Math.abs(dy) < 50) return;
    // A swipe on the grab bar always works. In the list, a swipe down first scrolls back to the top.
    if (!onHandle && dy > 0 && startTop > 2) return;
    if (!onHandle && dy < 0 && sheet.scrollTop + sheet.clientHeight < sheet.scrollHeight - 2 && s.level) return;
    const up = dy < 0;
    if (!up && s.id && s.level <= 0) s.id = null;
    s.level = up ? Math.min(2, s.level + 1) : s.level === 2 && !s.id ? 0 : Math.max(-1, s.level - 1);
    sheet.scrollTop = 0;
    update();
  };
  let ty, top0, grab;
  sheet.addEventListener('touchstart', (e) => { ty = e.touches[0].clientY; top0 = sheet.scrollTop; grab = !!e.target.closest('.dx-handle'); }, { passive: true });
  sheet.addEventListener('touchend', (e) => { if (ty != null) swipe(e.changedTouches[0].clientY - ty, top0, grab); ty = null; }, { passive: true });
  let y;
  sheet.onpointerdown = (e) => { if (e.pointerType === 'mouse') { y = e.clientY; top0 = sheet.scrollTop; } };
  sheet.onpointerup = (e) => { if (e.pointerType === 'mouse' && y != null) swipe(e.clientY - y, top0); y = null; };
  update();
  const refresh = setInterval(() => {
    if (root.isConnected && !document.hidden && !s.fpForm) ctx.render();
  }, 60000);
  const resize = new ResizeObserver(draw);
  resize.observe(root);
  function reset() {
    if (!root.isConnected) return;
    fix = null;
    notice = '';
    update();
  }
  watch = navigator.geolocation?.watchPosition(
    ({ coords }) => {
      if (!root.isConnected) return;
      const p = net.project([coords.latitude, coords.longitude]);
      if (coords.accuracy > 80 || net.nearest(p).distance > 65) {
        reset();
        return;
      }
      accuracy = coords.accuracy;
      fix = p;
      notice = '';
      clearTimeout(expiry);
      expiry = setTimeout(reset, 60000);
      update();
    },
    reset,
    { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 },
  );
  const observer = new MutationObserver(() => {
    if (root.isConnected) return;
    observer.disconnect();
    resize.disconnect();
    clearInterval(refresh);
    clearTimeout(expiry);
    if (watch != null) navigator.geolocation.clearWatch(watch);
  });
  observer.observe(root.parentNode, { childList: true });
}
