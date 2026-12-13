// Things the family shares between phones: "I'm ready" ticks, parent changes to morning times,
// messages, Shout (who paid), the photo diary and dinner votes.
// Each phone keeps a copy so the app works with no internet. Changes made offline wait in an
// "outbox" and are sent when the phone is back online. Every 15 seconds (while the app is open)
// the phone checks one small counter online to see if anyone else changed something.
import * as C from './cloud.js';
import { kvGet, kvSet } from './store.js';

const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or private mode */ } };

const EMPTY = () => ({ rev: -1, ready: {}, times: {}, votes: {}, seen: {}, messages: {}, shouts: {}, photos: {}, plans: {}, money: {}, ideas: {}, tix: {}, park: {}, since: {} });
let st = EMPTY();
let outbox = [];
let state = 'off'; // off | connecting | ok | offline | error
let listeners = [];
let timer = null;

const changed = () => listeners.forEach((f) => { try { f(); } catch { /* ignore */ } });
// Saving the family's copy is put off a moment, so a burst of changes is saved once (it can be big).
let saveTimer = null;
const persist = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => kvSet('cloud', st), 400); };
export const onChange = (f) => { listeners.push(f); };
export const status = () => state;
export const waiting = () => outbox.length;

/* ---------- who is using this phone ---------- */
export const me = () => get('me', null);
export function setMe(name) {
  put('me', name);
  const p = get('push', null);
  if (p) savePush(p.id, p.sub); // so message alerts skip your own messages
}

/* ---------- notifications ---------- */
export async function pushKey() {
  if (!C.ready()) return null;
  const d = await C.getDoc('state/push').catch(() => null);
  return d ? d.publicKey : null;
}
// Which version of the alert sender (on Google's servers) is running, or null if it's an old one.
export async function senderVersion() {
  if (!C.ready()) return undefined;
  const d = await C.getDoc('state/push').catch(() => undefined);
  return d === undefined ? undefined : (d && d.sender) || null;
}
export function savePush(id, sub) {
  put('push', { id, sub });
  send(C.setFields(`push/${id}`, { sub, who: me() || 'Someone', ...pushPrefs() }));
}
export const pushSaved = () => !!get('push', null);
// Which alerts this phone wants: morning reminders and message alerts can be switched off separately.
export const pushPrefs = () => ({ remind: true, chat: true, ...(get('pushPrefs', {})) });
export function setPushPref(key, on) {
  const prefs = { ...pushPrefs(), [key]: on };
  put('pushPrefs', prefs);
  const p = get('push', null);
  if (p) send(C.setFields(`push/${p.id}`, { [key]: on }));
}

/* ---------- travel apps checklist ---------- */
export const apps = () => st.apps || {};
export function toggleApp(app, name) {
  const v = !((apps()[app] || {})[name]);
  st.apps = { ...apps(), [app]: { ...(apps()[app] || {}), [name]: v } };
  send(C.setFields('state/apps', { [`${app}.${name}`]: v }));
}

/* ---------- locked vault (passports): stored scrambled, fetched on demand ---------- */
export async function vaultGet(path) {
  const local = (await kvGet('vault')) || {};
  if (C.ready()) {
    try {
      const d = await C.getDoc(`vault/${path}`);
      local[path] = d;
      kvSet('vault', local);
      return d;
    } catch { /* offline: use the copy on this phone */ }
  }
  return local[path] || null;
}
export async function vaultPut(path, fields) {
  const local = (await kvGet('vault')) || {};
  local[path] = { ...(local[path] || {}), ...fields };
  await kvSet('vault', local);
  send(C.setFields(`vault/${path}`, fields));
}

/* ---------- parent mode (this phone only) ---------- */
export const parent = () => get('parent', null);
export const setParent = (name) => put('parent', name);
export const leaveParent = () => { try { localStorage.removeItem('parent'); } catch { /* ignore */ } };
export async function checkPin(trip, pin) {
  const data = new TextEncoder().encode(trip.parentPin.salt + String(pin).trim());
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return hash === trip.parentPin.hash;
}

/* ---------- ready ticks ---------- */
export const ready = (date) => st.ready[date] || {};
export function toggleReady(date, name) {
  const v = !ready(date)[name];
  st.ready[date] = { ...ready(date), [name]: v };
  send(C.setFields('state/ready', { [`${date}.${name}`]: v }));
  return st.ready[date];
}

/* ---------- morning times ---------- */
export const timesFor = (morning) => st.times[morning.date] || morning.times;
export const changedTimes = (date) => !!st.times[date];
export function saveTimes(date, times) {
  st.times[date] = times;
  send(C.setFields('state/times', { [date]: JSON.stringify(times) }));
}
export function resetTimes(date) {
  delete st.times[date];
  send(C.removeFields('state/times', [date]));
}

/* ---------- dinner votes ---------- */
export const votes = (date) => st.votes[date] || {};
// kind is 'food' (what we feel like) or 'place' (where to go). Tapping your choice again takes the vote back.
export function vote(date, name, kind, choice) {
  const mine = { ...(votes(date)[name] || {}) };
  const v = mine[kind] === choice ? '' : choice;
  mine[kind] = v;
  st.votes[date] = { ...votes(date), [name]: mine };
  send(C.setFields('state/votes', { [`${date}.${name}.${kind}`]: v }));
}

/* ---------- lists: messages, shouts, diary photos ---------- */
const live = (coll) => Object.values(st[coll]).filter((x) => !x.deleted).sort((a, b) => a.at - b.at);
function addTo(coll, item) {
  const id = C.newId();
  const row = { ...item, at: Date.now() };
  st[coll][id] = { id, ...row };
  send(C.setFields(`${coll}/${id}`, row, true));
  return id;
}
function hide(coll, id) {
  if (st[coll][id]) st[coll][id].deleted = true;
  send(C.setFields(`${coll}/${id}`, { deleted: true }, true));
}

// Messages go to the whole family, or to a private chat between some of us. A private message
// keeps its words in "body" and only says "Private message" in "text", so older copies of the
// app (and the notification sender before it was updated) never show the words to anyone else.
// chat: { key, to: [names, sender included], name } where key is like "p0-5" (places in the traveller list).
export const LOCK_TEXT = '🔒 Private message';
const allMessages = () => live('messages');
export const myMessage = (id) => { const m = st.messages[id]; return m && !m.deleted ? m : null; };
export const messages = (key) => allMessages().filter((m) => (key ? m.chat === key : !m.chat));
// Every chat this person is in (private ones only), newest first: [{ key, last }]
export function myChats(name) {
  const by = {};
  allMessages().forEach((m) => { if (m.chat && (m.to || []).includes(name)) by[m.chat] = m; });
  return Object.entries(by).map(([key, last]) => ({ key, last })).sort((a, b) => b.last.at - a.last.at);
}
const privateRow = (chat, body) => ({ to: chat.to, chat: chat.key, ...(chat.name ? { group: chat.name } : {}), text: LOCK_TEXT, body });
export const sendMessage = (text, chat) => addTo('messages', chat ? { from: me() || 'Someone', ...privateRow(chat, text) } : { from: me() || 'Someone', text });
// A picture message: a small locked preview goes with the message, the full locked picture is
// kept in its own document (photoFull/m-<id>) and fetched when someone taps it.
export const PIC_TEXT = '📷 Picture';
export async function sendPicture({ thumb, full, text, chat }) {
  const id = C.newId();
  await kvSet(`full:m-${id}`, full);
  const words = text || PIC_TEXT;
  const row = { from: me() || 'Someone', ...(chat ? privateRow(chat, words) : { text: words }), pic: thumb, at: Date.now() };
  st.messages[id] = { id, ...row };
  send(C.setFields(`photoFull/m-${id}`, { data: full }));
  send(C.setFields(`messages/${id}`, row, true));
  return id;
}
export async function fullPicture(id) {
  const have = await kvGet(`full:m-${id}`);
  if (have) return have;
  if (!C.ready()) return null;
  const d = await C.getDoc(`photoFull/m-${id}`).catch(() => null);
  if (d && d.data) kvSet(`full:m-${id}`, d.data);
  return d && d.data ? d.data : null;
}
// Tapbacks: double-tap a message to put an emoji on it, like iPhone Messages. One per person;
// tapping the same emoji again takes it off.
export const REACTIONS = ['❤️', '👍', '👎', '😂', '‼️', '❓'];
export function react(id, emoji) {
  const m = st.messages[id];
  const who = me();
  if (!m || !who) return;
  const v = (m.re || {})[who] === emoji ? '' : emoji;
  m.re = { ...(m.re || {}), [who]: v };
  send(C.setFields(`messages/${id}`, { [`re.${who}`]: v }, true));
}
// Messages that came with an alert (saved by the service worker), shown before the database is checked.
export async function takePushed() {
  const got = await kvGet('pushed');
  if (!got || !got.length) return false;
  await kvSet('pushed', []);
  let added = false;
  got.forEach((m) => { if (m && m.id && !st.messages[m.id]) { st.messages[m.id] = m; added = true; } });
  if (added) { persist(); changed(); }
  return added;
}
export function removeMessage(id) {
  const m = st.messages[id];
  hide('messages', id);
  if (m && m.pic) { kvSet(`full:m-${id}`, null); send(C.setFields(`photoFull/m-${id}`, { data: '' })); send(C.setFields(`messages/${id}`, { pic: '' }, true)); }
}
// When each person last looked at Messages, so the sender can see who has seen a message.
// The family chat uses the person's name; a private chat uses "name@key".
export const seenAt = () => st.seen || {};
export const seenField = (name, key) => (key ? `${name}@${key}` : name);
export function markSeen(name, at, key) {
  const f = seenField(name, key);
  if (!name || !at || (seenAt()[f] || 0) >= at) return;
  st.seen = { ...seenAt(), [f]: at };
  send(C.setFields('state/seen', { [f]: at }));
}

export const shouts = () => live('shouts');
export const addShout = (s) => addTo('shouts', s);
export const removeShout = (id) => hide('shouts', id);

/* ---------- trip money (parents): costs added, bills marked paid, payments between families ---------- */
export const money = () => live('money');
export const addMoney = (m) => addTo('money', { ...m, by: parent() || me() || 'A parent' });
export const removeMoney = (id) => hide('money', id);

/* ---------- plans the family adds to a day ---------- */
export const plans = (date) => live('plans').filter((p) => p.date === date);
export const addPlan = (p) => addTo('plans', { ...p, by: me() || 'Someone', in: { [me() || 'Someone']: true } });
export const removePlan = (id) => hide('plans', id);
export function togglePlanIn(id) {
  const p = st.plans[id];
  const who = me();
  if (!p || !who) return;
  const v = !((p.in || {})[who]);
  p.in = { ...(p.in || {}), [who]: v };
  send(C.setFields(`plans/${id}`, { [`in.${who}`]: v }, true));
}

/* ---------- park day planner: one field per thing, so two phones can change different rides at once ---------- */
// state/park: { "<date>": { i: { <id>: JSON of the thing, or '' if removed }, w: { <id>: JSON {m, at, by} }, m: { here } } }
export const park = (date) => (st.park || {})[date] || {};
const parkDay = (date) => { st.park = st.park || {}; st.park[date] = st.park[date] || {}; return st.park[date]; };
export function setParkItem(date, id, row) {
  const d = parkDay(date);
  d.i = { ...(d.i || {}), [id]: row ? JSON.stringify(row) : '' };
  send(C.setFields('state/park', { [`${date}.i.${id}`]: d.i[id] }));
}
export function setParkWait(date, id, w) {
  const d = parkDay(date);
  d.w = { ...(d.w || {}), [id]: JSON.stringify(w) };
  send(C.setFields('state/park', { [`${date}.w.${id}`]: d.w[id] }));
}
// Disney Day picks: what each of us thinks of each ride. v is 'm' must, 'l' really like, 't' if time, 'n' not fussed, '' to take it back.
export function setPick(date, name, id, v) {
  const d = parkDay(date);
  d.p = { ...(d.p || {}) };
  d.p[name] = { ...(d.p[name] || {}), [id]: v };
  send(C.setFields('state/park', { [`${date}.p.${name}.${id}`]: v }));
}
export function setParkMeta(date, key, v) {
  const d = parkDay(date);
  d.m = { ...(d.m || {}), [key]: v };
  send(C.setFields('state/park', { [`${date}.m.${key}`]: v }));
}

/* ---------- ideas: web pages, places and notes the family saves while exploring ---------- */
// { title, url, date ('' = any day), tags: [], notes, place, pic (locked picture), by, likes: { name: true } }
export const ideas = () => live('ideas').reverse();
export const idea = (id) => { const x = st.ideas[id]; return x && !x.deleted ? x : null; };
export const addIdea = (x) => addTo('ideas', { ...x, by: me() || 'Someone', likes: {} });
export const removeIdea = (id) => hide('ideas', id);
export function toggleIdeaLike(id) {
  const x = st.ideas[id];
  const who = me();
  if (!x || !who) return;
  const v = !((x.likes || {})[who]);
  x.likes = { ...(x.likes || {}), [who]: v };
  send(C.setFields(`ideas/${id}`, { [`likes.${who}`]: v }, true));
}
export function markIdeaPlanned(id) {
  const x = st.ideas[id];
  if (!x) return;
  x.planned = true;
  send(C.setFields(`ideas/${id}`, { planned: true }, true));
}

/* ---------- tickets a parent adds on their phone (fast passes, park tickets, QR codes) ----------
   A ticket: { title, date, kind, ref, note, link (a booked ticket it belongs with), by, pics }.
   pics is a map { <pid>: { who, thumb, type, parts, at } }: who is a traveller's name, or '' for everyone.
   The thumb is a small locked picture; the full locked file is in photoFull/t-<pid> (a PDF may be split
   into parts photoFull/t-<pid>-1, -2 ... because one database document holds at most about 1 MB). */
export const addedTickets = () => live('tix');
export const addedTicket = (id) => { const x = st.tix[id]; return x && !x.deleted ? x : null; };
export const addTicket = (t) => addTo('tix', { ...t, by: me() || parent() || 'A parent', pics: {} });
export const removeTicket = (id) => hide('tix', id);
export function addTicketPic(id, { who, thumb, type, parts }) {
  const pid = C.newId();
  const row = { who: who || '', thumb, type, parts: parts.length, at: Date.now() };
  const x = st.tix[id];
  if (x) x.pics = { ...(x.pics || {}), [pid]: row };
  parts.forEach((data, i) => {
    const key = `t-${pid}${parts.length > 1 ? `-${i + 1}` : ''}`;
    kvSet(`full:${key}`, data);
    send(C.setFields(`photoFull/${key}`, { data }));
  });
  send(C.setFields(`tix/${id}`, { [`pics.${pid}`]: row }, true));
  return pid;
}
export function removeTicketPic(id, pid) {
  const x = st.tix[id];
  if (x && x.pics && x.pics[pid]) x.pics[pid] = { ...x.pics[pid], deleted: true, thumb: '' };
  send(C.setFields(`tix/${id}`, { [`pics.${pid}.deleted`]: true, [`pics.${pid}.thumb`]: '' }, true));
}
// The whole locked file for one picture, joined back together if it was split.
export async function ticketFile(pid, parts = 1) {
  const keys = parts > 1 ? Array.from({ length: parts }, (_, i) => `t-${pid}-${i + 1}`) : [`t-${pid}`];
  const out = [];
  for (const key of keys) {
    let data = await kvGet(`full:${key}`);
    if (!data && C.ready()) {
      const d = await C.getDoc(`photoFull/${key}`).catch(() => null);
      data = d && d.data;
      if (data) kvSet(`full:${key}`, data);
    }
    if (!data) return null;
    out.push(data);
  }
  return out;
}

export const photos = () => live('photos');
export async function addDiaryPhoto({ thumb, full, caption, date }) {
  const id = C.newId();
  await kvSet(`full:${id}`, full);
  const row = { by: me() || 'Someone', caption, date, thumb, at: Date.now() };
  st.photos[id] = { id, ...row };
  send(C.setFields(`photoFull/${id}`, { data: full }));
  send(C.setFields(`photos/${id}`, row, true));
  return id;
}
export const removeDiaryPhoto = (id) => hide('photos', id);
export async function fullPhoto(id) {
  const have = await kvGet(`full:${id}`);
  if (have) return have;
  if (!C.ready()) return null;
  const d = await C.getDoc(`photoFull/${id}`).catch(() => null);
  if (d && d.data) kvSet(`full:${id}`, d.data);
  return d ? d.data : null;
}

/* ---------- sending and checking ---------- */
function send(op) {
  outbox.push(op);
  kvSet('outbox', outbox);
  persist();
  changed();
  if (C.ready()) sync();
}

let busy = null;
export function sync() {
  if (!C.ready()) return Promise.resolve();
  if (busy) return busy.then(() => (outbox.length ? sync() : undefined));
  busy = run().finally(() => { busy = null; });
  return busy;
}

async function run() {
  const before = state;
  try {
    while (outbox.length) {
      try {
        await C.commit(outbox[0]);
      } catch (e) {
        if (!e.status || e.status >= 500 || e.status === 429) throw e;
        console.warn('Dropped a change the database would not take', e.status);
      }
      outbox.shift();
      kvSet('outbox', outbox);
    }
    if (await pull()) { persist(); changed(); }
    state = 'ok';
  } catch (e) {
    state = !navigator.onLine || !e.status ? 'offline' : 'error';
    if (e.status) console.warn('Family sharing problem', e.status);
  }
  if (state !== before) changed();
}

async function pull() {
  const meta = await C.getDoc('state/meta');
  const rev = meta ? meta.rev : 0;
  if (rev === st.rev) return false;
  // Everything is asked for at once, so a new message arrives after two quick trips, not three.
  // Look back a minute to catch anything saved at the same moment as the last check.
  const colls = ['messages', 'shouts', 'photos', 'plans', 'money', 'ideas', 'tix'];
  const [docs, got] = await Promise.all([
    Promise.all(['ready', 'times', 'votes', 'apps', 'seen', 'park'].map((d) => C.getDoc(`state/${d}`))),
    Promise.all(colls.map((c) => C.changedSince(c, Math.max(0, (st.since[c] || 0) - 60000))))
  ]);
  const [r, t, v, a, sn, pk] = docs;
  st.park = pk || {};
  // Keep this phone's own newer "seen" time if it has not reached the database yet.
  st.seen = Object.fromEntries([...new Set([...Object.keys(sn || {}), ...Object.keys(st.seen || {})])].map((k) => [k, Math.max((sn || {})[k] || 0, (st.seen || {})[k] || 0)]));
  st.apps = a || {};
  st.ready = r || {};
  st.times = Object.fromEntries(Object.entries(t || {}).map(([k, s]) => { try { return [k, JSON.parse(s)]; } catch { return [k, null]; } }).filter(([, x]) => x));
  st.votes = v || {};
  colls.forEach((coll, i) => got[i].forEach((x) => { st[coll][x.id] = x; st.since[coll] = Math.max(st.since[coll] || 0, x.ts || 0); }));
  st.rev = rev;
  return true;
}

// Called once the trip is unlocked.
export async function start(trip) {
  const saved = await kvGet('cloud');
  if (saved && saved.since) st = { ...EMPTY(), ...saved };
  outbox = (await kvGet('outbox')) || [];
  if (!C.init(trip)) return;
  state = navigator.onLine ? 'connecting' : 'offline';
  const tick = () => { if (document.visibilityState === 'visible') sync(); };
  const fromAlert = () => { if (document.visibilityState === 'visible') takePushed().finally(() => sync()); };
  if (!timer) {
    timer = setInterval(tick, 15000);
    document.addEventListener('visibilitychange', fromAlert);
    window.addEventListener('online', tick);
    // The service worker says an alert just came in: show it and check straight away.
    if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.pushed) fromAlert(); });
  }
  await takePushed();
  sync();
}
