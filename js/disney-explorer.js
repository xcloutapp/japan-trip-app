import { dayPlan, markItem, mapWaits, toMin } from './park.js';
import * as S from './shared.js';
import { catalog } from './disney-catalog.js';
import { paths, recommend } from './disney-paths.js';
import { paint } from './disney-art.js';

const priority = { must: 'Must Do', want: 'Really Like', maybe: 'If Time' };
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
    state = { date, scale: 1, tilt: false, tab: plan.items.length ? 'Our list' : 'All rides', level: 0 };
  const s = state;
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
 <div class="dx-top"><div class="dx-bar"><a aria-label="Back" href="#/disney/${date}">‹</a><div><strong>${esc(plan.P.name)}</strong><small></small></div>${button('gps', '◎', 'dx-locate')}</div>
 <div class="dx-tabs"></div><div class="dx-tools"></div></div>
 <div class="dx-foot"><div class="dx-meta"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a><a href="#/disney/${date}.classic">Classic map</a><a href="#/park/${date}">Day plan</a></div><section class="dx-sheet"></section></div>`;
  const $ = (q) => root.querySelector(q);
  const world = $('.dx-world'),
    sheet = $('.dx-sheet'),
    canvas = $('canvas'),
    c = canvas.getContext('2d');
  $('.dx-locate').ariaLabel = 'Find me';
  let here,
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
    for (const el of $('.dx-pins').children) {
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
    next = recommend(ordered, plan.now, stop, walk, !!meta.order);
    selected = rows.find((r) => r.x.id === s.id);
    const target = rows.find((r) => r.x.id === s.target && !r.x.st && !r.closed);
    if (
      target &&
      next &&
      !next.pin &&
      !target.pin &&
      !target.blocked &&
      target.planned &&
      !target.late &&
      recommend([target, ...ordered.filter((r) => r.pin)], plan.now, stop, walk, true) === target
    )
      next = target;
    shown = selected || next;
    if (!s.center) s.center = (fix || shown?.pos.point || gate.point).slice();
    route = shown && !shown.x.st && !shown.closed ? start.line(shown.pos.index) : null;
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
          `<button type="button" data-row="${r.i}" data-act="pin" aria-label="${esc(r.x.t)} · ${r.label}" class="${r.x.st ? 'complete' : priority[r.x.p] ? r.x.p : ''} ${shown === r ? 'focus' : ''}">${r.label}${r.x.booked ? ' ⚑' : ''}</button>`,
      )
      .join('');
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
    const handle = button('level', s.level === 2 ? '⌄' : '⌃', 'dx-handle');
    sheet.innerHTML =
      handle +
      (selected ? button('close', '×', 'dx-close') : '') +
      (isList || !shown ? `<h2>${isList ? 'Shortest waits' : 'Nearby attractions'}</h2>` : card(shown)) +
      (s.level || !shown || isList
        ? `<div class="dx-list"><small>Walk · Wait in minutes · ~ estimate · ? unknown</small>${rowList || (isList ? 'No fresh waits. Try All rides.' : 'No more rides here. Try All rides.')}</div>`
        : '');
    $('.dx-handle').ariaLabel = 'Change panel size';
    draw();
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
 <div class="dx-actions">${x.st ? button('undo', 'Undo ' + esc(x.st)) : (r.closed || r.blocked || (r.until != null && r.until < plan.now) ? '' : button('go', r === next || r.pin || s.target === x.id ? 'Show the way' : 'Go here next', 'primary')) + button('done', '✓ Done') + (s.level === 2 && r.planned ? button('skip', 'Skip') : '')}</div>`;
  }
  function zoom(factor) {
    s.scale = Math.max(0.4, Math.min(6, s.scale * factor));
  }
  root.onclick = (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const a = el.dataset.act;
    if (a === 'pin') {
      const r = rows[+el.dataset.row];
      s.id = r.x.id;
      s.center = r.pos.point.slice();
      s.level = 2;
      sheet.scrollTop = 0;
    } else if (a === 'close') {
      s.id = null;
      s.level = 0;
    } else if (a === 'level') {
      s.level = (s.level + 1) % 3;
      sheet.scrollTop = 0;
    } else if (a === '2D' || a === '3D') s.tilt = a === '3D';
    else if (a === 'plus' || a === 'minus') zoom(a === 'plus' ? 1.35 : 1 / 1.35);
    else if (a === 'gps') {
      s.center = (fix || here.point).slice();
      if (!fix) notice = 'No GPS · approximate start';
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
          const ids = ordered.filter((r) => !r.pin && r.x.id !== x.id).map((r) => r.x.id);
          S.setParkMeta(date, 'order', JSON.stringify([x.id, ...ids]));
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
        else if (a === 'done') S.setParkMeta(date, 'here', x.z);
        s.last = a === 'done' ? x.id : null;
        s.target = null;
        s.center = null;
      }
      s.id = a === 'go' && x.id !== next?.x.id ? x.id : null;
      s.level = 0;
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
  let y;
  sheet.onpointerdown = (e) => {
    y = e.clientY;
  };
  sheet.onpointerup = (e) => {
    if (Math.abs(y - e.clientY) > 45 && !sheet.scrollTop) {
      s.level = Math.min(2, Math.max(0, s.level + Math.sign(y - e.clientY)));
      update();
    }
  };
  update();
  const refresh = setInterval(() => {
    if (root.isConnected && !document.hidden) ctx.render();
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
