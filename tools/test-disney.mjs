import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paths, recommend } from '../js/disney-paths.js';
import { catalog } from '../js/disney-catalog.js';
import { parseLive } from '../js/live.js';
import { setLive, mapWaits } from '../js/park.js';

for (const park of ['tdl', 'tds']) {
  test(park + ' catalogue has reachable paths and matching live pins', () => {
    const data = JSON.parse(readFileSync(new URL('../data/' + park + '.json', import.meta.url)));
    const net = paths(park, data);
    const feed = Object.values(catalog[park]).map(([name]) => ({
      name,
      status: 'OPERATING',
      entityType: 'ATTRACTION',
      queue: { STANDBY: { waitTime: 0 } },
    }));
    const live = parseLive(park, { liveData: feed });
    for (const [id, [, , ll]] of Object.entries(catalog[park])) {
      const { index, distance } = net.nearest(net.project(ll));
      assert.ok(distance < 100, id + ' offset ' + distance);
      assert.ok(Number.isFinite(net.from(0).dist[index]), id);
      assert.equal(live[id]?.m, 0, id);
    }
  });
}
test('park-day closures expire and do not steer preview days', () => {
  const x = { id: 'ride', usual: [35, 40, 40, 20] };
  for (const [age, preview, closed] of [
    [0, false, true],
    [21, false, false],
    [0, true, false],
  ]) {
    setLive('test', { ride: { m: 999, at: Date.now() - age * 60000, by: 'live feed' } }, true);
    assert.equal(mapWaits('test', 600, preview)(x).closed, closed);
  }
});
test('booking buffer, completion, priority, expiry and saved order', () => {
  const ride = { x: { d: 8, p: 'must' }, wait: 10, usual: 40, planned: true };
  const quick = { ...ride, x: { d: 3, p: 'maybe' }, wait: 0, usual: 0 };
  const fixed = { ...ride, pin: true, at: 660, until: 690 };
  const pick = (rows, now = 600, saved = false) => recommend(rows, now, 1200, () => 5, saved);
  assert.equal(pick([quick, ride]), ride);
  assert.equal(pick([quick, ride], 600, true), quick);
  assert.equal(pick([ride, fixed], 650), fixed);
  assert.equal(pick([ride, fixed], 700), ride);
  assert.equal(pick([{ ...ride, closed: true }, quick]), quick);
  assert.equal(pick([{ ...ride, x: { ...ride.x, st: 'done' } }, quick]), quick);
  assert.equal(pick([ride], 1199), null);
});
