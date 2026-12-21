// Fast pass plan (Disney Premier Access) for a Disney day: which passes to buy, in what order, and when.
// Prices are per person, from the Tokyo Disney Resort site and guides (checked 19 Dec 2026).
// Rules: buy in the Tokyo Disney Resort app once inside the park (one phone can buy for everyone whose
// ticket is in its "My Plan"). The rule says the next pass unlocks 60 minutes after buying or when the
// last pass's return time starts, but at DisneySea on 21 Dec it only unlocked once we were at the ride
// (its return time), so the plan expects the next one when the last return time starts.
import { toMin, clock } from './park.js';

export const DPA = {
  tds: { frozen: 2500, soaring: 2500, rapunzel: 2000, peterpan: 2000, toystory: 2000, journey: 2000, tower: 1500, raging: 1500, indy: 1500, believe: 2500 },
  tdl: { beast: 2500, baymax: 1500, bigthunder: 1500, splash: 1500, pooh: 1500, monsters: 1000, haunted: 1000, xmasparade: 3500, harmony: 2500, electrical: 2500 }
};
// These sell out first, so they come first whatever the queues say.
const FIRST = { frozen: 'Sells out first, so buy it as soon as we are through the gate.', beast: 'Sells out first, so buy it as soon as we are through the gate.' };
const WEIGHT = { must: 3, want: 2, maybe: 1 };
const HOW_MANY = 0; // 22 Dec (Steve): no set passes to buy; we buy when a ride's wait is over 30 min

export const readFp = (meta) => { try { return JSON.parse(meta.fp || '{}') || {}; } catch { return {}; } };

// items: the day's list (park.js readItems shape). Returns the passes to buy in order, plus the others we could buy.
export function fastPlan(park, items, meta, opens) {
  const prices = DPA[park] || {};
  const fp = readFp(meta);
  const peak = (x) => Math.max(...(x.usual || [0]));
  const all = items.filter((x) => prices[x.cat || x.id] && x.k === 'ride').map((x) => {
    const key = x.cat || x.id;
    const got = fp[x.id];
    return { x, key, price: prices[key], got, score: (FIRST[key] ? 10000 : 0) + peak(x) * (WEIGHT[x.p] || 1) };
  });
  const bought = all.filter((r) => r.got).sort((a, b) => toMin(a.got.b) - toMin(b.got.b));
  const rest = all.filter((r) => !r.got && !r.x.st && r.x.p !== 'maybe').sort((a, b) => b.score - a.score);
  const plan = [...bought, ...rest.slice(0, Math.max(0, HOW_MANY - bought.length))];
  const others = all.filter((r) => !plan.includes(r) && !r.got && !r.x.st);
  // When each one can be bought.
  let last = null;
  plan.forEach((r, i) => {
    if (r.got) { r.buyAt = toMin(r.got.b); last = r; return; }
    if (!last) r.buyAt = i === 0 ? opens : null;
    else {
      // When the last one's return time starts (a bought pass: the time the app gave us; a planned one: about an hour after buying).
      r.buyAt = last.got ? toMin(last.got.a) : last.buyAt == null ? null : last.buyAt + 60;
    }
    last = r;
    r.why = FIRST[r.key] || `Long queue: usually up to ${peak(r.x)} min. ${r.x.p === 'must' ? 'A must do.' : 'On our list.'}`;
  });
  const due = plan.find((r) => !r.got);
  return { plan, others, due };
}

// The Tokyo Disney Resort app's App Store page: shows Get, or Open once it's installed. Fast passes are bought in it.
export const TDR_APP = 'https://apps.apple.com/au/app/id1313147771';
export const yen = (n) => '¥' + n.toLocaleString('en-AU');
export const whenText = (r, opens) => (r.buyAt == null ? 'after the one before' : r.buyAt <= opens ? 'as soon as we are through the gate' : 'from ' + clock(r.buyAt));
