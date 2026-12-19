// Map coordinates in metres. Each graph row is [x,y,...forward neighbour indices].
// OSM node identity keeps bridges separate from paths at a different height.
export function paths(park, { origin, graph }) {
  const project = ([lat, lon]) => {
    const a = (lat - origin[0]) * 111200,
      b = (lon - origin[1]) * 90400;
    return park === 'tds' ? [600 + a, 600 + b] : [600 - b, 600 + a];
  };
  const gap = ([x, y], [u, v]) => Math.hypot(x - u, y - v);
  const edges = graph.map(() => []);
  graph.forEach((row, i) =>
    row.slice(2).forEach((j) => {
      const d = gap(row, graph[j]);
      edges[i].push([j, d]);
      edges[j].push([i, d]);
    }),
  );
  function nearest(point) {
    let index = -1,
      distance = Infinity;
    graph.forEach((p, i) => {
      const d = gap(p, point);
      if (d < distance) {
        index = i;
        distance = d;
      }
    });
    return { index, distance, point: graph[index].slice(0, 2) };
  }
  // Positive edge lengths. Requeue a node whenever we find a shorter path.
  const cache = new Map();
  function from(start) {
    if (cache.has(start)) return cache.get(start);
    const dist = new Float64Array(graph.length).fill(Infinity),
      prev = new Int32Array(graph.length).fill(-1);
    const queue = [start];
    dist[start] = 0;
    for (let k = 0; k < queue.length; k++) {
      const i = queue[k];
      for (const [j, w] of edges[i])
        if (dist[i] + w < dist[j]) {
          dist[j] = dist[i] + w;
          prev[j] = i;
          queue.push(j);
        }
    }
    const result = {
      dist,
      line(end) {
        const line = [];
        for (let i = end; i !== -1; i = prev[i]) line.push(graph[i].slice(0, 2));
        return line.reverse();
      },
    };
    if (cache.size >= 48) cache.delete(cache.keys().next().value);
    cache.set(start, result);
    return result;
  }
  return { project, nearest, from };
}

// Compare short sequences, always reserving travel and arrival time for the next booking.
export function recommend(rows, now, stop, walk, manual) {
  const remaining = rows.filter((r) => !r.x.st && !r.closed && (r.until == null || r.until >= now));
  const fixed = remaining.filter((r) => r.pin).sort((a, b) => a.at - b.at)[0];
  const options = remaining.filter((r) => !r.pin && r.planned && !r.late);
  function score(t, last, used, depth) {
    let best = null;
    for (const r of options) {
      if (used.includes(r) || r.blocked) continue;
      const w = walk(last, r),
        start = Math.max(t + w, r.from ?? 0, r.at ?? 0);
      if (start > (r.to ?? stop) || start > (r.until ?? stop)) continue;
      const wait = r.x.xp ? 10 : depth === 0 ? r.wait : (r.usual ?? r.wait);
      const end = start + wait + r.x.d;
      if (end > stop || (fixed && end + walk(r, fixed) + (fixed.x.k === 'show' ? 15 : 5) > fixed.until))
        continue;
      const gain =
        ({ must: 100, want: 60, maybe: 25 }[r.x.p] ?? 40) +
        Math.max(0, (r.usual ?? wait) - wait) * 0.6 -
        (start - t) -
        wait * 0.5 -
        r.x.d * 0.1;
      const future = depth < 2 ? score(end, r, [...used, r], depth + 1) : null;
      const value = gain + 0.65 * Math.max(0, future?.value ?? 0);
      if (!best || value > best.value) best = { r, value };
      if (depth === 0 && manual) return { r, value };
    }
    return best;
  }
  if (now >= stop) return null;
  if (fixed && now + walk(null, fixed) + (fixed.x.k === 'show' ? 15 : 5) >= fixed.at) return fixed;
  return score(now, null, [], 0)?.r ?? fixed ?? null;
}
