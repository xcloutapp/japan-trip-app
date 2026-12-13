// A street map for one step of a journey: OpenStreetMap tiles with our own route line and pins on top.
// Needs the internet the first time; tiles seen once are kept on the phone (see sw.js) for later.
const TILE = 256;
const px = (lat, lon, z) => {
  const n = 2 ** z * TILE;
  const s = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
};

// pts: [[lat, lon], ...] route in order. pins: [{ ll: [lat, lon], label, end }].
export function drawStepMap(el, { pts, pins, mode, zoom }) {
  const W = el.clientWidth || 340;
  const H = el.clientHeight || 260;
  const all = [...pts, ...pins.map((p) => p.ll)];
  let z = zoom || 18;
  for (; z > 3 && !zoom; z--) {
    const xy = all.map(([a, b]) => px(a, b, z));
    const w = Math.max(...xy.map((p) => p[0])) - Math.min(...xy.map((p) => p[0]));
    const h = Math.max(...xy.map((p) => p[1])) - Math.min(...xy.map((p) => p[1]));
    if (w <= W - 70 && h <= H - 80) break;
  }
  const xy = all.map(([a, b]) => px(a, b, z));
  const cx = (Math.max(...xy.map((p) => p[0])) + Math.min(...xy.map((p) => p[0]))) / 2;
  const cy = (Math.max(...xy.map((p) => p[1])) + Math.min(...xy.map((p) => p[1]))) / 2 - 8;
  const x0 = cx - W / 2;
  const y0 = cy - H / 2;
  let tiles = '';
  for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + W) / TILE); tx++) {
    for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + H) / TILE); ty++) {
      tiles += `<img class="sm-tile" alt="" src="https://tile.openstreetmap.org/${z}/${tx}/${ty}.png" style="left:${Math.round(tx * TILE - x0)}px;top:${Math.round(ty * TILE - y0)}px">`;
    }
  }
  const at = ([a, b]) => { const [x, y] = px(a, b, z); return [x - x0, y - y0]; };
  const line = pts.map(at).map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
  const colour = mode === 'walk' ? '#E8473C' : mode === 'car' ? '#F08A24' : mode === 'boat' ? '#0E9AA7' : '#1E6FD9';
  const route = pts.length > 1 ? `<polyline points="${line}" fill="none" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/><polyline points="${line}" fill="none" stroke="${colour}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"${mode === 'walk' ? ' stroke-dasharray="2 9"' : ''}/>` : '';
  // Labels: start and end first, then stations on the way only where there is room.
  const boxes = [];
  const label = (p, x, y) => {
    if (!p.label) return '';
    const w = p.label.length * 7.4 + 4;
    const spots = [['start', x + 14, y + 5], ['end', x - 14, y + 5], ['middle', x, y - 16], ['middle', x, y + 24]];
    let first = null;
    for (const [anchor, tx, ty] of spots) {
      const bx = anchor === 'start' ? tx : anchor === 'end' ? tx - w : tx - w / 2;
      const box = [bx, ty - 14, bx + w, ty + 4];
      const out = box[0] < 2 || box[2] > W - 2 || box[1] < 2 || box[3] > H - 16;
      const hit = out || boxes.some((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1]);
      const svg = `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}" class="sm-lab${p.small ? ' small' : ''}">${p.label}</text>`;
      if (!out && !first) first = [box, svg];
      if (hit) continue;
      boxes.push(box);
      return svg;
    }
    if (p.must && first) { boxes.push(first[0]); return first[1]; }
    return '';
  };
  const order = [...pins.filter((p) => !p.small), ...pins.filter((p) => p.small)];
  pins.forEach((p) => { const [x, y] = at(p.ll); boxes.push([x - 9, y - 9, x + 9, y + 9]); });
  const labels = order.map((p) => { const [x, y] = at(p.ll); return label({ ...p, must: !p.small }, x, y); }).join('');
  const dots = [...pins.filter((p) => p.small), ...pins.filter((p) => !p.small)].map((p) => {
    const [x, y] = at(p.ll);
    const fill = p.end ? '#E8473C' : '#14213D';
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${p.end ? 9 : p.small ? 5 : 7}" fill="${p.small ? '#FFFFFF' : fill}" stroke="${p.small ? '#14213D' : '#FFFFFF'}" stroke-width="3"/>`;
  }).join('');
  const pinSvg = dots + labels;
  el.innerHTML = `<div class="sm-tiles">${tiles}</div><svg class="sm-over" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${route}${pinSvg}</svg><p class="sm-credit">© OpenStreetMap contributors</p><p class="sm-off">The street map needs the internet the first time you open it.</p>`;
  const imgs = el.querySelectorAll('.sm-tile');
  let bad = 0;
  imgs.forEach((i) => i.addEventListener('error', () => { i.remove(); if (++bad === imgs.length) el.classList.add('offline'); }));
}
