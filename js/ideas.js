// Ideas: tap a big thing to open its page, explore it on the web, then save what you like.
// Websites open in the iPhone's pop-up browser on top of the app (a real browser inside the app is
// not possible: Google, Maps, TripAdvisor and most big sites refuse to be shown inside another site).
// Links use target="_blank" so the app keeps its place underneath. When you come back from exploring,
// a "Save it?" sheet pops up with notes, tags and a day. Saved ideas are shared with the whole family.
import * as S from './shared.js';
import { sealBlob, openSealed } from './lock.js';
import { shrink } from './store.js';
import { past, shownDays, pastButton } from './days.js';

export const TAGS = [['must', '⭐ Must do'], ['food', '🍜 Food'], ['shop', '🛍️ Shopping'], ['kids', '🎢 Fun'], ['night', '🌙 Night'], ['free', '🆓 Free'], ['maybe', '🤔 Maybe']];
const tagLabel = (k) => (TAGS.find((t) => t[0] === k) || [k, k])[1];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const wday = (iso) => WD[new Date(`${iso}T12:00:00`).getDay()];
const dnum = (iso) => Number(iso.slice(8));
const dayShort = (iso) => (iso ? `${wday(iso)} ${dnum(iso)} Dec` : 'Any day');
const enc = encodeURIComponent;
const isUrl = (s) => /^https?:\/\/\S+$/i.test(s || '');
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

// Where to look things up. Each one opens in the pop-up browser.
export const SEARCHES = [
  ['google', 'Google', '🔎', (q) => `https://www.google.com/search?q=${enc(q)}`],
  ['pics', 'Pictures', '🖼️', (q) => `https://www.google.com/search?tbm=isch&q=${enc(q)}`],
  ['map', 'Map', '🗺️', (q) => `https://www.google.com/maps/search/?api=1&query=${enc(q)}`],
  ['tips', 'Reviews', '💬', (q) => `https://www.google.com/search?q=${enc(`${q} tripadvisor`)}`],
  ['video', 'Videos', '▶️', (q) => `https://www.youtube.com/results?search_query=${enc(q)}`],
  ['guide', 'Japan Guide', '📖', (q) => `https://www.google.com/search?q=${enc(`${q} site:japan-guide.com`)}`]
];
const exploreLink = (q, [id, label, emoji, url], ctxDate, place) => `<a class="explore-btn" href="${url(q)}" target="_blank" rel="noopener" data-explore="${id}" data-q="${escAttr(q)}" data-date="${ctxDate || ''}" data-place="${place || ''}"><span class="ex-emoji">${emoji}</span>${label}</a>`;
const escAttr = (s) => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

let tagFilter = '';
let sheetOpen = false;
const picCache = new Map();

/* ---------- a place's own page: #/place/<id> ---------- */
export function placeScreen(ctx, id) {
  const { T, I, esc, fmt } = ctx;
  const p = T.places.find((x) => x.id === id);
  if (!p) return `<div class="screen"><p class="empty">That place is not in the trip any more.</p></div>`;
  const saved = S.ideas().filter((x) => x.place === p.id);
  const q = p.name;
  return `<div class="screen place-screen">
    <div class="place-hero"><img src="${p.img}" alt="${esc(p.name)}"></div>
    <div class="section" style="padding-top:14px">
      <a class="eyebrow day-chip" href="#/days/${p.date}">${esc(fmt(p.date))} ${I.chevron(12)}</a>
      <h1 class="place-title">${esc(p.name)}</h1>
      <p class="sub" style="font-size:16px">${esc(p.note)}</p>
    </div>
    <div class="section">
      <p class="section-title">Explore</p>
      <p class="sub" style="margin:-4px 0 10px">Opens on top of the app. Tap <b>Done</b> to come back, and you can save what you found.</p>
      <div class="explore-grid">${SEARCHES.map((s) => exploreLink(q, s, p.date, p.id)).join('')}</div>
      <a class="explore-wide" href="https://www.google.com/search?q=${enc(`${q} opening hours tickets`)}" target="_blank" rel="noopener" data-explore="hours" data-q="${escAttr(q)}" data-date="${p.date}" data-place="${p.id}">🕘 Opening times and tickets ${I.external(14)}</a>
    </div>
    <div class="section">
      <p class="section-title">Saved for ${esc(p.name.split(',')[0])}</p>
      <div class="stack">${saved.length ? saved.map((x) => ideaCard(ctx, x)).join('') : '<p class="empty" style="padding:14px">Nothing saved yet. Explore, then save the good bits.</p>'}</div>
      <button class="btn ink" type="button" data-newidea data-date="${p.date}" data-place="${p.id}" data-title="">+ Save an idea for here</button>
    </div>
    <div class="end-space"></div>
  </div>`;
}

/* ---------- the Ideas tab: #/ideas or #/ideas/<date> ---------- */
export function ideasScreen(ctx, arg) {
  const { T, I, esc, header, today } = ctx;
  const all = (T.days || []).map((x) => x.date);
  const date = all.includes(arg) ? arg : '';
  const t = today();
  const searchDate = date || (all.includes(t) ? t : '');
  const city = cityFor(ctx, searchDate);
  let list = S.ideas();
  if (date) list = list.filter((x) => x.date === date || !x.date);
  else if (!past.show && t <= all[all.length - 1]) list = list.filter((x) => !x.date || x.date >= t);
  if (tagFilter) list = list.filter((x) => (x.tags || []).includes(tagFilter));
  const count = (d) => S.ideas().filter((x) => x.date === d).length;
  return `<div class="screen ideas-screen">
    ${header('Ideas', 'Look things up, save what you like. Everyone sees them.', 'var(--ink)')}
    <form class="section explore-search" id="exploreform" data-date="${searchDate}">
      <label class="section-title" for="exq">Search the web</label>
      <div class="search-row"><input id="exq" name="q" class="text-input" placeholder="${escAttr(city ? `e.g. best ramen in ${city}` : 'e.g. best ramen in Osaka')}" autocomplete="off" enterkeyhint="search"><button class="btn search-go" type="submit" aria-label="Search">🔎</button></div>
      ${city ? `<div class="quick-row">${[['Food', `best food near ${city}`], ['Things to do', `things to do in ${city} with teenagers`], ['Shopping', `shopping in ${city}`], ['Tonight', `${city} at night`]].map(([l, q]) => `<a class="chip quick-q" href="https://www.google.com/search?q=${enc(q)}" target="_blank" rel="noopener" data-explore="google" data-q="${escAttr(q)}" data-date="${searchDate}">${l}</a>`).join('')}</div>` : ''}
    </form>
    <div class="section" style="padding-bottom:0">
      <button class="btn" type="button" data-newidea data-date="${searchDate}" data-title="">+ Save an idea or link</button>
    </div>
    <div class="night-row"><a href="#/ideas" class="night all${date ? '' : ' on'}">All<b>★</b></a>${pastButton(all, t, 'night')}${shownDays(all, t, date).map((d) => `<a href="#/ideas/${d}" class="night${d === date ? ' on' : ''}">${wday(d)}<b>${dnum(d)}</b>${count(d) ? `<i class="plan-dot">${count(d)}</i>` : ''}</a>`).join('')}</div>
    <div class="tag-row">${[['', 'All'], ...TAGS].map(([k, l]) => `<button type="button" class="chip${tagFilter === k ? ' on' : ''}" data-tagfilter="${k}" aria-pressed="${tagFilter === k}">${l}</button>`).join('')}</div>
    <div class="section"><div class="stack">${list.length ? list.map((x) => ideaCard(ctx, x)).join('') : `<p class="empty">${date ? `No ideas for ${esc(dayShort(date))} yet.` : 'No ideas saved yet.'} Search above, or tap a big thing on a day to explore it.</p>`}</div></div>
    <div class="end-space"></div>
  </div>`;
}

// The day screen: ideas saved for that day (up to 3), shown inside "Our plans for this day".
export function dayIdeas(ctx, date) {
  const { I } = ctx;
  const list = S.ideas().filter((x) => x.date === date);
  if (!list.length) return '';
  return `${list.slice(0, 3).map((x) => ideaCard(ctx, x)).join('')}${list.length > 3 ? `<a class="btn light" href="#/ideas/${date}">See all ${list.length} saved ideas ${I.chevron(16)}</a>` : ''}`;
}

function ideaCard({ I, esc }, x) {
  const me = S.me();
  const likes = Object.entries(x.likes || {}).filter(([, v]) => v).map(([k]) => k);
  const liked = me && likes.includes(me);
  const canRemove = me && (x.by === me || S.parent());
  return `<div class="card idea" id="idea-${x.id}">
    ${x.pic ? `<button type="button" class="idea-pic" data-ideapic="${x.id}"><img data-ideathumb="${x.id}" alt="Saved picture"></button>` : ''}
    <div class="pad">
      <p class="title" style="font-size:17px">${esc(x.title)}</p>
      ${isUrl(x.url) ? `<a class="idea-link" href="${esc(x.url)}" target="_blank" rel="noopener">${I.external(14)} ${esc(host(x.url) || 'Open link')}</a>` : ''}
      ${x.notes ? `<p class="idea-notes">${esc(x.notes)}</p>` : ''}
      <p class="idea-meta">${(x.tags || []).map((k) => `<span class="tag">${esc(tagLabel(k))}</span>`).join('')}<span class="tag day">${esc(dayShort(x.date))}</span></p>
      <p class="plan-by">Saved by ${esc(x.by)}${likes.length ? ` · ❤️ ${likes.map(esc).join(', ')}` : ''}${x.planned ? ' · In day plans' : ''}</p>
      <div class="plan-btns">
        ${me ? `<button type="button" class="chip${liked ? ' on' : ''}" data-idealike="${x.id}" aria-pressed="${!!liked}">${liked ? '❤️ Liked' : '🤍 Like'}</button>` : ''}
        ${me && x.date && !x.planned ? `<button type="button" class="chip" data-ideaplan="${x.id}">Add to day plans</button>` : ''}
        ${canRemove ? `<button type="button" class="chip quiet" data-unidea="${x.id}">Remove</button>` : ''}
      </div>
    </div>
  </div>`;
}

function cityFor({ T, hotelFor }, date) {
  if (!date) return '';
  const h = hotelFor(date);
  return h ? h.city : '';
}

/* ---------- the Save sheet ---------- */
// info: { date, place, title, url, from } — from is the search they just did, if any.
export function openSaveSheet(ctx, info = {}) {
  if (sheetOpen) return;
  const { T, esc, render } = ctx;
  if (!S.me()) { location.hash = '#/me'; return; }
  sheetOpen = true;
  const all = (T.days || []).map((x) => x.date);
  const place = T.places.find((p) => p.id === info.place);
  const el = document.createElement('div');
  el.className = 'big-show sheet';
  el.innerHTML = `<form class="sheet-card idea-form" id="ideaform">
    <p class="title" style="font-size:20px;margin:0 0 4px">${info.from ? 'Find something good?' : 'Save an idea'}</p>
    ${info.from ? `<p class="sub" style="margin:0 0 10px">To keep a page: in the browser tap <b>Share</b> then <b>Copy</b>, then tap <b>Paste link</b> below.</p>` : ''}
    <label>Link (optional)
      <div class="search-row"><input class="text-input" name="url" inputmode="url" autocomplete="off" autocapitalize="none" placeholder="https://…" value="${escAttr(info.url || '')}"><button type="button" class="chip paste" data-paste>Paste link</button></div>
    </label>
    <label>What is it?<input class="text-input" name="title" required maxlength="120" autocomplete="off" placeholder="e.g. Ichiran Ramen, Dotonbori" value="${escAttr(info.title || '')}"></label>
    <label>Which day?
      <select class="text-input" name="date"><option value="">Any day</option>${all.map((d) => `<option value="${d}"${d === info.date ? ' selected' : ''}>${dayShort(d)}</option>`).join('')}</select>
    </label>
    <fieldset class="tag-pick"><legend>Tags</legend>${TAGS.map(([k, l]) => `<label class="chip-radio"><input type="checkbox" name="tags" value="${k}"><span>${l}</span></label>`).join('')}</fieldset>
    <label>Notes<textarea class="text-input" name="notes" rows="3" maxlength="600" placeholder="Why it's good, prices, opening times…"></textarea></label>
    <label class="pic-add">📷 Add a picture or screenshot (optional)<input type="file" name="pic" accept="image/*"></label>
    <img class="pic-preview" alt="" hidden>
    ${place ? `<input type="hidden" name="place" value="${place.id}">` : ''}
    <button class="btn" type="submit">Save for everyone</button>
    <button class="btn ink" type="button" data-act="cancel">Not now</button>
  </form>`;
  document.body.appendChild(el);
  const form = el.querySelector('form');
  let previewUrl = '';
  const close = () => { el.remove(); sheetOpen = false; if (previewUrl) URL.revokeObjectURL(previewUrl); };
  el.querySelector('[data-act=cancel]').addEventListener('click', close);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  el.querySelector('[data-paste]').addEventListener('click', async () => {
    try {
      const txt = (await navigator.clipboard.readText()).trim();
      const m = /https?:\/\/\S+/i.exec(txt);
      if (m) {
        form.url.value = m[0];
        if (!form.title.value || form.title.value === info.title) {
          const words = txt.replace(m[0], '').trim();
          if (words) form.title.value = words.slice(0, 120);
        }
      } else form.url.placeholder = 'No link copied yet';
    } catch { form.url.focus(); form.url.placeholder = 'Long-press here and tap Paste'; }
  });
  form.pic.addEventListener('change', () => {
    const f = form.pic.files[0];
    const img = el.querySelector('.pic-preview');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = f ? URL.createObjectURL(f) : '';
    img.hidden = !f; if (f) img.src = previewUrl;
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const title = String(fd.get('title') || '').trim();
    if (!title) return;
    let url = String(fd.get('url') || '').trim();
    if (url && !/^https?:\/\//i.test(url) && /\.[a-z]{2,}/i.test(url)) url = `https://${url}`;
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Saving…';
    let pic = '';
    const f = form.pic.files[0];
    if (f) {
      try { pic = await sealBlob(T, await shrink(f, 1100, 0.72)); } catch (err) { console.warn('Could not add picture', err); }
    }
    S.addIdea({ title, url: isUrl(url) ? url : '', date: String(fd.get('date') || ''), tags: fd.getAll('tags').map(String), notes: String(fd.get('notes') || '').trim(), place: String(fd.get('place') || ''), ...(pic ? { pic } : {}) });
    close();
    render();
  });
}

/* ---------- wiring, set up once ---------- */
const PENDING = 'ideaExplore';
export function initIdeas(ctx) {
  const app = document.getElementById('app');
  // Remember what they went to look at, so we can offer to save it when they come back.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-explore]');
    if (!a) return;
    try { localStorage.setItem(PENDING, JSON.stringify({ q: a.dataset.q || '', date: a.dataset.date || '', place: a.dataset.place || '', at: Date.now() })); } catch { /* ignore */ }
  }, true);
  const back = () => {
    if (document.visibilityState !== 'visible') return;
    let p = null;
    try { p = JSON.parse(localStorage.getItem(PENDING) || 'null'); } catch { /* ignore */ }
    if (!p) return;
    const away = Date.now() - p.at;
    if (away < 1500) return; // the page has not opened yet
    localStorage.removeItem(PENDING);
    if (away > 2 * 60 * 60 * 1000) return;
    setTimeout(() => openSaveSheet(ctx(), { date: p.date, place: p.place, title: p.place ? '' : p.q, from: p.q }), 350);
  };
  document.addEventListener('visibilitychange', back);
  window.addEventListener('pageshow', back);
  window.addEventListener('focus', back);

  app.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-newidea],[data-idealike],[data-ideaplan],[data-unidea],[data-tagfilter],[data-ideapic]');
    if (!t) return;
    const c = ctx();
    if (t.dataset.newidea !== undefined) { openSaveSheet(c, { date: t.dataset.date || '', place: t.dataset.place || '', title: t.dataset.title || '' }); return; }
    if (t.dataset.tagfilter !== undefined) { tagFilter = t.dataset.tagfilter; c.render(); return; }
    if (t.dataset.idealike) { S.toggleIdeaLike(t.dataset.idealike); c.render(); return; }
    if (t.dataset.ideaplan) {
      const x = S.idea(t.dataset.ideaplan);
      if (!x) return;
      S.addPlan({ date: x.date, what: x.title, time: '', note: x.url || x.notes || '' });
      S.markIdeaPlanned(x.id);
      c.render(); return;
    }
    if (t.dataset.unidea) {
      if (!t.dataset.armed) { t.dataset.armed = '1'; t.textContent = 'Tap again to remove'; return; }
      S.removeIdea(t.dataset.unidea); c.render(); return;
    }
    if (t.dataset.ideapic) {
      const img = t.querySelector('img');
      if (img && img.src) c.zoom(img.src, false, (S.idea(t.dataset.ideapic) || {}).title || '');
    }
  });
  app.addEventListener('submit', (e) => {
    if (e.target.id !== 'exploreform') return;
    e.preventDefault();
    const f = e.target;
    const q = f.q.value.trim();
    if (!q) return;
    const a = document.createElement('a');
    a.href = SEARCHES[0][3](q); a.target = '_blank'; a.rel = 'noopener';
    a.dataset.explore = 'google'; a.dataset.q = q; a.dataset.date = f.dataset.date || '';
    document.body.appendChild(a); a.click(); a.remove();
  });
}

// Fill in the saved pictures once a screen is on show.
export async function hydrateIdeas(root, { T }) {
  for (const img of root.querySelectorAll('img[data-ideathumb]')) {
    const id = img.dataset.ideathumb;
    const x = S.idea(id);
    if (!x || !x.pic) continue;
    try {
      if (!picCache.has(id)) picCache.set(id, URL.createObjectURL(await openSealed(T, x.pic)));
      img.src = picCache.get(id);
    } catch { img.alt = 'Could not open this picture.'; }
  }
}
