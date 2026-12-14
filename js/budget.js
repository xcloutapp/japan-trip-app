// Trip money (parents only): everything we've bought, what is still to pay, and who owes who.
// The costs live in the locked trip data (trip.json "budget"). Parents can add costs, mark bills
// paid and record payments between families; those are shared through the family database.
// Shared costs are split per person, then added up by family.
import * as S from './shared.js';

const B = (T) => T.budget || { rate: 100, items: [] };
const fam = (T) => {
  const out = {};
  T.travellers.forEach((p) => { (out[p.family] = out[p.family] || []).push(p.name); });
  return out; // { Clout: [...5], Orr: [...3] }
};
const famName = (f) => `${f}s`;
const famOf = (T, name) => (T.travellers.find((p) => p.name === name) || {}).family;

const yenS = (n) => `¥${Math.round(n).toLocaleString('en-AU')}`;
const audS = (T, n) => `A$${Math.round(n / B(T).rate).toLocaleString('en-AU')}`;

const COLORS = {
  Clout: { bg: '#DCE9FB', ink: '#164F9C', bar: '#1E6FD9' },
  Orr: { bg: '#FDEBD8', ink: '#8A4200', bar: '#F08A24' }
};
const col = (f) => COLORS[f] || { bg: '#EEF1F7', ink: '#14213D', bar: '#4A5875' };

/* ---------- the numbers ---------- */
// Every cost, with the parents' changes from the family database applied.
export function costs(T) {
  const b = B(T);
  const extra = S.money();
  const markedPaid = new Set(extra.filter((m) => m.type === 'paid').map((m) => m.item));
  const newAmt = {}; extra.filter((m) => m.type === 'amount').forEach((m) => { newAmt[m.item] = m; }); // the latest change wins
  const fromTrip = b.items.map((it) => {
    const was = it.yen != null ? it.yen : Math.round((it.aud || 0) * b.rate);
    const yen = newAmt[it.id] ? newAmt[it.id].yen : was;
    let paid = it.paid === true ? yen : Math.min(it.paidYen || 0, yen);
    if (markedPaid.has(it.id)) paid = yen;
    return { ...it, yen, paidAmt: paid, ...(newAmt[it.id] ? { wasYen: was, amtBy: newAmt[it.id].by, est: false } : {}) };
  });
  const added = extra.filter((m) => m.type === 'cost').map((m) => {
    const yen = newAmt[m.id] ? newAmt[m.id].yen : m.yen;
    return {
      id: m.id, added: true, group: 'Added by parents', kind: m.kind || 'other', cat: m.kind || 'other', title: m.title, yen, payer: m.payer,
      for: m.for || 'all', due: m.due || '', paidAmt: m.paid || markedPaid.has(m.id) ? yen : 0, note: `Added by ${m.by}`,
      ...(newAmt[m.id] ? { wasYen: m.yen, amtBy: newAmt[m.id].by } : {})
    };
  });
  return [...fromTrip, ...added];
}

// Who each cost is for, in yen per person.
function split(T, it, amount) {
  const f = fam(T);
  const out = {};
  if (it.split) {
    const total = Object.values(it.split).reduce((a, b) => a + b, 0) || 1;
    Object.entries(it.split).forEach(([n, v]) => { out[n] = amount * v / total; });
    return out;
  }
  const who = it.for === 'all' || !it.for ? T.travellers.map((p) => p.name) : f[it.for] || [];
  who.forEach((n) => { out[n] = amount / who.length; });
  return out;
}

export function numbers(T) {
  const list = costs(T);
  const f = fam(T);
  const fams = Object.keys(f);
  const per = {}; T.travellers.forEach((p) => { per[p.name] = { shared: 0, own: 0, total: 0, paidShare: 0 }; });
  const paidBy = {}; const willPay = {};
  let total = 0; let paid = 0;
  list.forEach((it) => {
    total += it.yen; paid += it.paidAmt;
    const whole = split(T, it, it.yen);
    const done = split(T, it, it.paidAmt);
    Object.entries(whole).forEach(([n, v]) => {
      if (!per[n]) return;
      per[n].total += v;
      if (it.for === 'all' && !it.split) per[n].shared += v; else per[n].own += v;
    });
    Object.entries(done).forEach(([n, v]) => { if (per[n]) per[n].paidShare += v; });
    const pf = famOf(T, it.payer) || fams[0];
    paidBy[it.payer] = (paidBy[it.payer] || 0) + it.paidAmt;
    willPay[pf] = (willPay[pf] || 0) + it.yen;
  });
  const famTotal = {}; const famPaidShare = {}; const famPaid = {};
  fams.forEach((x) => {
    famTotal[x] = f[x].reduce((a, n) => a + per[n].total, 0);
    famPaidShare[x] = f[x].reduce((a, n) => a + per[n].paidShare, 0);
    famPaid[x] = Object.entries(paidBy).filter(([n]) => famOf(T, n) === x).reduce((a, [, v]) => a + v, 0);
  });
  // Payments between families (recorded by a parent) move the balance.
  const pays = S.money().filter((m) => m.type === 'payment');
  const moved = {}; fams.forEach((x) => { moved[x] = 0; });
  pays.forEach((p) => { moved[p.from] = (moved[p.from] || 0) + p.yen; moved[p.to] = (moved[p.to] || 0) - p.yen; });
  // Positive = the family is owed money.
  const nowBal = {}; const endBal = {};
  fams.forEach((x) => {
    nowBal[x] = famPaid[x] - famPaidShare[x] + moved[x];
    endBal[x] = (willPay[x] || 0) - famTotal[x] + moved[x];
  });
  return { list, per, fams, f, total, paid, due: total - paid, paidBy, famTotal, famPaid, nowBal, endBal, pays };
}

// "Orrs pay Clouts A$…" for two families.
function settle(n, bal) {
  const debtor = n.fams.find((x) => bal[x] < -0.5);
  const creditor = n.fams.find((x) => bal[x] > 0.5);
  if (!debtor || !creditor) return null;
  const amount = Math.min(-bal[debtor], bal[creditor]);
  const top = Object.entries(n.paidBy).filter(([p]) => n.f[creditor].includes(p)).sort((a, b) => b[1] - a[1])[0];
  return { from: debtor, to: creditor, yen: amount, toName: top ? top[0] : famName(creditor) };
}

/* ---------- pictures ---------- */
const HOTEL_TINT = '#EEF1F7';
function pic(ctx, kind, size = 46) {
  const { I } = ctx;
  if (kind === 'hotel') return `<span class="tile" style="width:${size}px;height:${size}px;background:${HOTEL_TINT}">${I.hotel(Math.round(size * 0.66))}</span>`;
  if (kind === 'parking') return I.kindTile('car', size);
  if (kind === 'insurance') return `<span class="tile" style="width:${size}px;height:${size}px;background:#E4F2EA">${I.shield(Math.round(size * 0.66))}</span>`;
  if (kind === 'food') return `<span class="tile" style="width:${size}px;height:${size}px;background:#FDE7E4">${I.food(Math.round(size * 0.66))}</span>`;
  if (kind === 'other') return `<span class="tile" style="width:${size}px;height:${size}px;background:#FFF3C4">${I.coins(Math.round(size * 0.66))}</span>`;
  return I.kindTile(kind, size);
}
const pill = (cls, text) => `<span class="m-pill ${cls}">${text}</span>`;
const forPill = (it) => (it.for === 'all' || !it.for ? pill('m-all', 'Split 8 ways') : pill(it.for === 'Clout' ? 'm-cl' : 'm-or', `${famName(it.for)} only`));
const estPill = (it) => (it.est ? pill('m-est', 'est.') : '');
const statusPill = (it) => (it.paidAmt >= it.yen ? pill('m-paid', 'Paid') : it.paidAmt > 0 ? pill('m-paid', 'Part paid') : pill('m-due', 'To pay'));

// What each family's share of a cost is, and the payments that say a family has paid theirs.
function famShares(T, it) {
  const per = split(T, it, it.yen);
  const out = {};
  T.travellers.forEach((p) => { out[p.family] = (out[p.family] || 0) + (per[p.name] || 0); });
  return out;
}
const sharePays = (id) => S.money().filter((m) => m.type === 'payment' && m.item === id);
const catOf = (x) => x.cat || x.kind || 'other';
const CAT = { plane: 'Flights', hotel: 'Hotels', bullet: 'Trains', van: 'Vans', ticket: 'Park tickets', parking: 'Parking', insurance: 'Insurance', food: 'Food and fun', other: 'Other' };

function costRow(ctx, T, it) {
  const { esc } = ctx;
  const sp = sharePays(it.id);
  const part = it.paidAmt > 0 && it.paidAmt < it.yen ? `${audS(T, it.paidAmt)} paid · ${audS(T, it.yen - it.paidAmt)} to come` : '';
  const who = it.paidAmt >= it.yen ? `Paid by ${esc(it.payer)}` : it.payer ? `${esc(it.payer)} pays` : '';
  return `<a class="card m-row m-link" href="#/budget/it-${esc(it.id)}">${pic(ctx, it.kind)}
    <div class="grow" style="min-width:0"><p class="m-t">${esc(it.title)}</p>
      <p class="sub">${[who, part, it.note ? esc(it.note) : ''].filter(Boolean).join(' · ')}</p>
      <div class="m-pills">${statusPill(it)}${forPill(it)}${estPill(it)}${it.wasYen != null ? pill('m-cl', 'Amount changed') : ''}${sp.map((m) => pill('m-paid', `${famName(m.from)} paid share`)).join('')}${it.receipts && it.receipts.length ? `<span class="m-pill m-rc">Receipt${it.receipts.length > 1 ? 's' : ''}</span>` : ''}</div></div>
    <div class="m-amt"><b>${audS(T, it.yen)}</b><small>${yenS(it.yen)}</small></div></a>`;
}

/* ---------- screens ---------- */
let filter = 'all';
let formOpen = false;

export function budgetScreen(ctx, arg) {
  const { T, header, I } = ctx;
  if (!S.parent()) {
    return `<div class="screen">${header('Trip money', 'For parents only.', '#15805A')}
      <div class="note note-yellow">${I.lock(36)}<div class="grow"><p class="title">Parent mode is off</p><p>Turn on parent mode with the parent PIN to see the trip money.</p></div></div>
      <div class="section"><a class="btn ink" href="#/parent">${I.lock(20)} Parent mode</a></div><div class="end-space"></div></div>`;
  }
  if (!T.budget) return `<div class="screen">${header('Trip money', '', '#15805A')}<p class="empty">No costs loaded yet.</p></div>`;
  if (arg !== lastArg) { editOpen = false; lastArg = arg; }
  if (arg === 'all') return allScreen(ctx);
  if (arg === 'due') return dueScreen(ctx);
  if (arg === 'owes') return owesScreen(ctx);
  if (arg === 'add') return addScreen(ctx);
  if (arg === 'receipts') return receiptsScreen(ctx);
  if (arg && arg.startsWith('rc-')) return receiptScreen(ctx, arg.slice(3));
  if (arg && arg.startsWith('it-')) return itemScreen(ctx, arg.slice(3));
  if (arg && arg.startsWith('cat-')) return allScreen(ctx, arg.slice(4));
  return homeScreen(ctx);
}

function homeScreen(ctx) {
  const { T, header, esc, fmt, I } = ctx;
  const n = numbers(T);
  const est = n.list.some((x) => x.est);
  const now = settle(n, n.nowBal);
  const pct = n.total ? Math.round(n.paid / n.total * 100) : 0;
  const next = n.list.filter((x) => x.paidAmt < x.yen).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).slice(0, 2);
  const groups = {};
  n.list.forEach((x) => { const g = catOf(x); (groups[g] = groups[g] || { yen: 0, est: false, kind: x.kind }); groups[g].yen += x.yen; groups[g].est = groups[g].est || !!x.est; });
  const payers = [...new Set(n.list.filter((x) => x.paidAmt > 0).map((x) => x.payer))];
  return `<div class="screen">
    ${header('Trip money', 'What we have spent, what is still to pay, and who owes who.', '#15805A')}
    <div class="section"><div class="card pad stack">
      <p class="eyebrow">Whole trip, all 8 of us</p>
      <div><p class="m-big">${audS(T, n.total)} ${est ? pill('m-est', 'some est.') : ''}</p><p class="m-yen">${yenS(n.total)}</p></div>
      <div class="m-bar" role="img" aria-label="${pct}% paid"><span style="width:${pct}%"></span></div>
      <div class="m-two">
        <a href="#/budget/all" class="m-box m-box-paid"><b>Paid${payers.length === 1 ? ` (all by ${esc(payers[0])})` : ''}</b><strong>${audS(T, n.paid)}</strong><small>${yenS(n.paid)}</small></a>
        <a href="#/budget/due" class="m-box m-box-due"><b>Still to pay</b><strong>${audS(T, n.due)}</strong><small>${yenS(n.due)}</small></a>
      </div>
    </div></div>
    <div class="section"><a class="card pad stack card-link-block" href="#/budget/owes">
      <p class="eyebrow">Who owes who</p>
      ${now ? `<div class="m-owe">${avatar(now.from[0], now.from)}<div class="grow" style="text-align:center"><p class="m-owe-amt">${audS(T, now.yen)}</p><p class="sub" style="margin:0">${yenS(now.yen)} · for what's paid so far</p></div>${avatar(now.toName[0], famOf(T, now.toName) || now.to)}</div>
        <p class="sub" style="margin:0"><b>${famName(now.from)} pay ${esc(now.toName)}</b></p>` : '<p class="title">All square right now</p>'}
      <p class="m-soft">Clouts (5) come to <b>${audS(T, n.famTotal.Clout || 0)}</b>, Orrs (3) to <b>${audS(T, n.famTotal.Orr || 0)}</b>. Tap to see each person.</p>
    </a></div>
    ${next.length ? `<div class="section"><p class="section-title">Pay next</p><div class="stack tight">${next.map((x) => `<a class="card m-row" href="#/budget/it-${esc(x.id)}">${pic(ctx, x.kind, 42)}<div class="grow"><p class="m-t">${esc(x.title)}</p><p class="sub"${x.urgent ? ' style="color:#B3261E;font-weight:700"' : ''}>${x.due ? `${fmt(x.due)}${x.dueText ? `, ${esc(x.dueText[0].toLowerCase() + x.dueText.slice(1))}` : ''}` : 'No date yet'}</p></div><div class="m-amt"><b>${yenS(x.yen - x.paidAmt)}</b><small>${audS(T, x.yen - x.paidAmt)}</small></div></a>`).join('')}</div></div>` : ''}
    <div class="section"><p class="section-title">Where the money goes</p><div class="m-grid">
      ${Object.entries(groups).map(([g, v]) => `<a class="card m-tile" href="#/budget/cat-${esc(g)}">${pic(ctx, v.kind, 40)}<span class="m-t">${CAT[g] || g}</span><b>${audS(T, v.yen)} ${v.est ? '<span class="m-est-t">est.</span>' : ''}</b><small>${yenS(v.yen)}</small></a>`).join('')}
    </div></div>
    <div class="section"><a class="card card-link" href="#/budget/receipts">${I.ticket(36)}<span class="grow"><span class="title" style="display:block">Receipts</span><span class="sub" style="display:block">${n.list.filter((x) => x.receipts && x.receipts.length).length} of ${n.list.filter((x) => x.paidAmt > 0).length} paid costs have a receipt. Show them if there is a problem.</span></span>${I.chevron()}</a></div>
    <div class="section"><a class="btn" style="background:#15805A" href="#/budget/add">+ Add a cost</a></div>
    <p class="small-print">Purple "est." means a guess until we have the receipt. ¥${B(T).rate.toFixed(1)} = A$1 (${esc(B(T).rateNote || 'fixed rate')}).</p>
    <div class="end-space"></div>
  </div>`;
}

/* ---------- receipts ---------- */
function receiptsScreen(ctx) {
  const { T, header, esc } = ctx;
  const n = numbers(T);
  const have = n.list.filter((x) => x.receipts && x.receipts.length);
  const missing = n.list.filter((x) => x.paidAmt > 0 && !(x.receipts && x.receipts.length));
  const row = (x, link) => `<${link ? `a href="#/budget/rc-${esc(x.id)}"` : `a href="#/budget/it-${esc(x.id)}"`} class="card m-row">${pic(ctx, x.kind, 42)}<div class="grow"><p class="m-t">${esc(x.title)}</p><p class="sub">${link ? `${x.receipts.length} receipt${x.receipts.length > 1 ? 's' : ''} · tap to show` : 'No receipt in the app yet'}</p></div><div class="m-amt"><b>${audS(T, x.yen)}</b><small>${yenS(x.yen)}</small></div></a>`;
  return `<div class="screen">
    ${header('Receipts', 'Proof of what we paid, to show if there is ever a problem. They work with no internet.', '#15805A')}
    ${have.length ? `<div class="section"><p class="section-title">Receipts we have</p><div class="stack tight">${have.map((x) => row(x, true)).join('')}</div></div>` : ''}
    ${missing.length ? `<div class="section"><p class="section-title">Paid, but no receipt here yet</p><div class="stack tight">${missing.map((x) => row(x, false)).join('')}</div><p class="small-print">Send Claude the receipt (email or download) and it gets added here.</p></div>` : ''}
    <div class="end-space"></div>
  </div>`;
}
function receiptScreen(ctx, id) {
  const { T, header, esc } = ctx;
  const x = numbers(T).list.find((y) => y.id === id);
  if (!x || !x.receipts) return `<div class="screen">${header('Receipt', '', '#15805A')}<p class="empty">No receipt for this one yet.</p></div>`;
  return `<div class="screen">
    ${header(esc(x.title), `${yenS(x.yen)} · ${audS(T, x.yen)}${x.note ? ` · ${esc(x.note)}` : ''}`, '#15805A')}
    <div class="section stack">${x.receipts.map((r) => `<figure class="card ticket-pic"><img data-file="${esc(r.src)}" data-zoom alt="${esc(r.label)}"><figcaption>${esc(r.label)}<br><small>Tap to make it bigger.</small></figcaption></figure>`).join('')}</div>
    <div class="end-space"></div>
  </div>`;
}

/* ---------- one payment: see it, its receipts, change it ---------- */
let editOpen = false;
let lastArg = null;
function itemScreen(ctx, id) {
  const { T, header, esc, fmt } = ctx;
  const n = numbers(T);
  const x = n.list.find((y) => y.id === id);
  if (!x) return `<div class="screen">${header('Payment', '', '#15805A')}<p class="empty">Can't find this one.</p></div>`;
  const shares = famShares(T, x);
  const payerFam = famOf(T, x.payer);
  const pays = sharePays(x.id);
  const marked = S.money().find((m) => m.type === 'paid' && m.item === x.id);
  const amt = [...S.money()].reverse().find((m) => m.type === 'amount' && m.item === x.id);
  const line = (k, v) => `<div class="m-kv"><span>${k}</span><b>${v}</b></div>`;
  const famRows = Object.entries(shares).filter(([f, v]) => v > 0.5 && f !== payerFam).map(([f, v]) => {
    const done = pays.filter((m) => m.from === f);
    return `<div class="card pad stack tight" style="background:${col(f).bg};box-shadow:none">
      <div class="row"><p class="title grow" style="color:${col(f).ink}">${famName(f)}' share</p><div class="m-amt" style="color:${col(f).ink}"><b>${audS(T, v)}</b><small style="color:${col(f).ink}">${yenS(v)}</small></div></div>
      ${done.length ? done.map((m) => `<div class="row"><p class="sub grow" style="margin:0;color:${col(f).ink}">✓ Paid back ${audS(T, m.yen)} · marked by ${esc(m.by)}</p><button type="button" class="link-btn" data-bremove="${m.id}">Undo</button></div>`).join('')
    : `<button type="button" class="btn" style="background:${col(f).bar};margin:0" data-bshare="${esc(f)}|${Math.round(v)}">${famName(f)} paid their share</button>
       <p class="sub" style="margin:0;color:${col(f).ink}">Tap when the ${famName(f)} have paid ${esc(x.payer || 'the payer')} back for this. It comes off what they owe.</p>`}
    </div>`;
  }).join('');
  return `<div class="screen">
    ${header(esc(x.title), `${audS(T, x.yen)} · ${yenS(x.yen)}`, '#15805A')}
    <div class="section"><div class="card pad stack tight">
      <div class="row">${pic(ctx, x.kind, 46)}<div class="m-pills grow">${statusPill(x)}${forPill(x)}${estPill(x)}</div></div>
      ${line('Amount', `${audS(T, x.yen)} · ${yenS(x.yen)}`)}
      ${x.wasYen != null ? line('Was', `${audS(T, x.wasYen)} · ${yenS(x.wasYen)} (changed by ${esc(x.amtBy || 'a parent')})`) : ''}
      ${line(x.paidAmt >= x.yen ? 'Paid by' : 'Who pays', esc(x.payer || '?'))}
      ${x.paidAmt > 0 && x.paidAmt < x.yen ? line('Paid so far', `${audS(T, x.paidAmt)} · ${yenS(x.paidAmt)}`) : ''}
      ${x.paidAmt < x.yen && x.due ? line('Due', `${fmt(x.due)}`) : ''}
      ${line('Category', esc(CAT[catOf(x)] || catOf(x)))}
      ${x.note ? `<p class="sub" style="margin:0">${esc(x.note)}</p>` : ''}
    </div></div>
    ${famRows ? `<div class="section"><p class="section-title">Paying ${esc(x.payer || '')} back</p><div class="stack tight">${famRows}</div></div>` : ''}
    <div class="section"><p class="section-title">Receipts and bank screenshots</p>
      ${x.receipts && x.receipts.length ? `<div class="stack">${x.receipts.map((r) => `<figure class="card ticket-pic"><img data-file="${esc(r.src)}" data-zoom alt="${esc(r.label)}"><figcaption>${esc(r.label)}<br><small>Tap to make it bigger.</small></figcaption></figure>`).join('')}</div>`
    : '<p class="empty" style="padding:0">None in the app yet. Send Claude the receipt or a bank screenshot and it gets added here.</p>'}
    </div>
    <div class="section"><p class="section-title">Change it</p><div class="stack tight">
      ${editOpen ? `<form class="card pad stack tight" id="bamtform"><label class="title" for="bnewamt">New amount</label>
        <div class="m-cur" role="group" aria-label="Currency"><label class="chip-radio"><input type="radio" name="cur" value="aud" checked><span>A$</span></label><label class="chip-radio"><input type="radio" name="cur" value="yen"><span>¥</span></label></div>
        <input id="bnewamt" name="amt" class="text-input" inputmode="decimal" required placeholder="${(x.yen / B(T).rate).toFixed(2)}">
        <p class="sub" style="margin:0">Saved in yen at ¥${B(T).rate.toFixed(1)} = A$1. Everyone's share updates.</p>
        <button class="btn" style="background:#15805A;margin:0" type="submit">Save amount</button>
        <button class="btn ink" style="margin:0" type="button" data-bedit="0">Cancel</button></form>`
    : `<button type="button" class="btn ink" style="margin:0" data-bedit="1">Change the amount</button>`}
      ${amt ? `<button type="button" class="link-btn" data-bremove="${amt.id}">Undo the amount change</button>` : ''}
      ${x.paidAmt < x.yen ? `<button type="button" class="btn" style="background:#15805A;margin:0" data-bpaid="${esc(x.id)}">Mark as paid</button>` : marked ? `<button type="button" class="link-btn" data-bremove="${marked.id}">Undo "paid"</button>` : ''}
      ${x.added ? `<button type="button" class="link-btn m-remove" data-bremove="${esc(x.id)}" data-bback="1">Remove this cost</button>` : ''}
    </div></div>
    <div class="end-space"></div>
  </div>`;
}

const avatar = (letter, family) => `<span class="m-av" style="background:${col(family).bg};color:${col(family).bar === '#F08A24' ? '#B35A00' : col(family).bar}">${letter}</span>`;

function allScreen(ctx, cat) {
  const { T, header } = ctx;
  const n = numbers(T);
  if (cat) n.list = n.list.filter((x) => catOf(x) === cat);
  const sum = n.list.reduce((a, x) => a + x.yen, 0);
  const keep = (x) => filter === 'all' || (filter === 'paid' && x.paidAmt > 0) || (filter === 'due' && x.paidAmt < x.yen) || (filter === 'est' && x.est);
  const groups = [];
  n.list.filter(keep).forEach((x) => { let g = groups.find((y) => y.name === x.group); if (!g) groups.push(g = { name: x.group, items: [] }); g.items.push(x); });
  const chip = (id, label) => `<button type="button" class="chip" data-bfilter="${id}" aria-pressed="${filter === id}">${label}</button>`;
  return `<div class="screen">
    ${header(cat ? ctx.esc(CAT[cat] || cat) : "Everything we've bought", `${n.list.length} thing${n.list.length === 1 ? '' : 's'} · ${audS(T, sum)} · ${yenS(sum)}. Tap one to see it or change it.`, '#15805A')}
    <div class="chips">${chip('all', 'All')}${chip('paid', 'Paid')}${chip('due', 'To pay')}${chip('est', 'Guessed')}</div>
    ${groups.map((g) => `<div class="section"><p class="section-title">${ctx.esc(g.name)}</p><div class="stack tight">${g.items.map((x) => costRow(ctx, T, x)).join('')}</div></div>`).join('') || '<p class="empty">Nothing here.</p>'}
    <div class="end-space"></div>
  </div>`;
}

function dueScreen(ctx) {
  const { T, header, esc, parse } = ctx;
  const n = numbers(T);
  const due = n.list.filter((x) => x.paidAmt < x.yen).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'));
  const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const DAY = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  return `<div class="screen">
    ${header('Still to pay', `${audS(T, n.due)} (${yenS(n.due)}) over ${due.length} payments, soonest first.`, '#C25E00')}
    <div class="section stack">
    ${due.map((x) => { const d = x.due ? parse(x.due) : null; const left = x.yen - x.paidAmt; return `<div class="m-day">
      <div class="m-date">${d ? `<b>${d.getDate()}</b><small>${MON[d.getMonth()]} ${DAY[d.getDay()]}</small>` : '<small>NO DATE</small>'}</div>
      <div class="card pad grow stack tight"${x.urgent ? ' style="border:2px solid #E0574B"' : ''}>
        <div class="row" style="align-items:flex-start"><a class="m-t grow m-tlink" href="#/budget/it-${esc(x.id)}">${esc(x.title)}</a><div class="m-amt"><b>${yenS(left)}</b><small>${audS(T, left)}</small></div></div>
        ${x.dueText ? `<p class="sub" style="margin:0;${x.urgent ? 'color:#B3261E;font-weight:700' : ''}">${esc(x.dueText)}</p>` : ''}
        ${x.note ? `<p class="sub" style="margin:0">${esc(x.note)}</p>` : ''}
        <p class="sub" style="margin:0">${x.payer ? `${esc(x.payer)} pays` : ''}</p>
        <div class="m-pills">${x.est ? pill('m-est', 'amount est.') : ''}${x.dueEst ? pill('m-est', 'date est.') : ''}</div>
        <button type="button" class="m-mark" data-bpaid="${esc(x.id)}">Mark as paid</button>
      </div></div>`; }).join('') || '<p class="empty">Everything is paid. Nice.</p>'}
    </div>
    ${S.money().filter((m) => m.type === 'paid').length ? `<div class="section"><p class="section-title">Marked paid in the app</p><div class="stack tight">${S.money().filter((m) => m.type === 'paid').map((m) => { const it = n.list.find((x) => x.id === m.item); return `<div class="card m-row"><div class="grow"><p class="m-t">${esc(it ? it.title : 'A cost')}</p><p class="sub">Marked by ${esc(m.by)}</p></div><button type="button" class="link-btn" data-bremove="${m.id}">Undo</button></div>`; }).join('')}</div></div>` : ''}
    <div class="end-space"></div>
  </div>`;
}

function owesScreen(ctx) {
  const { T, header, esc } = ctx;
  const n = numbers(T);
  const now = settle(n, n.nowBal);
  const end = settle(n, n.endBal);
  const sharedEach = T.travellers.length ? n.per[T.travellers[0].name].shared : 0;
  const person = (p) => { const x = n.per[p.name]; return `<div class="m-person">${avatar(p.name[0], p.family)}<div class="grow"><p class="m-t">${esc(p.name)}</p><p class="sub" style="margin:0">Shared ${audS(T, x.shared)} + own ${audS(T, x.own)}</p></div><div class="m-amt"><b>${audS(T, x.total)}</b><small>${yenS(x.total)}</small></div></div>`; };
  const payers = Object.entries(n.paidBy).filter(([, v]) => v > 0);
  const others = T.parents.filter((p) => !n.paidBy[p]);
  const est = n.list.some((x) => x.est);
  return `<div class="screen">
    ${header('Who owes who', "Each person's share, then added up by family.", '#15805A')}
    <div class="section"><div class="card pad stack" style="background:#DDF5EA;box-shadow:none">
      <p class="eyebrow" style="color:#0F5E42">To square up today</p>
      ${now ? `<div class="row">${avatar(now.from[0], now.from)}<p class="title grow" style="color:#0F5E42">${famName(now.from)} pay ${esc(now.toName)}</p><div class="m-amt" style="color:#0F5E42"><b style="font-size:26px">${audS(T, now.yen)}</b><small style="color:#0F5E42">${yenS(now.yen)}</small></div></div>
        <p class="sub" style="color:#0F5E42;margin:0">The ${famName(now.from)}' share of everything paid so far, less anything they have already paid back.</p>
        ${formOpen ? payForm(ctx, n, now) : '<button type="button" class="btn" style="background:#15805A;margin-top:4px" data-bpayopen="1">Record a payment</button>'}`
      : '<p class="title" style="color:#0F5E42">All square right now</p>'}
    </div></div>
    <div class="section"><p class="section-title">Each person's share, whole trip</p>
      <div class="card pad stack tight">
        <p class="sub" style="margin:0">Shared costs (flights, hotels, trains, vans) are ${audS(T, sharedEach)} (${yenS(sharedEach)}) each. "Own" is your park tickets, plus parking for the Clouts.</p>
        ${n.fams.map((f) => `<p class="m-fam" style="color:${col(f).ink}">${famName(f).toUpperCase()}</p>${T.travellers.filter((p) => p.family === f).map(person).join('')}`).join('')}
        ${est ? '<p class="sub" style="margin:0"><span class="m-est-t">est.</span> Some prices are guesses, so every share will move a little once we know them.</p>' : ''}
      </div></div>
    <div class="section"><p class="section-title">Added up by family</p><div class="card pad stack">
      <div class="m-two">${n.fams.map((f) => `<div class="m-box" style="background:${col(f).bg};color:${col(f).ink}"><b>${famName(f)} (${n.f[f].length})</b><strong>${audS(T, n.famTotal[f])}</strong><small>${yenS(n.famTotal[f])}</small></div>`).join('')}</div>
      <div class="m-split">${n.fams.map((f) => `<span style="width:${(n.famTotal[f] / n.total * 100).toFixed(1)}%;background:${col(f).bar}">${famName(f)}</span>`).join('')}</div>
    </div></div>
    <div class="section"><p class="section-title">Who has paid so far</p><div class="card pad stack tight">
      ${payers.map(([p, v]) => `<div class="m-person">${avatar(p[0], famOf(T, p))}<p class="m-t grow">${esc(p)}</p><div class="m-amt"><b>${audS(T, v)}</b><small>${yenS(v)}</small></div></div>`).join('')}
      ${others.map((p) => `<div class="m-person">${avatar(p[0], famOf(T, p))}<p class="m-t grow">${esc(p)}</p><div class="m-amt"><b>A$0</b></div></div>`).join('')}
    </div></div>
    ${end ? `<div class="section"><div class="card pad stack tight"><p class="eyebrow">When everything is paid</p>
      <p style="font-weight:600;line-height:1.45">If the bills still to come are paid as planned, the ${famName(end.from)} owe the ${famName(end.to)} <b>${audS(T, end.yen)}</b> (${yenS(end.yen)}) in total.</p>
      <p class="m-soft">Tip: if Kim pays a hotel directly (say Osaka at check-in), change who pays it and the app takes it off.</p></div></div>` : ''}
    <div class="section"><p class="section-title">Payments between families</p><div class="stack tight">
      ${n.pays.length ? n.pays.map((p) => `<div class="card m-row"><div class="grow"><p class="m-t">${famName(p.from)} paid ${famName(p.to)}</p><p class="sub">${p.note ? `${esc(p.note)} · ` : ''}recorded by ${esc(p.by)}</p></div><div class="m-amt"><b>${audS(T, p.yen)}</b><small>${yenS(p.yen)}</small></div><button type="button" class="link-btn" data-bremove="${p.id}" aria-label="Remove this payment">Remove</button></div>`).join('') : '<p class="empty" style="padding:0">None yet. When money changes hands, record it above and the total goes down.</p>'}
    </div></div>
    <div class="end-space"></div>
  </div>`;
}

function payForm(ctx, n, now) {
  return `<form class="stack tight" id="bpayform">
    <p class="m-t" style="color:#0F5E42">${famName(now.from)} paid ${famName(now.to)}</p>
    <input type="hidden" name="from" value="${now.from}"><input type="hidden" name="to" value="${now.to}">
    <div class="m-cur" role="group" aria-label="Currency"><label class="chip-radio"><input type="radio" name="cur" value="aud" checked><span>A$</span></label><label class="chip-radio"><input type="radio" name="cur" value="yen"><span>¥</span></label></div>
    <label class="sub" for="bpayamt" style="margin:0">How much?</label><input id="bpayamt" name="amt" class="text-input" inputmode="decimal" required placeholder="e.g. 5000">
    <label class="sub" for="bpaynote" style="margin:0">Note (optional)</label><input id="bpaynote" name="note" class="text-input" maxlength="80" placeholder="Bank transfer">
    <button class="btn" style="background:#15805A;margin-top:4px" type="submit">Save payment</button>
    <button class="btn ink" style="margin-top:0" type="button" data-bpayopen="0">Cancel</button>
  </form>`;
}

function addScreen(ctx) {
  const { T, header, esc } = ctx;
  const radio = (name, items, first) => items.map(([v, l], i) => `<label class="chip-radio"><input type="radio" name="${name}" value="${esc(v)}"${(first == null ? i === 0 : v === first) ? ' checked' : ''}><span>${esc(l)}</span></label>`).join('');
  return `<div class="screen">
    ${header('Add a cost', 'Something new we have bought or still need to pay.', '#15805A')}
    <form class="section stack" id="baddform">
      <div class="card pad stack tight"><label class="title" for="btitle">What is it?</label><input id="btitle" name="title" class="text-input" maxlength="80" required placeholder="Dinner in Dotonbori"></div>
      <div class="card pad stack tight"><p class="title">Type</p><div class="m-radios">${radio('kind', [['plane', 'Flight'], ['hotel', 'Hotel'], ['bullet', 'Train'], ['van', 'Van or taxi'], ['ticket', 'Tickets'], ['food', 'Food and fun'], ['other', 'Other']], 'other')}</div></div>
      <div class="card pad stack tight"><label class="title" for="bamt">How much?</label>
        <div class="m-cur" role="group" aria-label="Currency">${radio('cur', [['yen', '¥'], ['aud', 'A$']])}</div>
        <input id="bamt" name="amt" class="text-input" inputmode="decimal" required placeholder="e.g. 12000">
        <p class="sub" style="margin:0">Saved in yen at ¥${B(T).rate.toFixed(1)} = A$1.</p></div>
      <div class="card pad stack tight"><p class="title">Paid yet?</p><div class="m-radios">${radio('paid', [['yes', 'Paid'], ['no', 'Still to pay']])}</div>
        <label class="sub" for="bdue" style="margin:0">Due date (if still to pay)</label><input id="bdue" name="due" type="date" class="text-input" min="2026-11-01" max="2027-01-31"></div>
      <div class="card pad stack tight"><p class="title">Who pays?</p><div class="m-radios">${radio('payer', T.parents.map((p) => [p, p]), S.parent())}</div></div>
      <div class="card pad stack tight"><p class="title">Who is it for?</p><div class="m-radios">${radio('for', [['all', 'All 8'], ...Object.keys(fam(T)).map((f) => [f, famName(f)])])}</div>
        <p class="sub" style="margin:0">All 8 is split per person. A family cost is split inside that family.</p></div>
      <button class="btn" style="background:#15805A" type="submit">Save</button>
    </form>
    <div class="end-space"></div>
  </div>`;
}

/* ---------- buttons and forms ---------- */
export function wireBudget(root, ctx) {
  const { T, render } = ctx;
  const amount = (f) => {
    const v = parseFloat(String(f.get('amt') || '').replace(/[^\d.]/g, ''));
    if (!Number.isFinite(v) || v <= 0) return 0;
    return Math.round(f.get('cur') === 'aud' ? v * B(T).rate : v);
  };
  root.querySelectorAll('[data-bfilter]').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.bfilter; render(); }));
  root.querySelectorAll('[data-bpaid]').forEach((b) => b.addEventListener('click', () => { S.addMoney({ type: 'paid', item: b.dataset.bpaid }); render(); }));
  root.querySelectorAll('[data-bremove]').forEach((b) => b.addEventListener('click', () => { S.removeMoney(b.dataset.bremove); if (b.dataset.bback) history.back(); else render(); }));
  root.querySelectorAll('[data-bedit]').forEach((b) => b.addEventListener('click', () => { editOpen = b.dataset.bedit === '1'; render(); }));
  const itemId = (location.hash.match(/^#\/budget\/it-(.+)$/) || [])[1];
  root.querySelectorAll('[data-bshare]').forEach((b) => b.addEventListener('click', () => {
    const [from, yen] = b.dataset.bshare.split('|');
    const it = costs(T).find((y) => y.id === itemId);
    const to = famOf(T, it && it.payer) || Object.keys(fam(T)).find((f) => f !== from);
    S.addMoney({ type: 'payment', from, to, yen: Number(yen), item: itemId, note: `Their share of ${it ? it.title : 'a cost'}` });
    render();
  }));
  const amtForm = root.querySelector('#bamtform');
  if (amtForm) amtForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const yen = amount(new FormData(amtForm));
    if (!yen) { amtForm.querySelector('#bnewamt').focus(); return; }
    S.addMoney({ type: 'amount', item: itemId, yen });
    editOpen = false;
    render();
  });
  root.querySelectorAll('[data-bpayopen]').forEach((b) => b.addEventListener('click', () => { formOpen = b.dataset.bpayopen === '1'; render(); }));
  const pay = root.querySelector('#bpayform');
  if (pay) pay.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(pay);
    const yen = amount(f);
    if (!yen) { pay.querySelector('#bpayamt').focus(); return; }
    S.addMoney({ type: 'payment', from: f.get('from'), to: f.get('to'), yen, note: String(f.get('note') || '').trim() });
    formOpen = false;
    render();
  });
  const add = root.querySelector('#baddform');
  if (add) add.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(add);
    const yen = amount(f);
    if (!yen) { add.querySelector('#bamt').focus(); return; }
    S.addMoney({ type: 'cost', title: String(f.get('title') || '').trim() || 'A cost', kind: f.get('kind'), yen, paid: f.get('paid') === 'yes', payer: f.get('payer'), for: f.get('for'), due: f.get('due') || '' });
    location.hash = '#/budget/all';
  });
}
