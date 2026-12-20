// Sends the family's phone notifications (runs on Google's servers in Tokyo):
//  - each morning plan time, 10 minutes before (for example "5:50am: Backpacks packed")
//  - each Disney fast pass buy time, 5 minutes before (the app saves the times in state/park <date>.m.remind)
//  - new family messages, to everyone except the person who wrote it
//  - new private chat messages, only to the other people in that chat
// Phones sign up for notifications in the app; their sign-ups are saved under trips/<trip>/push.
// The morning plan comes from trips/<trip>/state/schedule, with any parent changes from state/times.
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { setGlobalOptions } = require('firebase-functions/v2');
const admin = require('firebase-admin');
const webpush = require('web-push');

admin.initializeApp();
const db = admin.firestore();
setGlobalOptions({ region: 'asia-northeast1', maxInstances: 2, memory: '256MiB' });

const AHEAD = 10 * 60 * 1000;
// Shown in the app's Settings so parents can see the sender on Google's servers is up to date.
const SENDER = '2026-12-20';
const FP_AHEAD = 5 * 60 * 1000;

// The keys that prove notifications come from us. Made once and kept where phones can't read them.
async function setup() {
  const ref = db.doc('server/vapid');
  let k = (await ref.get()).data();
  if (!k) { k = webpush.generateVAPIDKeys(); await ref.set(k); }
  webpush.setVapidDetails('https://xcloutapp.github.io/japan-trip-app/', k.publicKey, k.privateKey);
  return k;
}

// "5:50am" on "2026-12-18" at UTC+9 -> milliseconds.
function toMs(date, time, offset) {
  const t = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(String(time).trim());
  if (!t) return NaN;
  let h = Number(t[1]) % 12;
  if (t[3].toLowerCase() === 'pm') h += 12;
  const [y, mo, d] = date.split('-').map(Number);
  return Date.UTC(y, mo - 1, d, h, Number(t[2])) - offset * 3600 * 1000;
}

async function sendAll(trip, note, skipWho, kind, onlyWho) {
  const subs = await trip.collection('push').get();
  const body = JSON.stringify(note);
  await Promise.all(subs.docs.map(async (doc) => {
    const p = doc.data();
    if (skipWho && p.who === skipWho) return;
    if (onlyWho && !onlyWho.includes(p.who)) return; // a private chat: only the people in it
    if (kind && p[kind] === false) return; // this phone switched that kind of alert off
    try {
      await webpush.sendNotification(JSON.parse(p.sub), body, { TTL: 900, urgency: 'high' });
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await doc.ref.delete(); // that phone turned them off
      else console.warn('push failed', e.statusCode || e.message);
    }
  }));
}

exports.reminders = onSchedule({ schedule: 'every 1 minutes', timeZone: 'Asia/Tokyo' }, async () => {
  const k = await setup();
  const now = Date.now();
  for (const trip of await db.collection('trips').listDocuments()) {
    const state = trip.collection('state');
    const push = await state.doc('push').get();
    if (!push.exists || push.data().publicKey !== k.publicKey || push.data().sender !== SENDER) await state.doc('push').set({ publicKey: k.publicKey, sender: SENDER });
    const sched = (await state.doc('schedule').get()).data();
    if (!sched || now < toMs(sched.start, '12:00am', 14) || now > toMs(sched.end, '11:59pm', -12)) continue;
    const changes = (await state.doc('times').get()).data() || {};
    const sentRef = state.doc('sent');
    const sent = (await sentRef.get()).data() || {};
    const due = [];
    for (const m of sched.mornings) {
      let times = m.times;
      if (changes[m.date]) { try { times = JSON.parse(changes[m.date]); } catch { /* keep the plan */ } }
      for (const t of times) {
        const at = toMs(m.date, t.time, m.offset);
        const key = `${m.date} ${t.time} ${t.title}`.replace(/[.\/]/g, ' ');
        if (now >= at - AHEAD && now < at && !sent[key]) due.push({ key, t, date: m.date });
      }
    }
    // Disney fast passes: [{ id, n: ride name, t: 'HH:MM' Japan time }] per park day.
    const parkDays = (await state.doc('park').get()).data() || {};
    for (const [date, day] of Object.entries(parkDays)) {
      let list = [];
      try { list = JSON.parse((day && day.m && day.m.remind) || '[]'); } catch { /* none */ }
      for (const r of list) {
        const [h, mi] = String(r.t).split(':').map(Number);
        const [y, mo, dd] = date.split('-').map(Number);
        const at = Date.UTC(y, mo - 1, dd, h, mi) - 9 * 3600 * 1000;
        const key = `fp ${date} ${r.id} ${r.t}`.replace(/[.\/:]/g, ' ');
        if (now >= at - FP_AHEAD && now < at && !sent[key]) {
          const t12 = `${h % 12 || 12}:${String(mi).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`;
          await sendAll(trip, { title: `🎟 Buy ${r.n} fast pass at ${t12}`, body: 'In 5 minutes. Tokyo Disney Resort app › Disney Premier Access. Tick all our tickets and pick the earliest time, then tap "I bought it" in our app.', url: `#/disney/${date}`, tag: key }, null, 'remind');
          await sentRef.set({ [key]: now }, { merge: true });
        }
      }
    }
    for (const d of due) {
      await sendAll(trip, { title: `${d.t.time}: ${d.t.title}`, body: d.t.detail ? `In 10 minutes. ${d.t.detail}` : 'In 10 minutes.', url: `#/morning/${d.date}`, tag: d.key }, null, 'remind');
      await sentRef.set({ [d.key]: now }, { merge: true });
    }
  }
});

// Alerts look like iPhone Messages: one person -> title is their name and the body is the message;
// a group or the whole family -> title is the group and the body starts with who wrote it.
// Each message gets its own alert (they don't replace each other), with the whole message in it.
exports.newMessage = onDocumentCreated('trips/{trip}/messages/{id}', async (event) => {
  const m = event.data && event.data.data();
  if (!m || !m.text) return;
  await setup();
  const trip = db.collection('trips').doc(event.params.trip);
  const from = m.from || 'Someone';
  const isPrivate = Array.isArray(m.to) && m.to.length && m.chat;
  let words = String(isPrivate ? (m.body || '') : m.text);
  if (m.pic) words = words && words !== '📷 Picture' ? `📷 ${words}` : '📷 Picture';
  if (words.length > 1000) words = `${words.slice(0, 997)}…`;
  const tag = `m-${event.params.id}`;
  // A copy of the message rides along with the alert, so the app can show it the moment the
  // alert is tapped, before it has checked the database. Pictures are fetched later.
  const copy = (note) => {
    const msg = { id: event.params.id, from, at: Number(m.at) || Date.now(), text: String(m.text || '') };
    if (isPrivate) Object.assign(msg, { to: m.to, chat: m.chat, body: String(m.body || ''), ...(m.group ? { group: m.group } : {}) });
    const withMsg = { ...note, msg };
    return Buffer.byteLength(JSON.stringify(withMsg)) < 3000 && !m.pic ? withMsg : note;
  };
  if (isPrivate) {
    const others = m.to.filter((n) => n !== from);
    const one = others.length === 1;
    const title = one ? from : (m.group || [from, ...others].join(', '));
    await sendAll(trip, copy({ title, body: one ? words : `${from}: ${words}`, url: `#/chat/${m.chat}`, tag }), m.from, 'chat', m.to);
    return;
  }
  await sendAll(trip, copy({ title: 'Everyone', body: `${from}: ${words}`, url: '#/chat/family', tag }), m.from, 'chat');
});
