// Tickets a parent adds on their own phone: fast passes, park tickets, QR codes, PDFs.
// A parent picks the day and whose ticket each picture is. It goes to the family database (locked
// with the family file key first), so it shows on every phone: each person sees their own and the
// ones for everyone, parents see them all. Copies are kept on each phone, so they open with no internet.
import { kindTile, qr as qrIcon, chevron, external } from './icons.js';

let C = null; // context from app.js
const app = document.getElementById('app');

const KINDS = [['ticket', 'Entry or pass'], ['bullet', 'Bullet train'], ['metro', 'Train'], ['bus', 'Bus'], ['plane', 'Plane'], ['van', 'Van or car']];
const PART = 900000; // characters of locked data per database document (each holds at most about 1 MB)
const MAX_PDF = 8 * 1024 * 1024;

let draft = null; // the add form while it is open
const urls = new Map(); // picture id -> shown picture

export const initTix = (ctx) => { C = ctx; wire(); };

/* ---------- who can see what ---------- */
const live = (x) => Object.entries(x.pics || {}).filter(([, p]) => !p.deleted).map(([pid, p]) => ({ pid, ...p })).sort((a, b) => a.at - b.at);
const seeAll = () => C.isGrownUp();
const mineOr = (p) => !p.who || p.who === C.S.me();
const shown = (x) => live(x).filter((p) => seeAll() || mineOr(p));
// An added ticket shows to you if it has a picture for you or for everyone (parents see every one).
const visible = (x) => seeAll() || live(x).some(mineOr);

// Tickets added on their own (not added to one of our booked tickets), for the Tickets list.
export function addedCards() {
  const { S, esc, fmt } = C;
  return S.addedTickets().filter((x) => !x.link && visible(x)).map((x) => {
    const n = live(x);
    const me = S.me();
    const mine = n.filter((p) => p.who === me).length;
    const sub = mine ? `Your ticket is here${n.length > 1 ? ` · ${n.length} in all` : ''}` : x.ref ? x.ref : `${n.length} ${n.length === 1 ? 'picture' : 'pictures'}`;
    return { date: x.date, html: `<a class="card tk card-link" href="#/ticket/${x.id}">${kindTile(x.kind || 'ticket', 56)}<div class="grow"><p class="eyebrow">${fmt(x.date)}</p><p class="title" style="margin-top:2px">${esc(x.title)}</p><p class="${x.ref && !mine ? 'ref-line' : 'sub'}">${esc(sub)}</p><span class="added-flag">Added by ${esc(x.by)}</span></div>${chevron()}</a>` };
  });
}
export const addButton = () => (seeAll() ? `<a class="btn add-tix" href="#/addticket">+ Add tickets or fast passes</a>` : '');

// Today screen: added tickets for today that are for you (or for everyone), one tap away.
export function todayTix(t) {
  const { S, esc } = C;
  const me = S.me();
  return S.addedTickets().filter((x) => x.date === t && live(x).some(mineOr)).map((x) => {
    const mine = live(x).some((p) => me && p.who === me);
    return `<a class="tix" href="#/ticket/${x.link || x.id}">${qrIcon(44)}<span class="grow"><b>${esc(x.title)}</b><small>${mine ? 'Your ticket' : 'For everyone'}${x.ref ? ` · ${esc(x.ref)}` : ''}</small></span><span class="tix-btn">Show ticket</span></a>`;
  }).join('');
}

/* ---------- ticket pages ---------- */
function picCard(x, p, big) {
  const { esc } = C;
  const name = p.who || 'Everyone';
  const cap = `${name}: ${x.title}`;
  const del = seeAll() ? `<button type="button" class="pic-del" data-tx-unpic="${x.id}|${p.pid}">Remove</button>` : '';
  if (p.type === 'application/pdf') {
    return `<figure class="card qr-card${big ? '' : ' small'} tx-pdf"><a class="btn ink" data-tx-pdf="${x.id}|${p.pid}" data-label="Open ${esc(big ? 'the ticket' : name)} (PDF)" target="_blank" rel="noopener">Getting the PDF…</a><figcaption><b>${esc(big ? (p.who ? `For ${p.who}` : 'For everyone') : name)}</b>${big ? '<br>Works with no internet once it has opened here once.' : ''}</figcaption>${del}</figure>`;
  }
  return `<figure class="card qr-card${big ? '' : ' small'}"><img data-tx-pic="${x.id}|${p.pid}"${big ? ' data-tx-full="1"' : ''} data-caption="${esc(cap)}" alt="${esc(cap)}"><figcaption><b>${esc(big ? (p.who ? `For ${p.who}` : 'For everyone') : name)}</b>${big ? '<br>Tap the code to show it full screen. Turn your screen brightness up.' : ''}</figcaption>${del}</figure>`;
}

// The pictures of one added ticket: yours big, the ones for everyone, then (parents) everyone else's.
function picsSection(x, heading) {
  const { S, esc } = C;
  const me = S.me();
  const pics = shown(x);
  const own = pics.filter((p) => me && p.who === me);
  const all = pics.filter((p) => !p.who);
  const rest = pics.filter((p) => p.who && p.who !== me);
  let out = '';
  if (heading) out += `<div class="section"><p class="section-title">${esc(heading)}</p><p class="sub">Added by ${esc(x.by)}${x.ref ? ` · ${esc(x.ref)}` : ''}</p></div>`;
  if (own.length) out += `<div class="section"><p class="section-title">Your ticket${own.length > 1 ? 's' : ''}, ${esc(me)}</p><div class="stack">${own.map((p) => picCard(x, p, true)).join('')}</div></div>`;
  else if (!me && rest.length) out += `<div class="section"><a class="card card-link pad" href="#/me"><span class="grow"><span class="title" style="display:block">Who are you?</span><span class="sub" style="display:block">Pick your name to see your own ticket.</span></span>${chevron()}</a></div>`;
  if (all.length) out += `<div class="section"><p class="section-title">For everyone</p><div class="stack">${all.map((p) => picCard(x, p, true)).join('')}</div></div>`;
  if (rest.length) out += `<div class="section"><p class="section-title">Everyone's tickets (parent view)</p><div class="qr-grid">${rest.map((p) => picCard(x, p, false)).join('')}</div></div>`;
  if (!pics.length && seeAll()) out += '<div class="section"><p class="sub">No pictures yet.</p></div>';
  return out;
}

// Extra tickets added to one of our booked tickets (for example Express Passes on the USJ ticket).
export function onBookedTicket(k) {
  const { S } = C;
  const extras = S.addedTickets().filter((x) => x.link === k.id && visible(x));
  return extras.map((x) => picsSection(x, x.title === k.title ? 'Added in the app' : x.title) + parentTools(x, true)).join('')
    + (seeAll() ? `<div class="section"><a class="btn ink" href="#/addticket/${k.id}">+ Add tickets or passes to this</a></div>` : '');
}

function parentTools(x, onBooked) {
  if (!seeAll()) return '';
  return `<div class="section"><div class="stack tight">
    ${onBooked ? '' : `<a class="btn ink" href="#/addticket/${x.id}">+ Add more pictures</a>`}
    <button type="button" class="btn light" data-tx-del="${x.id}">${onBooked ? 'Remove these added tickets' : 'Delete this ticket'}</button>
  </div></div>`;
}

export function addedPage(id) {
  const { S, esc, fmt, header } = C;
  const x = S.addedTicket(id);
  if (!x || !visible(x)) return null;
  return `<div class="screen">
    ${header(esc(x.title), `${fmt(x.date)} · Added by ${esc(x.by)}`, '#FFC93C', true)}
    ${picsSection(x)}
    ${x.ref ? `<div class="section"><button type="button" class="card ref-card" data-copy="${esc(x.ref)}"><span class="eyebrow">Booking number</span><span class="ref-big">${esc(x.ref)}</span><span class="copy-hint">Tap to copy</span></button></div>` : ''}
    ${x.note ? `<div class="section"><div class="card pad"><p>${esc(x.note)}</p></div></div>` : ''}
    ${parentTools(x, false)}
    <div class="end-space"></div>
  </div>`;
}

/* ---------- the add screen (#/addticket or #/addticket/<ticket>) ---------- */
function tripDays() {
  const out = [];
  for (let d = C.parse(C.T.start); C.iso(d) <= C.T.end; d.setDate(d.getDate() + 1)) out.push(C.iso(d));
  return out;
}
function targetOf(arg) {
  const { T, S } = C;
  if (!arg) return null;
  const added = S.addedTicket(arg);
  if (added) return { added };
  const k = T.tickets.find((x) => x.id === arg);
  return k ? { booked: k } : null;
}

export function addScreen(arg) {
  const { T, esc, fmt, header } = C;
  if (!seeAll()) return `<div class="screen">${header('Add tickets', 'Only parents can add tickets.', 'var(--ink)')}<div class="section"><a class="btn ink" href="#/parent">Go to Parent mode</a></div></div>`;
  const tg = targetOf(arg);
  if (!draft || draft.arg !== (arg || '')) {
    const t = C.today();
    draft = { arg: arg || '', title: '', date: t >= T.start && t <= T.end ? t : T.start, kind: 'ticket', ref: '', note: '', tell: true, files: [] };
    if (tg && tg.booked) Object.assign(draft, { date: tg.booked.date, kind: tg.booked.kind || 'ticket' });
  }
  const names = T.travellers.map((p) => p.name);
  const into = tg ? (tg.added || tg.booked) : null;
  const files = draft.files;
  return `<div class="screen">
    ${header(into ? `Add to ${esc(into.title)}` : 'Add tickets', into ? fmt(into.date) : 'Fast passes, park tickets, QR codes or a PDF. Everyone gets them on their phone.', 'var(--ink)')}
    ${into ? '' : `<div class="section"><div class="card pad stack tight">
      <label class="field"><span>What is it?</span><input class="text-input" data-tx-f="title" value="${esc(draft.title)}" maxlength="80" placeholder="Universal Express Pass" autocomplete="off"></label>
      <label class="field"><span>Which day?</span><select class="text-input" data-tx-f="date">${tripDays().map((d) => `<option value="${d}"${d === draft.date ? ' selected' : ''}>${fmt(d)}</option>`).join('')}</select></label>
      <div class="field"><span>Picture</span><div class="tx-kinds">${KINDS.map(([k, label]) => `<button type="button" class="tx-kind" data-tx-kind="${k}" aria-pressed="${draft.kind === k}">${kindTile(k, 44)}<small>${label}</small></button>`).join('')}</div></div>
      <label class="field"><span>Booking number (optional)</span><input class="text-input" data-tx-f="ref" value="${esc(draft.ref)}" maxlength="60" autocomplete="off"></label>
      <label class="field"><span>Note (optional)</span><input class="text-input" data-tx-f="note" value="${esc(draft.note)}" maxlength="300" placeholder="Show at the Express entrance of each ride" autocomplete="off"></label>
    </div></div>`}
    <div class="section"><p class="section-title">The tickets</p>
      ${files.length ? `<div class="stack tight">${files.map((f, i) => `<div class="card tx-file">
        ${f.pdf ? `<span class="tx-thumb tx-thumb-pdf">PDF</span>` : `<img class="tx-thumb" src="${f.url}" alt="">`}
        <div class="grow"><label class="field" style="margin-top:0"><span>Whose ticket?</span><select class="text-input" data-tx-who="${i}"><option value=""${f.who ? '' : ' selected'}>Everyone</option>${names.map((n) => `<option${f.who === n ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
        <p class="sub tx-fname">${esc(f.file.name || 'Picture')}</p></div>
        <button type="button" class="tx-x" data-tx-drop="${i}" aria-label="Take this one out">✕</button>
      </div>`).join('')}</div>` : '<p class="sub">Save the tickets Katrina sends to your phone first (screenshots in Photos, or PDFs in Files). Then add them here. You can pick lots at once.</p>'}
      <label class="btn ${files.length ? 'light' : 'ink'} add-photo">${files.length ? '+ Add more' : 'Choose pictures or PDFs'}<input type="file" accept="image/*,application/pdf" data-tx-files multiple hidden></label>
      ${files.length > 1 ? '<p class="sub" style="margin-top:8px">One QR code per person? Pick each person\'s name, so they see their own ticket. "Everyone" shows to all of us.</p>' : ''}
    </div>
    <div class="section">
      <label class="tx-tell"><input type="checkbox" data-tx-tell${draft.tell ? ' checked' : ''}> Tell the family in Messages</label>
      <button type="button" class="btn" data-tx-save${files.length ? '' : ' disabled'}>${files.length ? `Save ${files.length === 1 ? 'ticket' : `${files.length} tickets`}` : 'Add a ticket first'}</button>
      <p class="sub tx-err" style="margin-top:8px"></p>
    </div>
    <div class="end-space"></div>
  </div>`;
}

// "Emmett ticket.png" -> Emmett, so the names are picked for you when the files are named.
function guessWho(name) {
  const low = String(name || '').toLowerCase();
  return C.T.travellers.map((p) => p.name).find((n) => low.includes(n.toLowerCase())) || '';
}

async function picBlob(file) {
  for (const [max, q] of [[2000, 0.9], [1600, 0.82], [1200, 0.75]]) {
    const b = await C.shrink(file, max, q);
    if (b.size < 640000) return b;
  }
  return C.shrink(file, 1000, 0.7);
}

async function save(btn) {
  const { T, S } = C;
  const err = app.querySelector('.tx-err');
  const tg = targetOf(draft.arg);
  if (!tg && !draft.title.trim()) { err.textContent = 'Type what it is first, like "Universal Express Pass".'; app.querySelector('[data-tx-f=title]')?.focus(); return; }
  const big = draft.files.find((f) => f.pdf && f.file.size > MAX_PDF);
  if (big) { err.textContent = `${big.file.name} is too big (over 8 MB). Take a screenshot of the QR code instead.`; return; }
  btn.disabled = true;
  let id;
  let title;
  let date;
  if (tg && tg.added) { id = tg.added.id; title = tg.added.title; date = tg.added.date; }
  else if (tg && tg.booked) {
    const k = tg.booked;
    const have = S.addedTickets().find((x) => x.link === k.id);
    id = have ? have.id : S.addTicket({ title: k.title, date: k.date, kind: k.kind || 'ticket', ref: '', note: '', link: k.id });
    title = k.title; date = k.date;
  } else {
    title = draft.title.trim(); date = draft.date;
    id = S.addTicket({ title, date, kind: draft.kind, ref: draft.ref.trim(), note: draft.note.trim(), link: '' });
  }
  try {
    for (let i = 0; i < draft.files.length; i++) {
      const f = draft.files[i];
      btn.textContent = draft.files.length > 1 ? `Saving ${i + 1} of ${draft.files.length}…` : 'Saving…';
      if (f.pdf) {
        const all = await C.sealBlob(T, f.file);
        const parts = [];
        for (let s = 0; s < all.length; s += PART) parts.push(all.slice(s, s + PART));
        S.addTicketPic(id, { who: f.who, thumb: '', type: 'application/pdf', parts });
      } else {
        const thumb = await C.sealBlob(T, await C.shrink(f.file, 420, 0.72));
        const full = await C.sealBlob(T, await picBlob(f.file));
        S.addTicketPic(id, { who: f.who, thumb, type: 'image/jpeg', parts: [full] });
      }
    }
  } catch (e) {
    console.warn('Could not save ticket', e);
    btn.disabled = false; btn.textContent = 'Could not save. Try again';
    return;
  }
  if (draft.tell) {
    const who = [...new Set(draft.files.map((f) => f.who).filter(Boolean))];
    const forWho = draft.files.some((f) => !f.who) || !who.length ? 'everyone' : C.andList(who);
    S.sendMessage(`🎟️ New in Tickets: ${title} (${C.fmt(date)}), for ${forWho}. Open Tickets in the app to see yours.`);
  }
  draft.files.forEach((f) => f.url && URL.revokeObjectURL(f.url));
  draft = null;
  location.replace(`#/ticket/${tg && tg.booked ? tg.booked.id : id}`);
}

/* ---------- showing the locked pictures ---------- */
async function thumbUrl(tid, pid) {
  if (urls.has(pid)) return urls.get(pid);
  const x = C.S.addedTicket(tid);
  const p = x && x.pics && x.pics[pid];
  if (!p || !p.thumb) return '';
  const u = URL.createObjectURL(await C.openSealed(C.T, p.thumb));
  urls.set(pid, u);
  return u;
}
const fullUrls = new Map();
async function fullBlob(tid, pid) {
  const x = C.S.addedTicket(tid);
  const p = x && x.pics && x.pics[pid];
  if (!p) return null;
  const parts = await C.S.ticketFile(pid, p.parts || 1);
  if (!parts) return null;
  return C.openSealed(C.T, parts.join(''), p.type || 'image/jpeg');
}
async function fullUrl(tid, pid) {
  if (fullUrls.has(pid)) return fullUrls.get(pid);
  const b = await fullBlob(tid, pid);
  if (!b) return '';
  const u = URL.createObjectURL(b);
  fullUrls.set(pid, u);
  return u;
}

export async function hydrateTix() {
  for (const img of app.querySelectorAll('img[data-tx-pic]')) {
    const [tid, pid] = img.dataset.txPic.split('|');
    try {
      const small = fullUrls.get(pid) || await thumbUrl(tid, pid);
      if (small) img.src = small;
      if (img.dataset.txFull) { const big = await fullUrl(tid, pid); if (big) img.src = big; }
    } catch { img.alt = 'Could not open this picture. Connect to the internet once and try again.'; }
  }
  for (const a of app.querySelectorAll('a[data-tx-pdf]')) {
    const [tid, pid] = a.dataset.txPdf.split('|');
    const u = await fullUrl(tid, pid).catch(() => '');
    if (u) { a.href = u; a.innerHTML = `${external(18)} ${a.dataset.label}`; } else a.textContent = 'Connect to the internet once to open this';
  }
}

function wire() {
  app.addEventListener('input', (e) => {
    const f = e.target.dataset && e.target.dataset.txF;
    if (f && draft) draft[f] = e.target.value;
  });
  app.addEventListener('change', (e) => {
    const t = e.target;
    if (!draft) return;
    if (t.dataset.txF) draft[t.dataset.txF] = t.value;
    else if (t.dataset.txWho) draft.files[Number(t.dataset.txWho)].who = t.value;
    else if ('txTell' in t.dataset) draft.tell = t.checked;
    else if ('txFiles' in t.dataset && t.files.length) {
      for (const file of t.files) {
        const pdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
        draft.files.push({ file, pdf, url: pdf ? '' : URL.createObjectURL(file), who: guessWho(file.name) });
      }
      t.value = '';
      C.render();
    }
  });
  app.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tx-kind],[data-tx-drop],[data-tx-save],[data-tx-pic],[data-tx-del],[data-tx-unpic]');
    if (!t) return;
    const d = t.dataset;
    if (d.txKind) { draft.kind = d.txKind; app.querySelectorAll('[data-tx-kind]').forEach((b) => b.setAttribute('aria-pressed', String(b === t))); return; }
    if (d.txDrop) { const [f] = draft.files.splice(Number(d.txDrop), 1); if (f && f.url) URL.revokeObjectURL(f.url); C.render(); return; }
    if ('txSave' in d) { save(t); return; }
    if (d.txDel || d.txUnpic) {
      if (!d.armed) { d.armed = '1'; t.textContent = 'Tap again to remove'; return; }
      if (d.txDel) { C.S.removeTicket(d.txDel); if (C.S.addedTicket(d.txDel) === null && location.hash === `#/ticket/${d.txDel}`) location.hash = '#/tickets'; else C.render(); }
      else { const [tid, pid] = d.txUnpic.split('|'); C.S.removeTicketPic(tid, pid); C.render(); }
      return;
    }
    if (d.txPic) {
      const [tid, pid] = d.txPic.split('|');
      C.zoom(t.src || '', true, d.caption);
      const blob = await fullBlob(tid, pid).catch(() => null);
      const box = document.querySelector('.photo-zoom');
      if (blob && box) { box.querySelector('img').src = URL.createObjectURL(blob); C.addSaveButton(box, blob, `${(d.caption || 'ticket').replace(/[^\w-]+/g, '-')}.jpg`); }
      return;
    }
  });
}
